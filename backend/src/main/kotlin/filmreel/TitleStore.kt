package filmreel

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.lessEq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import java.time.Instant
import java.time.LocalDate
import kotlin.random.Random

data class Title(
    val id: Long,
    val tmdbId: TmdbId,
    val details: TitleDetails,
    /** Given by the Owner, in place of the one from TMDB. */
    val ownName: String? = null,
    /** When [details] are from; null if they were deleted, because they could not be refreshed for too long. */
    val fetchedAt: Instant? = null,
    /** Whether TMDB no longer has it. */
    val isGone: Boolean = false,
) {
    /** Null hides the Title from Visitors. */
    val name get() = ownName ?: details.name
}

private object TitleRows : Table("title") {
    val id = long("id").autoIncrement()
    val kind = text("kind")
    val tmdbId = integer("tmdb_id")
    val name = text("name").nullable()
    val year = integer("year").nullable()
    val status = text("status").nullable()
    val runtime = integer("runtime").nullable()
    val fetchedAt = long("fetched_at").nullable()
    val ownName = text("own_name").nullable()
    val isGone = bool("gone")
    val retryAt = long("retry_at").nullable()
    override val primaryKey = PrimaryKey(id)
}

private object SeasonRows : Table("season") {
    val titleId = long("title_id")
    val number = integer("number")
    val airDate = text("air_date").nullable()
    override val primaryKey = PrimaryKey(titleId, number)
}

private object EpisodeRows : Table("episode") {
    val titleId = long("title_id")
    val season = integer("season")
    val number = integer("number")
    val airDate = text("air_date").nullable()
    val runtime = integer("runtime").nullable()
    override val primaryKey = PrimaryKey(titleId, season, number)
}

/** What came of adding a Title. */
sealed interface AddResult {
    val id: Long

    data class Added(override val id: Long) : AddResult

    /** Nothing was saved, because the Title is on the reel already. */
    data class Present(override val id: Long) : AddResult
}

class TitleStore(private val database: Database) {
    /** The names of all Titles that have one, in the order of the reel, which does not tell when they were added. */
    suspend fun names(): List<Pair<Long, String>> = database.query {
        TitleRows.select(TitleRows.id, TitleRows.name, TitleRows.ownName)
            .mapNotNull { row -> (row[TitleRows.ownName] ?: row[TitleRows.name])?.let { row[TitleRows.id] to it } }
    }.sortedWith(compareBy<Pair<Long, String>, String>(reelOrder()) { (_, name) -> name }.thenBy { (id) -> id })

    /** All Titles in the order of the reel, those without a name first. */
    suspend fun all(): List<Title> = database.query {
        val seasons = seasonsByTitle()
        TitleRows.selectAll().map { it.toTitle(seasons[it[TitleRows.id]].orEmpty()) }
    }.sortedWith(compareBy<Title, String?>(nullsFirst(reelOrder())) { it.name }.thenBy { it.id })

    suspend fun hasName(id: Long): Boolean = database.query {
        TitleRows.select(TitleRows.name, TitleRows.ownName).where { TitleRows.id eq id }.singleOrNull()
            ?.let { it[TitleRows.ownName] ?: it[TitleRows.name] } != null
    }

    /** The Titles on the reel by what identifies them at TMDB. */
    suspend fun ids(): Map<TmdbId, Long> = database.query {
        TitleRows.select(TitleRows.id, TitleRows.kind, TitleRows.tmdbId).associate { it.tmdbId() to it[TitleRows.id] }
    }

    suspend fun find(id: Long): Title? = database.query { titleWithId(id) }

    suspend fun add(tmdbId: TmdbId, fetched: TmdbTitle, at: Instant): AddResult = database.query {
        // Transactions wait for each other, so no other request can add the Title after this check.
        titleIdOf(tmdbId)?.let(AddResult::Present) ?: AddResult.Added(insertTitle(tmdbId, fetched, at))
    }

    /** Removes a Title with everything that belongs to it. Returns whether there was one. */
    suspend fun remove(id: Long): Boolean = database.query { TitleRows.deleteWhere { TitleRows.id eq id } > 0 }

    /** Gives a Title a name of the Owner's, or with null the one from TMDB again. Returns whether there is such a Title. */
    suspend fun rename(id: Long, ownName: String?): Boolean =
        database.query { TitleRows.update({ TitleRows.id eq id }) { it[TitleRows.ownName] = ownName } > 0 }

    suspend fun tmdbId(id: Long): TmdbId? = database.query {
        TitleRows.select(TitleRows.kind, TitleRows.tmdbId).where { TitleRows.id eq id }.singleOrNull()?.tmdbId()
    }

    suspend fun refreshStates(): List<RefreshState> = database.query {
        TitleRows.select(TitleRows.id, TitleRows.fetchedAt, TitleRows.retryAt).map { row ->
            RefreshState(
                row[TitleRows.id],
                row[TitleRows.fetchedAt]?.let(Instant::ofEpochSecond),
                row[TitleRows.retryAt]?.let(Instant::ofEpochSecond),
            )
        }
    }

    /** Replaces what TMDB knows about a Title, unless it is no longer on the reel. If the poster could not be had, the old one stays. */
    suspend fun refresh(id: Long, fetched: TmdbTitle, at: Instant) = database.query {
        val updated = TitleRows.update({ TitleRows.id eq id }) {
            it[name] = fetched.details.name
            it[year] = fetched.details.year
            it[status] = fetched.details.status
            it[runtime] = fetched.details.runtime
            it[fetchedAt] = at.epochSecond
            it[isGone] = false
            it[retryAt] = fetched.retryAt(at)
        }
        if (updated == 0) return@query
        SeasonRows.deleteWhere { titleId eq id }
        insertSeasons(id, fetched.details.seasons)
        if (!fetched.posterFailed) {
            deletePoster(id)
            fetched.poster?.let { insertPoster(id, it, at) }
        }
    }

    /** Remembers that TMDB does not have the Title, and when to ask again. */
    suspend fun markAsGone(id: Long, retryAt: Instant) {
        database.query {
            TitleRows.update({ TitleRows.id eq id }) {
                it[isGone] = true
                it[TitleRows.retryAt] = retryAt.epochSecond
            }
        }
    }

    /** Remembers when to try again. */
    suspend fun postpone(id: Long, retryAt: Instant) {
        database.query { TitleRows.update({ TitleRows.id eq id }) { it[TitleRows.retryAt] = retryAt.epochSecond } }
    }

    /** Deletes everything from TMDB that was fetched then or earlier. What the Owner entered stays. */
    suspend fun deleteFetchedUntil(at: Instant) = database.query {
        val old = TitleRows.select(TitleRows.id).where { TitleRows.fetchedAt lessEq at.epochSecond }.map { it[TitleRows.id] }
        SeasonRows.deleteWhere { titleId inList old }
        TitleRows.update({ TitleRows.id inList old }) {
            it[name] = null
            it[year] = null
            it[status] = null
            it[runtime] = null
            it[fetchedAt] = null
        }
        deletePostersFetchedUntil(at)
    }
}

/** For use inside another store's transaction. */
fun titleWithId(id: Long): Title? = TitleRows.selectAll().where { TitleRows.id eq id }.singleOrNull()
    ?.let { it.toTitle(seasonsByTitle(id)[id].orEmpty()) }

/** The seasons of all Titles, or only of [one]. */
private fun seasonsByTitle(one: Long? = null): Map<Long, List<Season>> {
    val episodes = EpisodeRows.selectAll().apply { if (one != null) where { EpisodeRows.titleId eq one } }
        .orderBy(EpisodeRows.number).groupBy(
            { it[EpisodeRows.titleId] to it[EpisodeRows.season] },
            { Episode(it[EpisodeRows.number], it[EpisodeRows.airDate]?.let(LocalDate::parse), it[EpisodeRows.runtime]) },
        )
    return SeasonRows.selectAll().apply { if (one != null) where { SeasonRows.titleId eq one } }
        .orderBy(SeasonRows.number).groupBy({ it[SeasonRows.titleId] }) {
            val number = it[SeasonRows.number]
            Season(number, it[SeasonRows.airDate]?.let(LocalDate::parse), episodes[it[SeasonRows.titleId] to number].orEmpty())
        }
}

/** For use inside another store's transaction. */
fun titleIdOf(tmdbId: TmdbId): Long? = TitleRows.select(TitleRows.id)
    .where { (TitleRows.kind eq tmdbId.kind.key) and (TitleRows.tmdbId eq tmdbId.number) }.singleOrNull()?.get(TitleRows.id)

/** Adds a Title that is not on the reel. For use inside another store's transaction. */
fun insertTitle(tmdbId: TmdbId, fetched: TmdbTitle, at: Instant): Long {
    val id = TitleRows.insert {
        it[TitleRows.id] = unusedId()
        it[kind] = tmdbId.kind.key
        it[TitleRows.tmdbId] = tmdbId.number
        it[name] = fetched.details.name
        it[year] = fetched.details.year
        it[status] = fetched.details.status
        it[runtime] = fetched.details.runtime
        it[fetchedAt] = at.epochSecond
        it[retryAt] = fetched.retryAt(at)
    }[TitleRows.id]
    insertSeasons(id, fetched.details.seasons)
    fetched.poster?.let { insertPoster(id, it, at) }
    return id
}

/** By chance, because Visitors see it, and counting up would tell them in which order the Titles were added. */
private fun unusedId(): Long = generateSequence { Random.nextInt(1, Int.MAX_VALUE).toLong() }
    .first { id -> TitleRows.select(TitleRows.id).where { TitleRows.id eq id }.empty() }

/** Without its poster, a Title counts as refreshed, but is asked for again soon. */
private fun TmdbTitle.retryAt(fetchedAt: Instant): Long? = if (posterFailed) (fetchedAt + RETRY_AFTER).epochSecond else null

private fun insertSeasons(titleId: Long, seasons: List<Season>) {
    SeasonRows.batchInsert(seasons) { season ->
        this[SeasonRows.titleId] = titleId
        this[SeasonRows.number] = season.number
        this[SeasonRows.airDate] = season.airDate?.toString()
    }
    EpisodeRows.batchInsert(seasons.flatMap { season -> season.episodes.map { season.number to it } }) { (season, episode) ->
        this[EpisodeRows.titleId] = titleId
        this[EpisodeRows.season] = season
        this[EpisodeRows.number] = episode.number
        this[EpisodeRows.airDate] = episode.airDate?.toString()
        this[EpisodeRows.runtime] = episode.runtime
    }
}

private fun ResultRow.tmdbId() = TmdbId(Kind.entries.first { it.key == this[TitleRows.kind] }, this[TitleRows.tmdbId])

private fun ResultRow.toTitle(seasons: List<Season>) = Title(
    id = this[TitleRows.id],
    tmdbId = tmdbId(),
    details = toDetails(seasons),
    ownName = this[TitleRows.ownName],
    fetchedAt = this[TitleRows.fetchedAt]?.let(Instant::ofEpochSecond),
    isGone = this[TitleRows.isGone],
)

private fun ResultRow.toDetails(seasons: List<Season>) = TitleDetails(
    name = this[TitleRows.name],
    year = this[TitleRows.year],
    status = this[TitleRows.status],
    runtime = this[TitleRows.runtime],
    seasons = seasons,
)
