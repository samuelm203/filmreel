package filmreel

import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.client.statement.readRawBytes
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.sql.DriverManager
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.milliseconds

private const val DUNE = """{"id":438631,"title":"Dune","original_title":"Dune: Part One","release_date":"2021-09-15",
    "status":"Released","runtime":155,"poster_path":"/dune.jpg"}"""

private fun dune(poster: Answer = image(JPEG)) = FakeTmdb("/3/movie/438631" to answer(DUNE), "/t/p/w500/dune.jpg" to poster)

/** The rows a query finds, with their columns joined. */
fun rows(file: String, query: String): List<String> = DriverManager.getConnection("jdbc:sqlite:$file").use { connection ->
    val rows = connection.createStatement().executeQuery(query)
    generateSequence { if (rows.next()) (1..rows.metaData.columnCount).joinToString(" ") { rows.getString(it) ?: "-" } else null }.toList()
}

class TitleTest {
    @Test
    fun `adding a film stores what TMDB knows, and the Owner sees it`() {
        val fake = dune()
        lateinit var file: String
        filmreelTest(tmdb = fake.tmdb(), configure = { also { file = it.database.toString() } }) {
            val owner = client.owner()
            val added = owner.add("film", 438631)
            assertEquals(HttpStatusCode.Created, added.status)
            assertEquals("""{"id":${added.id()},"posterFailed":false}""", added.bodyAsText())

            assertEquals(
                Json.parseToJsonElement(
                    """{"id":${added.id()},"kind":"film","tmdbId":438631,"name":"Dune","ownName":null,"gone":false,
                        "refreshedAt":"2026-01-01T12:00:00Z","year":2021,"status":"want-to-watch","tmdbStatus":"Released","goesOn":null,
                        "runtime":155,"hasPoster":true,"seasons":[],"newSeasons":[]}""",
                ),
                owner.get("/api/titles/${added.id()}").json(),
            )
            // 2026-01-01T12:00:00Z, the time of the test.
            assertEquals(listOf("film 438631 1767268800"), rows(file, "SELECT kind, tmdb_id, fetched_at FROM title"))
            assertEquals(listOf("1767268800"), rows(file, "SELECT fetched_at FROM poster"))
            assertEquals("en-US", fake.requests.first().url.parameters["language"])
        }
    }

    @Test
    fun `adding a series stores its seasons and episodes, but not season 0`() {
        val details = { number: Int ->
            if (number == 1) {
                """{"episodes":[{"episode_number":2,"air_date":"2008-01-27","runtime":48},{"episode_number":1,"air_date":"2008-01-20","runtime":58},
                    {"episode_number":3,"air_date":null,"runtime":null},{"episode_number":4,"air_date":"soon","runtime":0}]}"""
            } else {
                """{"episodes":[]}"""
            }
        }
        val fake = FakeTmdb("/3/tv/1396" to series("Breaking Bad", listOf(0, 1, 2), details = details))
        lateinit var file: String
        filmreelTest(tmdb = fake.tmdb(), configure = { also { file = it.database.toString() } }) {
            val owner = client.owner()
            val id = owner.add("series", 1396).id()

            assertEquals(
                Json.parseToJsonElement(
                    """{"id":$id,"kind":"series","tmdbId":1396,"name":"Breaking Bad","ownName":null,"gone":false,
                        "refreshedAt":"2026-01-01T12:00:00Z","year":2001,"status":"want-to-watch","tmdbStatus":"Returning Series","goesOn":true,"runtime":null,
                        "hasPoster":false,"seasons":[{"number":1,"startsOn":"2001-01-01","completeOn":null,"episodes":4},
                        {"number":2,"startsOn":"2002-01-01","completeOn":null,"episodes":0}],"newSeasons":[]}""",
                ),
                owner.get("/api/titles/$id").json(),
            )
            assertEquals(listOf("1 2001-01-01", "2 2002-01-01"), rows(file, "SELECT number, air_date FROM season ORDER BY number"))
            assertEquals(
                listOf("1 1 2008-01-20 58", "1 2 2008-01-27 48", "1 3 - -", "1 4 - -"),
                rows(file, "SELECT season, number, air_date, runtime FROM episode ORDER BY season, number"),
            )
        }
    }

    @Test
    fun `a series with more seasons than TMDB appends to one answer is stored completely`() {
        val fake = FakeTmdb("/3/tv/1" to series("Long", (0..45).toList()))
        lateinit var file: String
        filmreelTest(tmdb = fake.tmdb(), configure = { also { file = it.database.toString() } }) {
            client.owner().add("series", 1)

            assertEquals((1..45).map { "$it ${40 + it}" }, rows(file, "SELECT season, runtime FROM episode ORDER BY season"))
            assertEquals(4, fake.requests.size)
        }
    }

    @Test
    fun `whether a series goes on follows from its status at TMDB`() {
        val statuses = mapOf(
            "\"Returning Series\"" to "true", "\"In Production\"" to "true", "\"Planned\"" to "true",
            "\"Ended\"" to "false", "\"Canceled\"" to "false", "null" to "null",
        )
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            statuses.entries.forEachIndexed { index, (status, goesOn) ->
                fake.answers["/3/tv/$index"] = answer("""{"name":"Series","status":$status,"seasons":[]}""")
                val id = owner.add("series", index).id()
                assertEquals(goesOn, owner.get("/api/titles/$id").json().getValue("goesOn").toString(), status)
            }
        }
    }

    @Test
    fun `if the episodes cannot be had, nothing is stored`() {
        val whole = series("Broken", listOf(1))
        val fake = FakeTmdb(
            "/3/tv/1" to { request ->
                if ("append_to_response" in request.url.parameters) answer("{}", HttpStatusCode.TooManyRequests)(request) else whole(request)
            },
        )
        filmreelTest(tmdb = fake.tmdb()) {
            assertEquals(HttpStatusCode.ServiceUnavailable, client.owner().add("series", 1).status)
            assertEquals("""{"titles":[]}""", client.get("/api/reel").bodyAsText())
        }
    }

    @Test
    fun `a Title cannot be added twice, and the answer names the one on the reel`() {
        val fake = dune()
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            val id = owner.add("film", 438631).id()
            val asked = fake.requests.size

            val again = owner.add("film", 438631)
            assertEquals(HttpStatusCode.Conflict, again.status)
            assertEquals("""{"titleId":$id}""", again.bodyAsText())
            assertEquals(asked, fake.requests.size)
        }
    }

    @Test
    fun `a Title added several times at once lands on the reel once`() {
        filmreelTest(tmdb = dune().tmdb()) {
            val owner = client.owner()
            val statuses = coroutineScope {
                List(8) { async(Dispatchers.IO) { owner.add("film", 438631).status } }.awaitAll()
            }

            assertEquals(1, statuses.count { it == HttpStatusCode.Created })
            assertEquals(7, statuses.count { it == HttpStatusCode.Conflict })
            assertEquals(1, client.get("/api/reel").json().getValue("titles").jsonArray.size)
        }
    }

    @Test
    fun `the ids do not tell in which order Titles were added`() {
        val fake = FakeTmdb(*(1..12).map { "/3/movie/$it" to answer("""{"title":"Film $it"}""") }.toTypedArray())
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            val ids = (1..12).map { owner.add("film", it).id() }
            assertNotEquals(ids.sorted(), ids)
        }
    }

    @Test
    fun `seasons too large for one answer are asked for in smaller parts`() {
        val large = "x".repeat(1024 * 1024)
        val fake = FakeTmdb("/3/tv/1" to series("Daily", (1..20).toList()) {
            """{"crew":"$large","episodes":[{"episode_number":1,"air_date":"2001-01-01","runtime":20}]}"""
        })
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            val id = owner.add("series", 1).id()
            val seasons = owner.get("/api/titles/$id").json().getValue("seasons").jsonArray
            assertEquals(List(20) { "1" }, seasons.map { it.jsonObject.getValue("episodes").toString() })
        }
    }

    @Test
    fun `a series and a film with the same number are two Titles`() {
        val fake = FakeTmdb("/3/tv/1" to answer("""{"name":"Series","seasons":[]}"""), "/3/movie/1" to answer("""{"title":"Film"}"""))
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            assertEquals(HttpStatusCode.Created, owner.add("series", 1).status)
            assertEquals(HttpStatusCode.Created, owner.add("film", 1).status)
        }
    }

    @Test
    fun `a Title that TMDB does not have, or of an unknown kind, is not added`() {
        val fake = FakeTmdb("/3/movie/1" to answer("{}", HttpStatusCode.NotFound))
        filmreelTest(tmdb = fake.tmdb()) {
            assertEquals(HttpStatusCode.NotFound, client.owner().add("film", 1).status)
            assertEquals(HttpStatusCode.BadRequest, client.owner().add("person", 1).status)
            assertEquals("""{"titles":[]}""", client.get("/api/reel").bodyAsText())
        }
    }

    @Test
    fun `the poster is kept and shown to everyone`() {
        val fake = dune()
        filmreelTest(tmdb = fake.tmdb()) {
            val id = client.owner().add("film", 438631).id()

            val poster = client.get("/api/titles/$id/poster")
            assertContentEquals(JPEG, poster.readRawBytes())
            assertEquals("image/jpeg", poster.headers[HttpHeaders.ContentType])
            assertEquals("nosniff", poster.headers["X-Content-Type-Options"])
            assertEquals("public, no-cache", poster.headers[HttpHeaders.CacheControl])
            val unchanged = client.get("/api/titles/$id/poster") { header(HttpHeaders.IfNoneMatch, poster.headers[HttpHeaders.ETag]!!) }
            assertEquals(HttpStatusCode.NotModified, unchanged.status)
            assertEquals(HttpStatusCode.NotFound, client.get("/api/titles/99/poster").status)

            // It was fetched once, and without the token.
            val request = fake.requests.single { it.url.host == "image.tmdb.org" }
            assertNull(request.headers[HttpHeaders.Authorization])
        }
    }

    @Test
    fun `without a usable poster the Title is added all the same, and the answer says so`() {
        val posters = mapOf<String, Answer>(
            "missing" to answer("", HttpStatusCode.NotFound),
            "not an image" to image("<html><script>alert(1)</script></html>".toByteArray()),
            "too large" to image(JPEG + ByteArray(2 * 1024 * 1024)),
            "too slow" to { awaitCancellation() },
        )
        for ((name, poster) in posters) filmreelTest(tmdb = dune(poster).tmdb(timeout = 100.milliseconds)) {
            val added = client.owner().add("film", 438631)
            assertEquals(HttpStatusCode.Created, added.status, name)
            assertEquals("true", added.json().getValue("posterFailed").toString(), name)
            assertEquals("""{"titles":[{"id":${added.id()},"name":"Dune","hasPoster":false}]}""", client.get("/api/reel").bodyAsText(), name)
        }
    }

    @Test
    fun `a strange address of a poster is not followed`() {
        val fake = FakeTmdb("/3/movie/1" to answer("""{"title":"Odd","poster_path":"/../../3/account?x=.jpg"}"""))
        filmreelTest(tmdb = fake.tmdb()) {
            assertEquals("true", client.owner().add("film", 1).json().getValue("posterFailed").toString())
            assertTrue(fake.requests.all { it.url.host == "api.themoviedb.org" })
        }
    }

    @Test
    fun `a removed Title leaves nothing behind and can be added again`() {
        val fake = dune()
        fake.answers["/3/tv/1"] = series("Series", listOf(1, 2), more = ""","poster_path":"/dune.jpg"""")
        lateinit var file: String
        filmreelTest(tmdb = fake.tmdb(), configure = { also { file = it.database.toString() } }) {
            val owner = client.owner()
            owner.add("film", 438631)
            val id = owner.add("series", 1).id()

            assertEquals(HttpStatusCode.Unauthorized, Owner(client, "made-up").delete("/api/titles/$id").status)
            assertEquals(HttpStatusCode.NoContent, owner.delete("/api/titles/$id").status)
            assertEquals(HttpStatusCode.NotFound, owner.delete("/api/titles/$id").status)
            assertEquals(HttpStatusCode.NotFound, owner.get("/api/titles/$id").status)
            assertEquals(HttpStatusCode.NotFound, client.get("/api/titles/$id/poster").status)
            assertEquals(listOf("1 0 0 1"), rows(file, "SELECT (SELECT count(*) FROM title), (SELECT count(*) FROM season), (SELECT count(*) FROM episode), (SELECT count(*) FROM poster)"))
            assertEquals(HttpStatusCode.Created, owner.add("series", 1).status)
        }
    }

    @Test
    fun `a Visitor sees only id, name and whether there is a poster of every Title`() {
        val fake = dune()
        fake.answers["/3/tv/1"] = series("Andor", listOf(1))
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            val film = owner.add("film", 438631).id()
            val series = owner.add("series", 1).id()

            for (visitor in listOf(client.get("/api/reel"), Owner(client, "made-up").get("/api/reel"))) assertEquals(
                """{"titles":[{"id":$series,"name":"Andor","hasPoster":false},{"id":$film,"name":"Dune","hasPoster":true}]}""",
                visitor.bodyAsText(),
            )
        }
    }

    @Test
    fun `a Visitor learns nothing from the address of a Title, not even whether it exists`() {
        filmreelTest(tmdb = dune().tmdb()) {
            val id = client.owner().add("film", 438631).id()

            for (title in listOf("$id", "99", "dune")) {
                val address = "/api/titles/$title"
                for (response in listOf(client.get(address), Owner(client, "made-up").get(address))) {
                    assertEquals(HttpStatusCode.Unauthorized, response.status, address)
                    assertEquals("", response.bodyAsText(), address)
                }
            }
        }
    }

    @Test
    fun `a Visitor cannot add a Title and TMDB is not asked for them`() {
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb()) {
            assertEquals(HttpStatusCode.Unauthorized, Owner(client, "made-up").add("film", 1).status)
            assertEquals(emptyList(), fake.requests)
        }
    }
}
