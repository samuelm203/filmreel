// What is unrated leaves the rating out of the JSON, which needs EncodeDefault.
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
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.time.Clock
import java.time.LocalDate

@Serializable
private data class ViewingsResponse(val viewings: List<ViewingResponse>)

@Serializable
private data class ViewingResponse(
    val id: Long,
    val status: Status,
    val stretches: List<StretchResponse>,
    /** Left out while unrated. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val rating: Int? = null,
    /** The Rating from before going on, to suggest when finishing. It does not count meanwhile. Left out if there is none. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val ratingSetAside: Int? = null,
)

@Serializable
private data class StretchResponse(val startedOn: String?, val finishedOn: String?, val firstSeason: Int?, val lastSeason: Int?)

/** What the Owner enters, with dates in ISO form. What of it is needed, and whether a year will do, depends on the request. */
@Serializable
private data class ViewingDetails(
    val startedOn: String? = null,
    val finishedOn: String? = null,
    val lastSeason: Int? = null,
    /** Taken as any JSON value, so that what is not a whole number is answered like any other wrong entry. */
    val rating: JsonElement? = null,
) {
    fun tidied() = copy(startedOn = startedOn?.trim()?.ifEmpty { null }, finishedOn = finishedOn?.trim()?.ifEmpty { null })

    /** What is wrong with these tidied details in themselves, by field; empty if nothing is. */
    fun problems(required: String?, mayBeYear: Boolean, clock: Clock): Map<String, String> = buildMap {
        if (startedOn != null || required == "startedOn") dateProblem(startedOn, clock)?.let { put("startedOn", it) }
        if (finishedOn != null || required == "finishedOn") {
            val problem = if (mayBeYear) FinishDate.problem(finishedOn, clock) else dateProblem(finishedOn, clock)
            problem?.let { put("finishedOn", it) }
        }
        if (rating != null && rating.stars() == null) putAll(ratingProblem)
    }
}

@Serializable
private data class RatingInput(val rating: JsonElement? = null)

/** The Rating this is; null if it is none. */
fun JsonElement.stars(): Int? = (this as? JsonPrimitive)?.takeUnless { it.isString }?.intOrNull?.takeIf { it in 1..5 }

val ratingProblem = mapOf("rating" to "Choose 1 to 5 stars.")

fun Route.viewings(titles: TitleStore, viewings: ViewingStore, sessions: Sessions, clock: Clock) {
    route("/titles/{id}/viewings") {
        get {
            if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
            val title = call.id()?.let { titles.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
            call.respond(ViewingsResponse(viewings.of(title.id).map { it.toResponse() }))
        }

        post {
            val details = call.receiveDetails(required = "startedOn", clock) ?: return@post
            call.respondToChange(HttpStatusCode.Created) { viewings.start(it, LocalDate.parse(details.startedOn)) }
        }
    }

    // Going on with New Seasons, which adds a Stretch to the latest finished Viewing.
    post("/titles/{id}/stretches") {
        val details = call.receiveDetails(required = "startedOn", clock) ?: return@post
        call.respondToChange(HttpStatusCode.Created) { viewings.goOn(it, LocalDate.parse(details.startedOn)) }
    }

    post("/titles/{id}/past-viewings") {
        val details = call.receiveDetails(required = "finishedOn", clock, mayBeYear = true) ?: return@post
        call.respondToChange(HttpStatusCode.Created) {
            viewings.record(
                it, details.startedOn?.let(LocalDate::parse), FinishDate.parse(details.finishedOn!!), details.lastSeason,
                details.rating?.stars(),
            )
        }
    }

    route("/viewings/{id}") {
        post("/finish") {
            val details = call.receiveDetails(required = "finishedOn", clock) ?: return@post
            call.respondToChange { viewings.finish(it, LocalDate.parse(details.finishedOn), details.lastSeason, details.rating?.stars()) }
        }

        put("/stretches/{number}") {
            val number = call.parameters["number"]?.toIntOrNull() ?: return@put call.respond(HttpStatusCode.NotFound)
            // Whether a start date is needed depends on the Stretch.
            val details = call.receiveDetails(required = null, clock, mayBeYear = true) ?: return@put
            call.respondToChange {
                viewings.correct(
                    it, number, details.startedOn?.let(LocalDate::parse), details.finishedOn?.let(FinishDate::parse), details.lastSeason,
                )
            }
        }

        // Gives up going on, and nothing but that.
        delete("/going-on") { call.respondToChange { viewings.stopGoingOn(it) } }

        put("/rating") {
            val stars = call.receive<RatingInput>().rating?.stars()
                ?: return@put call.respond(HttpStatusCode.BadRequest, ProblemsResponse(ratingProblem))
            call.respondToChange { viewings.rate(it, stars) }
        }

        delete("/rating") { call.respondToChange { viewings.rate(it, null) } }

        delete {
            when (call.id()?.let { viewings.delete(it) }) {
                is ViewingChange.Done -> call.respond(HttpStatusCode.NoContent)
                ViewingChange.Conflict -> call.respond(HttpStatusCode.Conflict)
                else -> call.respond(HttpStatusCode.NotFound)
            }
        }
    }
}

private fun ApplicationCall.id(): Long? = parameters["id"]?.toLongOrNull()

/** Reads details that are valid in themselves, or answers the request with what is wrong and returns null. */
private suspend fun ApplicationCall.receiveDetails(required: String?, clock: Clock, mayBeYear: Boolean = false): ViewingDetails? {
    val details = receive<ViewingDetails>().tidied()
    val problems = details.problems(required, mayBeYear, clock)
    if (problems.isEmpty()) return details
    respond(HttpStatusCode.BadRequest, ProblemsResponse(problems))
    return null
}

/** Makes the change to the Title or Viewing in the path and answers with what became of it. */
private suspend fun ApplicationCall.respondToChange(
    success: HttpStatusCode = HttpStatusCode.OK,
    change: suspend (Long) -> ViewingChange,
) = when (val result = id()?.let { change(it) } ?: ViewingChange.NotFound) {
    is ViewingChange.Done -> respond(success, result.viewing.toResponse())
    is ViewingChange.Invalid -> respond(HttpStatusCode.BadRequest, ProblemsResponse(result.problems))
    ViewingChange.NotFound -> respond(HttpStatusCode.NotFound)
    ViewingChange.Conflict -> respond(HttpStatusCode.Conflict)
}

private fun Viewing.toResponse() = ViewingResponse(
    id,
    status(),
    stretches.map { StretchResponse(it.startedOn?.toString(), it.finishedOn?.toString(), it.firstSeason, it.lastSeason) },
    rating,
    givenRating.takeIf { isGoingOn },
)
