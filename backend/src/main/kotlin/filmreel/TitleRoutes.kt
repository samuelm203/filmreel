package filmreel

import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.route
import kotlinx.serialization.Serializable
import java.time.Clock

@Serializable
private data class ReelResponse(val titles: List<ReelTitle>)

/** All that a Visitor may know of a Title. */
@Serializable
private data class ReelTitle(val id: Long, val name: String, val hasPoster: Boolean)

@Serializable
private data class AddRequest(val kind: Kind, val tmdbId: Int)

@Serializable
private data class AddedResponse(val id: Long, val posterFailed: Boolean)

/** The Title that is on the reel already. */
@Serializable
private data class PresentResponse(val titleId: Long)

@Serializable
private data class TitleResponse(
    val id: Long,
    val kind: Kind,
    val name: String,
    val year: Int?,
    val status: String?,
    /** Whether a series has more to come; null for a film or if TMDB does not say. */
    val goesOn: Boolean?,
    /** Minutes, of a film only. */
    val runtime: Int?,
    val hasPoster: Boolean,
    val seasons: List<SeasonResponse>,
)

@Serializable
private data class SeasonResponse(val number: Int, val airDate: String?, val episodes: Int)

fun Route.titles(store: TitleStore, posters: PosterStore, tmdb: Tmdb, sessions: Sessions, clock: Clock) {
    get("/reel") {
        val withPoster = posters.titleIds()
        call.respond(ReelResponse(store.names().map { (id, name) -> ReelTitle(id, name, id in withPoster) }))
    }

    post("/titles") {
        val request = call.receive<AddRequest>()
        val id = TmdbId(request.kind, request.tmdbId)
        // Asked before TMDB is, to spare it the requests. Adding checks again.
        store.ids()[id]?.let { return@post call.respond(HttpStatusCode.Conflict, PresentResponse(it)) }
        val fetched = when (val answer = tmdb.title(id)) {
            is TmdbAnswer.Found -> answer.value
            is TmdbAnswer.Failed -> return@post call.respondProblem(answer.problem)
        }
        when (val result = store.add(id, fetched, clock.instant())) {
            is AddResult.Added -> call.respond(HttpStatusCode.Created, AddedResponse(result.id, fetched.posterFailed))
            is AddResult.Present -> call.respond(HttpStatusCode.Conflict, PresentResponse(result.id))
        }
    }

    route("/titles/{id}") {
        get {
            // Checked first, so that a Visitor cannot tell which Titles exist.
            if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
            val title = call.titleId()?.let { store.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(title.toResponse(posters.has(title.id)))
        }

        delete {
            val removed = call.titleId()?.let { store.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

fun ApplicationCall.titleId(): Long? = parameters["id"]?.toLongOrNull()

private fun Title.toResponse(hasPoster: Boolean) = with(details) {
    TitleResponse(
        id, tmdbId.kind, name, year, status, goesOn(tmdbId.kind), runtime, hasPoster,
        seasons.map { SeasonResponse(it.number, it.airDate?.toString(), it.episodes.size) },
    )
}
