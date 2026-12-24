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
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

@Serializable
private data class ViewingsResponse(val viewings: List<ViewingResponse>)

@Serializable
private data class ViewingResponse(val id: Long, val status: Status, val stretches: List<StretchResponse>)

@Serializable
private data class StretchResponse(val startedOn: String?, val finishedOn: String?, val firstSeason: Int?, val lastSeason: Int?)

/** What the Owner enters, with dates in ISO form. What of it is needed, and whether a year will do, depends on the request. */
@Serializable
private data class ViewingDetails(val startedOn: String? = null, val finishedOn: String? = null, val lastSeason: Int? = null) {
    fun tidied() = copy(startedOn = startedOn?.trim()?.ifEmpty { null }, finishedOn = finishedOn?.trim()?.ifEmpty { null })

    /** What is wrong with these tidied details in themselves, by field; empty if nothing is. */
    fun problems(required: String?, mayBeYear: Boolean, clock: Clock): Map<String, String> = buildMap {
        if (startedOn != null || required == "startedOn") dateProblem(startedOn, clock)?.let { put("startedOn", it) }
        if (finishedOn != null || required == "finishedOn") {
            val problem = if (mayBeYear) FinishDate.problem(finishedOn, clock) else dateProblem(finishedOn, clock)
            problem?.let { put("finishedOn", it) }
        }
    }
}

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

    post("/titles/{id}/past-viewings") {
        val details = call.receiveDetails(required = "finishedOn", clock, mayBeYear = true) ?: return@post
        call.respondToChange(HttpStatusCode.Created) {
            viewings.record(it, details.startedOn?.let(LocalDate::parse), FinishDate.parse(details.finishedOn!!), details.lastSeason)
        }
    }

    route("/viewings/{id}") {
        post("/finish") {
            val details = call.receiveDetails(required = "finishedOn", clock) ?: return@post
            call.respondToChange { viewings.finish(it, LocalDate.parse(details.finishedOn), details.lastSeason) }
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

        delete {
            val deleted = call.id()?.let { viewings.delete(it) } ?: false
            call.respond(if (deleted) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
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
    id, status(), stretches.map { StretchResponse(it.startedOn?.toString(), it.finishedOn?.toString(), it.firstSeason, it.lastSeason) },
)
