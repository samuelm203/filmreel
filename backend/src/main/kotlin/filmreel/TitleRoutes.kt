// What does not apply or is not for a Visitor is left out of the JSON, which needs EncodeDefault.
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
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

private const val MAX_NAME = 200

@Serializable
private data class ReelResponse(val titles: List<ReelTitle>)

/** Everyone sees poster and name. The rest is left out for a Visitor, and so is a Title without a name. */
@Serializable
private data class ReelTitle(
    val id: Long,
    val name: String?,
    val hasPoster: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val status: Status? = null,
    /** Whether TMDB no longer has it. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val gone: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val ownName: String? = null,
    /** The numbers of its New Seasons, if there are any. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val newSeasons: List<Int>? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
)

@Serializable
private data class AddRequest(val kind: Kind, val tmdbId: Int)

@Serializable
private data class AddedResponse(val id: Long, val posterFailed: Boolean)

@Serializable
private data class RefreshedResponse(val posterFailed: Boolean)

@Serializable
private data class NameRequest(val name: String)

/** The Title that is on the reel already. */
@Serializable
data class PresentResponse(val titleId: Long)

@Serializable
private data class TitleResponse(
    val id: Long,
    val kind: Kind,
    /** Its number at TMDB, all that is left to tell what it is once the name is gone. */
    val tmdbId: Int,
    /** The one given by the Owner, or else the one from TMDB. */
    val name: String?,
    val ownName: String?,
    /** Whether TMDB no longer has it. */
    val gone: Boolean,
    /** When all this was fetched from TMDB; null if it was deleted, because it could not be refreshed for too long. */
    val refreshedAt: String?,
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
    /** The numbers of those that are New Seasons. */
    val newSeasons: List<Int>,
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
    refresher: Refresher,
    sessions: Sessions,
    clock: Clock,
) {
    get("/reel") {
        val withPoster = posters.titleIds()
        if (!call.isOwner(sessions)) {
            return@get call.respond(ReelResponse(store.names().map { (id, name) -> ReelTitle(id, name, id in withPoster) }))
        }
        val viewingsByTitle = viewings.byTitle()
        val today = LocalDate.now(clock)
        call.respond(
            ReelResponse(
                store.all().map { title ->
                    val ofTitle = viewingsByTitle[title.id].orEmpty()
                    ReelTitle(
                        title.id, title.name, title.id in withPoster, ofTitle.titleStatus(title), title.isGone.takeIf { it }, title.ownName,
                        ofTitle.newSeasons(title, today).ifEmpty { null }, ofTitle.titleRating(),
                    )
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
            call.respond(title.toResponse(viewings.of(title.id), posters.has(title.id), LocalDate.now(clock)))
        }

        post("/refresh") {
            when (val answer = call.titleId()?.let { refresher.refresh(it) }) {
                null -> call.respond(HttpStatusCode.NotFound)
                is TmdbAnswer.Found -> call.respond(RefreshedResponse(answer.value.posterFailed))
                is TmdbAnswer.Failed -> call.respondProblem(answer.problem)
            }
        }

        put("/name") {
            val name = call.receive<NameRequest>().name.trim()
            val problem = when {
                name.isEmpty() -> "Enter a name."
                name.length > MAX_NAME -> "Use at most $MAX_NAME characters."
                else -> null
            }
            if (problem != null) return@put call.respond(HttpStatusCode.BadRequest, ProblemsResponse(mapOf("name" to problem)))
            call.respondToRenaming { store.rename(it, name) }
        }

        delete("/name") { call.respondToRenaming { store.rename(it, null) } }

        delete {
            val removed = call.titleId()?.let { store.remove(it) } ?: false
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

fun ApplicationCall.titleId(): Long? = parameters["id"]?.toLongOrNull()

fun Season.toResponse() = SeasonResponse(number, startsOn?.toString(), completeOn?.toString(), episodes.size)

private suspend fun ApplicationCall.respondToRenaming(rename: suspend (Long) -> Boolean) {
    val renamed = titleId()?.let { rename(it) } ?: false
    respond(if (renamed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
}

private fun Title.toResponse(viewings: List<Viewing>, hasPoster: Boolean, today: LocalDate) = with(details) {
    TitleResponse(
        id, tmdbId.kind, tmdbId.number, this@toResponse.name, ownName, isGone, fetchedAt?.toString(), year,
        viewings.titleStatus(this@toResponse), status, goesOn(tmdbId.kind), runtime, hasPoster,
        seasons.map { it.toResponse() },
        viewings.newSeasons(this@toResponse, today),
        viewings.titleRating(),
    )
}
