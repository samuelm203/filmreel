package filmreel

import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import java.time.Instant
import java.time.LocalDate

data class Title(val id: Long, val tmdbId: TmdbId, val details: TitleDetails)

private object TitleRows : Table("title") {
    val id = long("id").autoIncrement()
    val kind = text("kind")
    val tmdbId = integer("tmdb_id")
    val name = text("name")
    val year = integer("year").nullable()
    val status = text("status").nullable()
    val runtime = integer("runtime").nullable()
    val fetchedAt = long("fetched_at")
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
    /** The names of all Titles in the order of the reel, which does not tell when they were added. */
    suspend fun names(): List<Pair<Long, String>> = database.query {
        TitleRows.select(TitleRows.id, TitleRows.name).map { it[TitleRows.id] to it[TitleRows.name] }
    }.sortedWith(compareBy<Pair<Long, String>, String>(reelOrder()) { (_, name) -> name }.thenBy { (id) -> id })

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
}

/** For use inside another store's transaction. */
fun titleWithId(id: Long): Title? = TitleRows.selectAll().where { TitleRows.id eq id }.singleOrNull()?.let { row ->
    Title(id, row.tmdbId(), row.toDetails(seasonsOf(id)))
}

/** For use inside another store's transaction. */
fun titleIdOf(tmdbId: TmdbId): Long? = TitleRows.select(TitleRows.id)
    .where { (TitleRows.kind eq tmdbId.kind.key) and (TitleRows.tmdbId eq tmdbId.number) }.singleOrNull()?.get(TitleRows.id)

/** Adds a Title that is not on the reel. For use inside another store's transaction. */
fun insertTitle(tmdbId: TmdbId, fetched: TmdbTitle, at: Instant): Long {
    val id = TitleRows.insert {
        it[kind] = tmdbId.kind.key
        it[TitleRows.tmdbId] = tmdbId.number
        it[name] = fetched.details.name
        it[year] = fetched.details.year
        it[status] = fetched.details.status
        it[runtime] = fetched.details.runtime
        it[fetchedAt] = at.epochSecond
    }[TitleRows.id]
    insertSeasons(id, fetched.details.seasons)
    fetched.poster?.let { insertPoster(id, it, at) }
    return id
}

private fun seasonsOf(titleId: Long): List<Season> {
    val episodes = EpisodeRows.selectAll().where { EpisodeRows.titleId eq titleId }.orderBy(EpisodeRows.number).groupBy(
        { it[EpisodeRows.season] },
        { Episode(it[EpisodeRows.number], it[EpisodeRows.airDate]?.let(LocalDate::parse), it[EpisodeRows.runtime]) },
    )
    return SeasonRows.selectAll().where { SeasonRows.titleId eq titleId }.orderBy(SeasonRows.number).map {
        val number = it[SeasonRows.number]
        Season(number, it[SeasonRows.airDate]?.let(LocalDate::parse), episodes[number].orEmpty())
    }
}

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

private fun ResultRow.toDetails(seasons: List<Season>) = TitleDetails(
    name = this[TitleRows.name],
    year = this[TitleRows.year],
    status = this[TitleRows.status],
    runtime = this[TitleRows.runtime],
    seasons = seasons,
)
