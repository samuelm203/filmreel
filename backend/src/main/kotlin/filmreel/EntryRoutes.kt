package filmreel

import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import java.time.Clock

@Serializable
private data class EntryRequest(
    val kind: Kind,
    val tmdbId: Int,
    /** An ISO date, or only a year. Without it, the Title becomes Want to Watch. */
    val finishedOn: String? = null,
    val lastSeason: Int? = null,
    /** Taken as any JSON value, so that what is not a whole number is answered like any other wrong entry. */
    val rating: JsonElement? = null,
    /** Whether the Owner was told that the Title is on the reel already. */
    val isRepeat: Boolean = false,
) {
    fun tidied() = copy(finishedOn = finishedOn?.trim()?.ifEmpty { null })

    /** What is wrong with this tidied entry in itself, by field; empty if nothing is. */
    fun problems(clock: Clock): Map<String, String> = buildMap {
        if (finishedOn != null) FinishDate.problem(finishedOn, clock)?.let { put("finishedOn", it) }
        if (finishedOn == null && lastSeason != null) put("lastSeason", "Only a finished viewing has a last season.")
        when {
            rating == null -> {}
            rating.stars() == null -> putAll(ratingProblem)
            finishedOn == null -> put("rating", "Only a finished viewing can have a rating.")
        }
    }

    fun toEntry(key: String?) = Entry(
        TmdbId(kind, tmdbId), finishedOn?.let { PastViewing(FinishDate.parse(it), lastSeason, rating?.stars()) }, isRepeat, key,
    )
}

/** The Title is missing if it was removed after the entry was saved. */
@Serializable
private data class EntryResponse(val titleId: Long?, val posterFailed: Boolean = false)

@Serializable
private data class SeasonsResponse(val seasons: List<SeasonResponse>)

fun Route.entries(entries: EntryStore, titles: TitleStore, tmdb: Tmdb, sessions: Sessions, clock: Clock) {
    post("/entries") {
        val request = call.receive<EntryRequest>().tidied()
        val problems = request.problems(clock)
        if (problems.isNotEmpty()) return@post call.respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
        val entry = request.toEntry(call.entryKey)

        var posterFailed = false
        var result = entries.save(entry)
        // TMDB is only asked if it has to be, and never while the database waits.
        if (result == EntryResult.Unknown) {
            val fetched = when (val answer = tmdb.title(entry.tmdbId)) {
                is TmdbAnswer.Found -> answer.value
                is TmdbAnswer.Failed -> return@post call.respondProblem(answer.problem)
            }
            posterFailed = fetched.posterFailed
            result = entries.save(entry, fetched)
        }
        when (result) {
            is EntryResult.Saved -> call.respond(HttpStatusCode.Created, EntryResponse(result.titleId, posterFailed))
            is EntryResult.SavedBefore -> call.respond(EntryResponse(result.titleId))
            is EntryResult.Present -> call.respond(HttpStatusCode.Conflict, PresentResponse(result.titleId))
            is EntryResult.Invalid -> call.respond(HttpStatusCode.BadRequest, ProblemsResponse(result.problems))
            EntryResult.Unknown -> error("What TMDB knows was given.")
        }
    }

    // The search does not tell the seasons, which an entry needs to say up to which one the Owner has watched.
    get("/search/series/{number}/seasons") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val series = call.parameters["number"]?.toIntOrNull()?.let { TmdbId(Kind.SERIES, it) }
            ?: return@get call.respond(HttpStatusCode.NotFound)
        // For a series on the reel, its stored seasons are what an entry is checked against, unless they were deleted.
        val stored = titles.ids()[series]?.let { titles.find(it) }?.takeIf { it.fetchedAt != null }
        val seasons = stored?.details?.seasons ?: when (val answer = tmdb.seasons(series.number)) {
            is TmdbAnswer.Found -> answer.value
            is TmdbAnswer.Failed -> return@get call.respondProblem(answer.problem)
        }
        call.respond(SeasonsResponse(seasons.map { it.toResponse() }))
    }
}
