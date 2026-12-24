package filmreel

import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.Serializable

private const val MAX_QUERY = 200

@Serializable
private data class SearchResponse(val results: List<SearchResult>)

@Serializable
private data class SearchResult(
    val kind: Kind,
    val tmdbId: Int,
    val name: String,
    val year: Int?,
    val poster: String?,
    /** The Title, if this is on the reel already. */
    val titleId: Long?,
)

/** What is wrong with what was entered, by field. */
@Serializable
data class ProblemsResponse(val errors: Map<String, String>)

/** Why TMDB gave no answer, in words for the program and not for the Owner. */
@Serializable
private data class ProblemResponse(val problem: String)

suspend fun ApplicationCall.respondProblem(problem: TmdbProblem) = respond(
    if (problem == TmdbProblem.NOT_FOUND) HttpStatusCode.NotFound else HttpStatusCode.ServiceUnavailable,
    ProblemResponse(problem.name.lowercase().replace('_', '-')),
)

/** Lets the Owner, and nobody else, look for series and films at TMDB. */
fun Route.titleSearch(titles: TitleStore, tmdb: Tmdb, sessions: Sessions) {
    get("/search") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val query = call.request.queryParameters["q"].orEmpty().trim()
        val problem = when {
            query.isEmpty() -> "Enter the name of a series or a film."
            query.length > MAX_QUERY -> "Use at most $MAX_QUERY characters."
            else -> null
        }
        if (problem != null) return@get call.respond(HttpStatusCode.BadRequest, ProblemsResponse(mapOf("q" to problem)))

        when (val answer = tmdb.search(query)) {
            is TmdbAnswer.Found -> {
                val present = titles.ids()
                call.respond(
                    SearchResponse(answer.value.map { SearchResult(it.id.kind, it.id.number, it.name, it.year, it.poster, present[it.id]) }),
                )
            }
            is TmdbAnswer.Failed -> call.respondProblem(answer.problem)
        }
    }

    // The Owner's browser gets even the posters of search results from here, never from TMDB.
    get("/search/posters/{poster}") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val poster = tmdb.searchPoster(call.parameters["poster"].orEmpty()) ?: return@get call.respond(HttpStatusCode.NotFound)
        call.response.header(HttpHeaders.CacheControl, "private, max-age=86400")
        call.respondPoster(poster)
    }
}
