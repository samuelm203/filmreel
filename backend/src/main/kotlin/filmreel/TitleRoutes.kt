// What is unrated or not for a Visitor is left out of the JSON, which needs EncodeDefault.
@file:OptIn(ExperimentalSerializationApi::class)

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
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import java.time.Clock

@Serializable
private data class ReelResponse(val titles: List<ReelTitle>)

/** Everyone sees poster and name. The rest is left out for a Visitor. */
@Serializable
private data class ReelTitle(
    val id: Long,
    val name: String,
    val hasPoster: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val status: Status? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
)

@Serializable
private data class AddRequest(val kind: Kind, val tmdbId: Int)

@Serializable
private data class AddedResponse(val id: Long, val posterFailed: Boolean)

/** The Title that is on the reel already. */
@Serializable
data class PresentResponse(val titleId: Long)

@Serializable
private data class TitleResponse(
    val id: Long,
    val kind: Kind,
    val name: String,
    val year: Int?,
    val status: Status,
    /** In the words of TMDB. */
    val tmdbStatus: String?,
    /** Whether a series has more to come; null for a film or if TMDB does not say. */
    val goesOn: Boolean?,
    /** Minutes, of a film only. */
    val runtime: Int?,
    val hasPoster: Boolean,
    val seasons: List<SeasonResponse>,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
)

@Serializable
data class SeasonResponse(
    val number: Int,
    val startsOn: String?,
    /** When all its episodes have aired; null if TMDB does not say so of every one. */
    val completeOn: String?,
    val episodes: Int,
)

fun Route.titles(
    store: TitleStore,
    viewings: ViewingStore,
    posters: PosterStore,
    tmdb: Tmdb,
    sessions: Sessions,
    clock: Clock,
) {
    get("/reel") {
        val withPoster = posters.titleIds()
        // Null for a Visitor.
        val viewingsByTitle = if (call.isOwner(sessions)) viewings.byTitle() else null
        call.respond(
            ReelResponse(
                store.names().map { (id, name) ->
                    val ofTitle = viewingsByTitle?.let { it[id].orEmpty() }
                    ReelTitle(id, name, id in withPoster, ofTitle?.titleStatus(), ofTitle?.titleRating())
                },
            ),
        )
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
            call.respond(title.toResponse(viewings.of(title.id), posters.has(title.id)))
        }

        delete {
            val removed = call.titleId()?.let { store.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

fun ApplicationCall.titleId(): Long? = parameters["id"]?.toLongOrNull()

fun Season.toResponse() = SeasonResponse(number, startsOn?.toString(), completeOn?.toString(), episodes.size)

private fun Title.toResponse(viewings: List<Viewing>, hasPoster: Boolean) = with(details) {
    TitleResponse(
        id, tmdbId.kind, name, year, viewings.titleStatus(), status, goesOn(tmdbId.kind), runtime, hasPoster,
        seasons.map { it.toResponse() },
        viewings.titleRating(),
    )
}
