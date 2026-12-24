package filmreel

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

typealias Answer = suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData

const val TMDB_TOKEN = "secret-tmdb-token"

val JPEG = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte()) + ByteArray(100) { it.toByte() }

/** Stands in for TMDB, by path, and remembers what it was asked. The answers can be changed while the app runs. */
class FakeTmdb(vararg paths: Pair<String, Answer>) {
    val answers = mutableMapOf(*paths)
    val requests = CopyOnWriteArrayList<HttpRequestData>()

    fun tmdb(token: String? = TMDB_TOKEN, timeout: Duration = 5.seconds) = Tmdb(
        MockEngine { request ->
            requests += request
            val answer = answers[request.url.encodedPath] ?: error("Nobody should ask for ${request.url}.")
            answer(request)
        },
        token,
        timeout,
    )
}

fun answer(body: String, status: HttpStatusCode = HttpStatusCode.OK): Answer = { respond(body, status) }
fun image(bytes: ByteArray): Answer = { respond(bytes, headers = headersOf(HttpHeaders.ContentType, "image/jpeg")) }

/** Seasons are written as their number, the date of the season and those of its episodes, such as 1:2020-01-01:2020-01-01. Unknown ones are a dash. */
fun seriesAnswer(seasons: String, status: String = "Returning Series", name: String = "Series"): Answer {
    fun date(text: String) = if (text == "-") "null" else "\"$text\""
    val each = seasons.split(" ").filter { it.isNotEmpty() }.map { it.split(":") }
    val listed = each.joinToString(",") { """{"season_number":${it[0]},"air_date":${date(it[1])}}""" }
    val details = each.joinToString("") { season ->
        val episodes = season.drop(2).withIndex().joinToString(",") { (index, on) -> """{"episode_number":${index + 1},"air_date":${date(on)}}""" }
        ""","season/${season[0]}":{"episodes":[$episodes]}"""
    }
    return answer("""{"name":"$name","status":"$status","seasons":[$listed]$details}""")
}

/** What TMDB answers about a series: its seasons, and the episodes of those that are to be appended. */
fun series(name: String, seasons: List<Int>, more: String = "", details: (Int) -> String = ::seasonOf): Answer = { request ->
    val appended = request.url.parameters["append_to_response"].orEmpty().split(",").filter { it.isNotEmpty() }
    // As the real one, which ignores all after the 20th.
    val extra = appended.take(20).joinToString("") { ""","$it":${details(it.substringAfter("/").toInt())}""" }
    val listed = seasons.joinToString(",") { """{"season_number":$it,"air_date":"${2000 + it}-01-01","episode_count":1}""" }
    respond("""{"id":1,"name":"$name","first_air_date":"2001-01-01","status":"Returning Series","seasons":[$listed]$more$extra}""")
}

private fun seasonOf(number: Int) =
    """{"season_number":$number,"episodes":[{"episode_number":1,"air_date":"${2000 + number}-01-01","runtime":${40 + number}}]}"""
