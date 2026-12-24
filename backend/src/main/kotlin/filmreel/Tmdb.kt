package filmreel

import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.isSuccess
import io.ktor.utils.io.readBuffer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.io.readByteArray
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.slf4j.LoggerFactory
import java.io.Closeable
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

private const val API = "https://api.themoviedb.org/3"
private const val IMAGES = "https://image.tmdb.org/t/p"

private const val MAX_ANSWER = 8 * 1024 * 1024
private const val MAX_POSTER = 2 * 1024 * 1024

/** TMDB sends 20 results a page, some of which are people. */
private const val SEARCHED_PAGES = 3

/** As many as TMDB appends to one answer. */
private const val SEASONS_PER_REQUEST = 20

private val posterPattern = Regex("[A-Za-z0-9_-]{1,64}\\.(jpg|png)")

private val log = LoggerFactory.getLogger(Tmdb::class.java)

/** What was asked of TMDB, or why it is not to be had. */
sealed interface TmdbAnswer<out T> {
    data class Found<T>(val value: T) : TmdbAnswer<T>
    data class Failed(val problem: TmdbProblem) : TmdbAnswer<Nothing>
}

enum class TmdbProblem {
    /** There is no token. */
    NOT_SET_UP,

    /** TMDB does not accept the token. */
    REFUSED,

    /** TMDB limits how often it can be asked. */
    BUSY,

    /** TMDB has no such Title. */
    NOT_FOUND,

    /** Slow, unreachable or out of order. */
    UNAVAILABLE,
}

/** [poster] names its poster for [Tmdb.searchPoster]. */
data class TmdbResult(val id: TmdbId, val name: String, val year: Int?, val poster: String?)

/** Everything about one Title. */
class TmdbTitle(
    val details: TitleDetails,
    val poster: PosterImage?,
    /** Whether TMDB has a poster that could not be had just now. */
    val posterFailed: Boolean,
)

/** The message is safe to log. */
private open class TmdbException(val problem: TmdbProblem, message: String) : Exception(message)

private class TooLargeException(limit: Int) : TmdbException(TmdbProblem.UNAVAILABLE, "Larger than $limit bytes")

/** The only source of Titles, see https://developer.themoviedb.org/reference/intro/getting-started. */
class Tmdb(engine: HttpClientEngine, private val token: String?, private val timeout: Duration = 5.seconds) : Closeable {
    // The token goes only where it is sent on purpose, so redirects are not followed.
    private val http = HttpClient(engine) { followRedirects = false }

    /** Whether there is a token, without which it need not be asked. */
    val isSetUp get() = token != null

    /** Finds series and films by name, best match first. */
    suspend fun search(text: String): TmdbAnswer<List<TmdbResult>> = attempt("Searching TMDB") {
        val pages = coroutineScope {
            (1..SEARCHED_PAGES).map { page ->
                async { json("/search/multi", "query" to text, "include_adult" to "false", "page" to "$page") }
            }.awaitAll()
        }
        pages.flatMap { page ->
            if (page["results"] !is JsonArray) throw TmdbException(TmdbProblem.UNAVAILABLE, "No results in the answer")
            page.objectsAt("results").mapNotNull { it.toResult() }
        }.distinctBy { it.id }
    }

    /** Fetches everything about a Title. If only the poster fails, the rest is still an answer. */
    suspend fun title(id: TmdbId): TmdbAnswer<TmdbTitle> = attempt("Fetching ${id.kind.key} ${id.number} from TMDB") {
        val answer = json(if (id.kind == Kind.SERIES) "/tv/${id.number}" else "/movie/${id.number}")
        val details = TitleDetails(
            name = answer.nameOf(id.kind) ?: throw TmdbException(TmdbProblem.UNAVAILABLE, "No name in the answer"),
            year = answer.yearOf(id.kind),
            status = answer.textAt("status"),
            runtime = if (id.kind == Kind.FILM) answer.runtime() else null,
            seasons = if (id.kind == Kind.SERIES) seasons(id.number, answer) else emptyList(),
        )
        val hasPoster = answer.textAt("poster_path") != null
        val poster = answer.poster()?.let { poster(it, "w500") }
        TmdbTitle(details, poster, posterFailed = hasPoster && poster == null)
    }

    /** Fetches only the seasons of a series. */
    suspend fun seasons(series: Int): TmdbAnswer<List<Season>> =
        attempt("Fetching the seasons of series $series from TMDB") { seasons(series, json("/tv/$series")) }

    /** Fetches the small poster a [TmdbResult] names; null if there is no such poster or it cannot be had. */
    suspend fun searchPoster(poster: String): PosterImage? = poster.takeIf(posterPattern::matches)?.let { poster(it, "w185") }

    /** The episodes are not in the answer about a series, so they are asked for with as few requests as possible. */
    private suspend fun seasons(series: Int, answer: JsonObject): List<Season> {
        // Taking this for a series without seasons would delete those stored.
        if (answer["seasons"] !is JsonArray) throw TmdbException(TmdbProblem.UNAVAILABLE, "No seasons in the answer")
        return answer.objectsAt("seasons")
            .mapNotNull { season -> season.numberAt("season_number")?.takeIf { it > 0 }?.let { it to season } }
            .distinctBy { (number) -> number }.sortedBy { (number) -> number }
            .chunked(SEASONS_PER_REQUEST).flatMap { seasons ->
                val episodes = episodes(series, seasons.map { (number) -> number })
                seasons.map { (number, season) -> Season(number, season.dateAt("air_date"), episodes.getValue(number)) }
            }
    }

    /** The episodes of these seasons, by season. */
    private suspend fun episodes(series: Int, seasons: List<Int>): Map<Int, List<Episode>> {
        val answer = try {
            json("/tv/$series", "append_to_response" to seasons.joinToString(",") { "season/$it" })
        } catch (e: TooLargeException) {
            // TMDB tells the cast and crew of every episode, which is a lot for a series that runs daily.
            if (seasons.size == 1) throw e
            return seasons.chunked((seasons.size + 1) / 2).fold(emptyMap()) { all, some -> all + episodes(series, some) }
        }
        return seasons.associateWith { answer.objectAt("season/$it")?.episodes() ?: episodes(series, it) }
    }

    /** Asks for a season that was left out of the answer about its series. Only TMDB saying so means that it has no episodes. */
    private suspend fun episodes(series: Int, season: Int): List<Episode> = try {
        json("/tv/$series/season/$season").episodes() ?: throw TmdbException(TmdbProblem.UNAVAILABLE, "No episodes in the answer")
    } catch (e: TmdbException) {
        if (e.problem == TmdbProblem.NOT_FOUND) emptyList() else throw e
    }

    private suspend fun poster(name: String, size: String): PosterImage? {
        val answer = attempt("Fetching a poster from TMDB") {
            val bytes = get("$IMAGES/$size/$name", MAX_POSTER)
            posterImage(bytes) ?: throw TmdbException(TmdbProblem.UNAVAILABLE, "Not an image")
        }
        return (answer as? TmdbAnswer.Found)?.value
    }

    private suspend fun json(path: String, vararg parameters: Pair<String, String>): JsonObject {
        val token = token ?: throw TmdbException(TmdbProblem.NOT_SET_UP, "There is no token")
        val body = get(API + path, MAX_ANSWER) {
            // In a header rather than the address, because addresses end up in logs and error messages.
            header(HttpHeaders.Authorization, "Bearer $token")
            parameter("language", "en-US")
            parameters.forEach { (name, value) -> parameter(name, value) }
        }
        return Json.parseToJsonElement(body.decodeToString()).jsonObject
    }

    private suspend fun get(
        url: String,
        limit: Int,
        configure: HttpRequestBuilder.() -> Unit = {},
    ): ByteArray = withTimeoutOrNull(timeout) {
        http.prepareGet(url) {
            header(HttpHeaders.UserAgent, "filmreel")
            configure()
        }.execute { it.body(limit) }
    } ?: throw TmdbException(TmdbProblem.UNAVAILABLE, "Took too long")

    override fun close() = http.close()
}

private fun JsonObject.toResult(): TmdbResult? {
    val kind = when (textAt("media_type")) {
        "tv" -> Kind.SERIES
        "movie" -> Kind.FILM
        else -> return null
    }
    return TmdbResult(
        id = TmdbId(kind, numberAt("id") ?: return null),
        name = nameOf(kind) ?: return null,
        year = yearOf(kind),
        poster = poster(),
    )
}

private fun JsonObject.nameOf(kind: Kind) = textAt(if (kind == Kind.SERIES) "name" else "title")

private fun JsonObject.yearOf(kind: Kind) = dateAt(if (kind == Kind.SERIES) "first_air_date" else "release_date")?.year

/** The name of the poster's file, without the slash that TMDB puts in front. */
private fun JsonObject.poster() = textAt("poster_path")?.removePrefix("/")?.takeIf(posterPattern::matches)

/** TMDB writes 0 for a runtime it does not know. */
private fun JsonObject.runtime() = numberAt("runtime")?.takeIf { it > 0 }

/** Null if the answer does not tell them. */
private fun JsonObject.episodes(): List<Episode>? = if (this["episodes"] !is JsonArray) null else objectsAt("episodes")
    .mapNotNull { episode -> episode.numberAt("episode_number")?.let { Episode(it, episode.dateAt("air_date"), episode.runtime()) } }
    .distinctBy { it.number }.sortedBy { it.number }

private suspend fun HttpResponse.body(limit: Int): ByteArray {
    if (!status.isSuccess()) throw TmdbException(status.problem(), "Status ${status.value}")
    val bytes = bodyAsChannel().readBuffer(limit + 1L).readByteArray()
    if (bytes.size > limit) throw TooLargeException(limit)
    return bytes
}

private fun HttpStatusCode.problem() = when (this) {
    HttpStatusCode.Unauthorized, HttpStatusCode.Forbidden -> TmdbProblem.REFUSED
    HttpStatusCode.NotFound -> TmdbProblem.NOT_FOUND
    HttpStatusCode.TooManyRequests -> TmdbProblem.BUSY
    else -> TmdbProblem.UNAVAILABLE
}

private suspend fun <T> attempt(what: String, block: suspend () -> T): TmdbAnswer<T> = try {
    TmdbAnswer.Found(block())
} catch (e: Exception) {
    // If this request itself was cancelled, there is nobody left to answer.
    if (e is CancellationException) currentCoroutineContext().ensureActive()
    log.warn("{} failed: {}", what, e.reason())
    TmdbAnswer.Failed((e as? TmdbException)?.problem ?: TmdbProblem.UNAVAILABLE)
}

/** Exceptions from elsewhere may quote the request, so only their type is told. */
private fun Exception.reason() = if (this is TmdbException) message else this::class.simpleName
