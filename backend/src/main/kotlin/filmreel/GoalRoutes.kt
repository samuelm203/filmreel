package filmreel

import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import java.time.Clock
import java.time.LocalDate

private const val MAX_GOAL = 1000

/** [thisYear] is where a goal is ahead or behind, and the browser may be in another one around New Year. */
@Serializable
private data class GoalsResponse(val thisYear: Int, val goals: List<GoalResponse>)

/** [finished] counts like the series or films of the year in the statistics. [ahead] is null for any year but the current one. */
@Serializable
private data class GoalResponse(val year: Int, val kind: Kind, val viewings: Int, val finished: Int, val ahead: Int?)

/** Taken as any JSON value, so that what is not a whole number is answered like any other wrong entry. */
@Serializable
private data class GoalInput(val viewings: JsonElement? = null) {
    fun count(): Int? = (viewings as? JsonPrimitive)?.takeUnless { it.isString }?.intOrNull?.takeIf { it in 1..MAX_GOAL }
}

fun Route.goals(goals: GoalStore, titles: TitleStore, viewings: ViewingStore, sessions: Sessions, clock: Clock) {
    get("/goals") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val today = LocalDate.now(clock)
        val kinds = titles.ids().entries.associate { (tmdbId, id) -> id to tmdbId.kind }
        val finished = viewings.byTitle().values.flatten().groupBy { kinds[it.titleId] }.mapValues { it.value.finishedByYear() }
        call.respond(
            GoalsResponse(
                today.year,
                goals.all().map { goal ->
                    val count = finished[goal.kind]?.get(goal.year) ?: 0
                    GoalResponse(goal.year, goal.kind, goal.viewings, count, goal.ahead(count, today))
                },
            ),
        )
    }

    route("/goals/{year}/{kind}") {
        put {
            // Next year's goals can be set as well.
            val year = call.year()?.takeIf { it in EARLIEST_DATE.year..LocalDate.now(clock).year + 1 }
            val kind = call.kind()
            if (year == null || kind == null) return@put call.respond(HttpStatusCode.NotFound)
            val count = call.receive<GoalInput>().count() ?: return@put call.respond(
                HttpStatusCode.BadRequest,
                ProblemsResponse(mapOf("viewings" to "Enter a whole number from 1 to $MAX_GOAL.")),
            )
            goals.set(Goal(year, kind, count))
            call.respond(HttpStatusCode.NoContent)
        }

        delete {
            val year = call.year()
            val kind = call.kind()
            val removed = year != null && kind != null && goals.remove(year, kind)
            call.respond(if (removed) HttpStatusCode.NoContent else HttpStatusCode.NotFound)
        }
    }
}

private fun ApplicationCall.year(): Int? = parameters["year"]?.toIntOrNull()

private fun ApplicationCall.kind(): Kind? = Kind.entries.find { it.key == parameters["kind"] }
