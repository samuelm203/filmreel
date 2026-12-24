package filmreel

import io.ktor.http.HttpStatusCode
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.Serializable

@Serializable
private data class StatisticsResponse(val years: List<YearResponse>, val leftOut: Int, val partlyLeftOut: Int)

@Serializable
private data class YearResponse(val year: Int, val series: Int, val films: Int, val minutes: Int, val incomplete: Boolean)

fun Route.statistics(titles: TitleStore, viewings: ViewingStore, sessions: Sessions) {
    get("/statistics") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val result = statistics(titles.all(), viewings.byTitle())
        call.respond(
            StatisticsResponse(
                result.years.map { YearResponse(it.year, it.series, it.films, it.minutes, it.isIncomplete) },
                result.leftOut,
                result.partlyLeftOut,
            ),
        )
    }
}
