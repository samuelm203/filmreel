package filmreel

import io.ktor.client.engine.mock.respond
import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.client.statement.readRawBytes
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.awaitCancellation
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.milliseconds

private const val SEARCH = "/3/search/multi"
private const val POSTER = "/t/p/w185/dune.jpg"
private const val NOTHING = """{"page":1,"results":[],"total_pages":1,"total_results":0}"""

/** Answers with one page of results. */
private fun results(vararg results: String): Answer = { request ->
    respond(if (request.url.parameters["page"] == "1") """{"page":1,"results":[${results.joinToString(",")}]}""" else NOTHING)
}

private const val DUNE = """{"id":438631,"media_type":"movie","title":"Dune","original_title":"Dune: Part One",
    "release_date":"2021-09-15","poster_path":"/dune.jpg"}"""

private suspend fun HttpResponse.problem() = json().getValue("problem").jsonPrimitive.content

class SearchTest {
    @Test
    fun `one search finds series and films, but no people`() {
        val fake = FakeTmdb(
            SEARCH to results(
                DUNE,
                """{"id":7,"media_type":"person","name":"June Dune","known_for":[$DUNE]}""",
                """{"id":438631,"media_type":"tv","name":"Dune: Prophecy","first_air_date":"2024-11-17","poster_path":null}""",
            ),
        )
        filmreelTest(tmdb = fake.tmdb()) {
            val response = client.owner().search(" dune & sand ")

            assertEquals(HttpStatusCode.OK, response.status)
            assertEquals(
                Json.parseToJsonElement(
                    """{"results":[
                        {"kind":"film","tmdbId":438631,"name":"Dune","year":2021,"poster":"dune.jpg","titleId":null},
                        {"kind":"series","tmdbId":438631,"name":"Dune: Prophecy","year":2024,"poster":null,"titleId":null}]}""",
                ),
                response.json(),
            )
            for (request in fake.requests) {
                assertEquals("api.themoviedb.org", request.url.host)
                assertEquals("dune & sand", request.url.parameters["query"])
                assertEquals("en-US", request.url.parameters["language"])
                assertEquals("false", request.url.parameters["include_adult"])
                assertEquals("Bearer $TMDB_TOKEN", request.headers[HttpHeaders.Authorization])
                assertFalse(TMDB_TOKEN in request.url.toString())
            }
        }
    }

    @Test
    fun `later pages of TMDB are searched as well, and what moved between them is listed once`() {
        val fake = FakeTmdb(
            SEARCH to { request ->
                val page = request.url.parameters["page"]!!.toInt()
                respond("""{"results":[{"id":$page,"media_type":"tv","name":"$page"},{"id":${page + 1},"media_type":"tv","name":"${page + 1}"}]}""")
            },
        )
        filmreelTest(tmdb = fake.tmdb()) {
            val names = client.owner().search("it").json().getValue("results").jsonArray.map { it.jsonObject.getValue("name").jsonPrimitive.content }
            assertEquals(listOf("1", "2", "3", "4"), names)
        }
    }

    @Test
    fun `what TMDB leaves out or gets wrong costs only that field or result`() {
        val fake = FakeTmdb(
            SEARCH to results(
                """{"id":1,"media_type":"tv","name":"Plain"}""",
                """{"id":2,"media_type":"movie","title":"Odd","release_date":"","poster_path":"/../../3/account.jpg"}""",
                """{"id":3,"media_type":"movie","title":" "}""",
                """{"media_type":"movie","title":"No id"}""",
                "null",
            ),
        )
        filmreelTest(tmdb = fake.tmdb()) {
            assertEquals(
                Json.parseToJsonElement(
                    """{"results":[{"kind":"series","tmdbId":1,"name":"Plain","year":null,"poster":null,"titleId":null},
                        {"kind":"film","tmdbId":2,"name":"Odd","year":null,"poster":null,"titleId":null}]}""",
                ),
                client.owner().search("x").json(),
            )
        }
    }

    @Test
    fun `a Title on the reel is marked, but not one of the other kind with the same number`() {
        val fake = FakeTmdb(
            SEARCH to results(DUNE, """{"id":438631,"media_type":"tv","name":"Dune: Prophecy"}"""),
            "/3/movie/438631" to answer("""{"title":"Dune"}"""),
        )
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            val id = owner.add("film", 438631).id()

            val marks = owner.search("dune").json().getValue("results").jsonArray.map { it.jsonObject.getValue("titleId").jsonPrimitive.contentOrNull }
            assertEquals(listOf("$id", null), marks)
        }
    }

    @Test
    fun `without a token the app starts and the search says that it is not set up`() {
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb(token = null)) {
            val owner = client.owner()
            for (response in listOf(owner.search("dune"), owner.add("film", 1))) {
                assertEquals(HttpStatusCode.ServiceUnavailable, response.status)
                assertEquals("not-set-up", response.problem())
            }
            assertEquals(HttpStatusCode.OK, client.get("/api/reel").status)
            assertEquals(emptyList(), fake.requests)
        }
    }

    @Test
    fun `the token comes from the environment`() {
        val env = mapOf("FILMREEL_PASSWORD_HASH" to testConfig(Path.of("x")).passwordHash)
        assertEquals("abc", Config.from(env + ("FILMREEL_TMDB_TOKEN" to " abc\n")).tmdbToken)
        assertNull(Config.from(env + ("FILMREEL_TMDB_TOKEN" to " ")).tmdbToken)
        assertNull(Config.from(env).tmdbToken)
    }

    @Test
    fun `if TMDB fails, the search says so and the rest keeps working`() {
        val slow: Answer = { awaitCancellation() }
        val unreachable: Answer = { throw IOException("no route, $TMDB_TOKEN") }
        val failures = mapOf<String, Pair<Answer, String>>(
            "limited" to (answer("{}", HttpStatusCode.TooManyRequests) to "busy"),
            "refused" to (answer("{}", HttpStatusCode.Unauthorized) to "refused"),
            "broken" to (answer("oops", HttpStatusCode.BadGateway) to "unavailable"),
            "not JSON" to (answer("<html>") to "unavailable"),
            "not results" to (answer("{}") to "unavailable"),
            "redirected" to (answer("", HttpStatusCode.Found) to "unavailable"),
            "slow" to (slow to "unavailable"),
            "unreachable" to (unreachable to "unavailable"),
        )
        for ((name, failure) in failures) {
            val (search, problem) = failure
            val fake = FakeTmdb(SEARCH to search, "/3/movie/1" to search)
            filmreelTest(tmdb = fake.tmdb(timeout = 100.milliseconds)) {
                val owner = client.owner()
                for (response in listOf(owner.search("dune"), owner.add("film", 1))) {
                    assertEquals(HttpStatusCode.ServiceUnavailable, response.status, name)
                    assertEquals("""{"problem":"$problem"}""", response.bodyAsText(), name)
                }
                assertEquals("""{"titles":[]}""", client.get("/api/reel").bodyAsText(), name)
            }
        }
    }

    @Test
    fun `an empty or endless search is refused without asking TMDB`() {
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb()) {
            for (text in listOf("", "  ", "x".repeat(201))) {
                val response = client.owner().search(text)
                assertEquals(HttpStatusCode.BadRequest, response.status)
                assertEquals(setOf("q"), response.json().getValue("errors").jsonObject.keys)
            }
            assertEquals(emptyList(), fake.requests)
        }
    }

    @Test
    fun `the Owner sees the posters of results through the server, without the token`() {
        val fake = FakeTmdb(POSTER to image(JPEG))
        filmreelTest(tmdb = fake.tmdb()) {
            val poster = client.owner().get("/api/search/posters/dune.jpg")

            assertContentEquals(JPEG, poster.readRawBytes())
            assertEquals("image/jpeg", poster.headers[HttpHeaders.ContentType])
            assertEquals("nosniff", poster.headers["X-Content-Type-Options"])
            assertEquals("private, max-age=86400", poster.headers[HttpHeaders.CacheControl])
            val request = fake.requests.single()
            assertEquals("image.tmdb.org", request.url.host)
            assertNull(request.headers[HttpHeaders.Authorization])
        }
    }

    @Test
    fun `only the name of a poster is accepted, never an address`() {
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb()) {
            for (poster in listOf("..%2F..%2F3%2Faccount.jpg", "dune.svg", "dune", "dune.jpg%0A", "a%3Fb.jpg", "%40elsewhere.example%2Fa.jpg", "a%23.jpg")) {
                assertEquals(HttpStatusCode.NotFound, client.owner().get("/api/search/posters/$poster").status, poster)
            }
            assertEquals(emptyList(), fake.requests)
        }
    }

    @Test
    fun `a Visitor cannot search and TMDB is not asked for them`() {
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb()) {
            for (visitor in listOf<suspend (String) -> HttpResponse>({ client.get(it) }, { Owner(client, "made-up").get(it) })) {
                for (path in listOf("/api/search?q=dune", "/api/search", "/api/search/posters/dune.jpg")) {
                    val response = visitor(path)
                    assertEquals(HttpStatusCode.Unauthorized, response.status, path)
                    assertEquals("", response.bodyAsText(), path)
                }
            }
            assertEquals(emptyList(), fake.requests)
        }
    }
}
