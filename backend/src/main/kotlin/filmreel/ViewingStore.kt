package filmreel

import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.Query
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import java.time.Clock
import java.time.LocalDate

/** What became of a change to a Viewing. */
sealed interface ViewingChange {
    data class Done(val viewing: Viewing) : ViewingChange
    data object NotFound : ViewingChange

    /** The state of the Viewing, or of the Title's other Viewings, does not allow the change. */
    data object Conflict : ViewingChange

    /** What is wrong with the entered details, by field. */
    data class Invalid(val problems: Map<String, String>) : ViewingChange
}

private object ViewingRows : Table("viewing") {
    val id = long("id").autoIncrement()
    val titleId = long("title_id")
    val rating = integer("rating").nullable()
    override val primaryKey = PrimaryKey(id)
}

private object StretchRows : Table("stretch") {
    val viewingId = long("viewing_id")
    val titleId = long("title_id")
    val number = integer("number")
    val startedOn = text("started_on").nullable()
    /** An ISO date, or only a year. */
    val finishedOn = text("finished_on").nullable()
    val firstSeason = integer("first_season").nullable()
    val lastSeason = integer("last_season").nullable()
    override val primaryKey = PrimaryKey(viewingId, number)
}

class ViewingStore(private val database: Database, private val clock: Clock) {
    /** The Viewings of every Title that has any, newest first. */
    suspend fun byTitle(): Map<Long, List<Viewing>> = database.query { viewings().groupBy { it.titleId } }

    /** The Viewings of one Title, newest first. */
    suspend fun of(titleId: Long): List<Viewing> = database.query { viewingsOf(titleId) }

    suspend fun start(titleId: Long, startedOn: LocalDate): ViewingChange = database.query {
        val title = titleWithId(titleId) ?: return@query ViewingChange.NotFound
        if (viewingsOf(titleId).any { it.isInProgress }) return@query ViewingChange.Conflict
        ViewingChange.Done(insertViewing(titleId, Stretch(startedOn, firstSeason = title.firstSeason)))
    }

    /** Records a Viewing that is finished already and so does not get in the way of one in progress. */
    suspend fun record(
        titleId: Long,
        startedOn: LocalDate?,
        finishedOn: FinishDate,
        lastSeason: Int?,
        rating: Int?,
    ): ViewingChange = database.query {
        val title = titleWithId(titleId) ?: return@query ViewingChange.NotFound
        recordViewing(title, startedOn, finishedOn, lastSeason, rating, latestDate(clock))
    }

    /** Finishes the Viewing with this Rating, or without one if [rating] is null. */
    suspend fun finish(id: Long, finishedOn: LocalDate, lastSeason: Int?, rating: Int?): ViewingChange =
        change(id) { viewing, title ->
            if (!viewing.isInProgress) return@change ViewingChange.Conflict
            val finished = viewing.stretches.last().copy(finishedOn = FinishDate(finishedOn), lastSeason = lastSeason)
            checked(finished, title) {
                viewing.copy(stretches = viewing.stretches.dropLast(1) + finished, givenRating = rating)
            }
        }

    /** Corrects a Stretch by its place in the Viewing, counted from 1, but neither finishes nor reopens it. */
    suspend fun correct(
        id: Long,
        number: Int,
        startedOn: LocalDate?,
        finishedOn: FinishDate?,
        lastSeason: Int?,
    ): ViewingChange = change(id) { viewing, title ->
        val before = viewing.stretches.getOrNull(number - 1) ?: return@change ViewingChange.NotFound
        val after = before.copy(startedOn = startedOn, finishedOn = finishedOn, lastSeason = lastSeason)
        when {
            // Only a Stretch recorded without a start may stay without one, or one of which only the year is known.
            startedOn == null && before.startedOn != null && (finishedOn == null || finishedOn.day != null) ->
                ViewingChange.Invalid(mapOf("startedOn" to "Enter a date."))
            before.finishedOn == null && (finishedOn != null || lastSeason != null) -> ViewingChange.Conflict
            before.finishedOn != null && finishedOn == null ->
                ViewingChange.Invalid(mapOf("finishedOn" to "This viewing is finished, so it needs a finish date."))
            else -> checked(after, title, before) {
                viewing.copy(stretches = viewing.stretches.mapIndexed { index, stretch -> if (index == number - 1) after else stretch })
            }
        }
    }

    /** Rates a finished Viewing, or removes its Rating if [rating] is null. */
    suspend fun rate(id: Long, rating: Int?): ViewingChange = change(id) { viewing, _ ->
        if (viewing.isInProgress) ViewingChange.Conflict else ViewingChange.Done(viewing.copy(givenRating = rating))
    }

    /** Returns whether there was such a Viewing. */
    suspend fun delete(id: Long): Boolean = database.query { ViewingRows.deleteWhere { ViewingRows.id eq id } > 0 }

    private fun checked(stretch: Stretch, title: Title, before: Stretch? = null, change: () -> Viewing): ViewingChange {
        val problems = stretch.problems(title, latestDate(clock), before)
        return if (problems.isEmpty()) ViewingChange.Done(change()) else ViewingChange.Invalid(problems)
    }

    /** Checks and saves in one transaction, so nothing can change the Viewing in between. */
    private suspend fun change(id: Long, decide: (Viewing, Title) -> ViewingChange): ViewingChange = database.query {
        val viewing = viewings { where { ViewingRows.id eq id } }.singleOrNull() ?: return@query ViewingChange.NotFound
        decide(viewing, titleWithId(viewing.titleId)!!).also { if (it is ViewingChange.Done) write(it.viewing) }
    }
}

/** Records a finished Viewing, if what was entered makes sense. For use inside another store's transaction. */
fun recordViewing(
    title: Title,
    startedOn: LocalDate?,
    finishedOn: FinishDate,
    lastSeason: Int?,
    rating: Int?,
    today: LocalDate,
): ViewingChange {
    val stretch = Stretch(startedOn, finishedOn, title.firstSeason, lastSeason)
    val problems = stretch.problems(title, today)
    if (problems.isNotEmpty()) return ViewingChange.Invalid(problems)
    return ViewingChange.Done(insertViewing(title.id, stretch, rating))
}

/** The season with which a Viewing from the start begins. */
private val Title.firstSeason get() = if (tmdbId.kind == Kind.SERIES) 1 else null

/** What is wrong with a Stretch, by field; empty if nothing is. When correcting one, [before] is what it was. */
private fun Stretch.problems(title: Title, today: LocalDate, before: Stretch? = null): Map<String, String> = buildMap {
    if (startedOn != null && finishedOn != null) {
        if (finishedOn.day == null) put("startedOn", "Leave this empty if only the year is known.")
        else if (finishedOn.day < startedOn) put("finishedOn", "The finish date must not be before the start date.")
    }
    if (finishedOn != null) lastSeasonProblem(title, today, before)?.let { put("lastSeason", it) }
}

private fun Stretch.lastSeasonProblem(title: Title, today: LocalDate, before: Stretch?): String? {
    if (firstSeason == null) return if (lastSeason == null) null else "A film has no seasons."
    // What TMDB says may have changed since it was entered.
    if (before?.finishedOn != null && lastSeason == before.lastSeason) return null
    val latest = title.details.seasons.latestStarted(today)
    return when {
        // Without a season to choose, the Viewing can be finished all the same.
        lastSeason == null -> if (latest == null || latest < firstSeason) null else "Choose the last season you watched."
        lastSeason < firstSeason || title.details.seasons.none { it.number == lastSeason } -> "This series has no such season."
        latest == null || lastSeason > latest -> "This season has not started airing."
        else -> null
    }
}

private fun insertViewing(titleId: Long, stretch: Stretch, rating: Int? = null): Viewing {
    val id = ViewingRows.insert {
        it[ViewingRows.titleId] = titleId
        it[ViewingRows.rating] = rating
    }[ViewingRows.id]
    return Viewing(id, titleId, listOf(stretch), rating).also(::insertStretches)
}

private fun write(viewing: Viewing) {
    ViewingRows.update({ ViewingRows.id eq viewing.id }) { it[rating] = viewing.givenRating }
    StretchRows.deleteWhere { viewingId eq viewing.id }
    insertStretches(viewing)
}

private fun insertStretches(viewing: Viewing) {
    StretchRows.batchInsert(viewing.stretches.withIndex()) { (index, stretch) ->
        this[StretchRows.viewingId] = viewing.id
        this[StretchRows.titleId] = viewing.titleId
        this[StretchRows.number] = index + 1
        this[StretchRows.startedOn] = stretch.startedOn?.toString()
        this[StretchRows.finishedOn] = stretch.finishedOn?.toString()
        this[StretchRows.firstSeason] = stretch.firstSeason
        this[StretchRows.lastSeason] = stretch.lastSeason
    }
}

private fun viewingsOf(titleId: Long) = viewings { where { ViewingRows.titleId eq titleId } }

/** The Viewings that [choose] leaves, or all, newest first. */
private fun viewings(choose: Query.() -> Query = { this }): List<Viewing> =
    ViewingRows.join(StretchRows, JoinType.INNER, ViewingRows.id, StretchRows.viewingId).selectAll().choose()
        .orderBy(StretchRows.number)
        .groupBy { it[ViewingRows.id] }
        .map { (id, rows) -> Viewing(id, rows.first()[ViewingRows.titleId], rows.map { it.toStretch() }, rows.first()[ViewingRows.rating]) }
        .sortedWith(newestFirst)

private fun ResultRow.toStretch() = Stretch(
    startedOn = this[StretchRows.startedOn]?.let(LocalDate::parse),
    finishedOn = this[StretchRows.finishedOn]?.let(FinishDate::parse),
    firstSeason = this[StretchRows.firstSeason],
    lastSeason = this[StretchRows.lastSeason],
)
