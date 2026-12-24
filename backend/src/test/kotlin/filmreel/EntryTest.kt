package filmreel

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

/** The series has three seasons, the last of which starts airing in 2027. */
private fun fake() = FakeTmdb(
    "/3/movie/1" to answer("""{"title":"Alien","poster_path":"/alien.jpg"}"""),
    "/3/movie/2" to answer("""{"title":"Heat"}"""),
    "/3/tv/1" to series("Dark", listOf(0, 1, 2, 27)),
    "/t/p/w500/alien.jpg" to image(JPEG),
)

private suspend fun Owner.enter(entry: String, key: String? = null) = post("/api/entries", "{$entry}", key)
private suspend fun HttpResponse.titleId() = json().getValue("titleId").jsonPrimitive.content.toLong()

private suspend fun HttpClient.reelNames() =
    get("/api/reel").json().getValue("titles").jsonArray.map { it.jsonObject.getValue("name").jsonPrimitive.content }

/** Finish, last season and Rating of each Viewing. */
private suspend fun Owner.recorded(title: Long): List<String> =
    get("/api/titles/$title/viewings").json().getValue("viewings").jsonArray.map { it.jsonObject }.map { viewing ->
        val stretch = viewing.getValue("stretches").jsonArray.single().jsonObject
        listOf(stretch["finishedOn"], stretch["lastSeason"], viewing["rating"]).joinToString(" ") { it?.jsonPrimitive?.content ?: "-" }
    }

private const val ALIEN = """"kind":"film","tmdbId":1"""
private const val HEAT = """"kind":"film","tmdbId":2"""
private const val DARK = """"kind":"series","tmdbId":1"""

class EntryTest {
    @Test
    fun `an entry adds a Title with its finished Viewing and Rating`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()

        val exact = owner.enter("""$ALIEN,"finishedOn":"2019-08-01","rating":4""")
        val year = owner.enter("""$HEAT,"finishedOn":"2018"""")
        val series = owner.enter("""$DARK,"finishedOn":"2020-07-01","lastSeason":2,"rating":5""")

        assertEquals(List(3) { HttpStatusCode.Created }, listOf(exact.status, year.status, series.status))
        assertEquals("""{"titleId":${exact.titleId()},"posterFailed":false}""", exact.bodyAsText())
        assertEquals(listOf("2019-08-01 null 4"), owner.recorded(exact.titleId()))
        assertEquals(listOf("2018 null -"), owner.recorded(year.titleId()))
        assertEquals(listOf("2020-07-01 2 5"), owner.recorded(series.titleId()))
        assertEquals("finished", owner.status(series.titleId()))
        assertEquals(HttpStatusCode.OK, client.get("/api/titles/${exact.titleId()}/poster").status)
    }

    @Test
    fun `an entry without date and year becomes Want to Watch`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        for (entry in listOf(ALIEN, """$DARK,"finishedOn":" """")) {
            val id = owner.enter(entry).titleId()
            assertEquals("want-to-watch", owner.status(id))
            assertEquals(emptyList(), owner.recorded(id))
        }
    }

    @Test
    fun `a missing poster does not stop the entry`() {
        val fake = fake()
        fake.answers["/t/p/w500/alien.jpg"] = answer("", HttpStatusCode.ServiceUnavailable)
        filmreelTest(tmdb = fake.tmdb()) {
            val entered = client.owner().enter(ALIEN)
            assertEquals("""{"titleId":${entered.titleId()},"posterFailed":true}""", entered.bodyAsText())
        }
    }

    @Test
    fun `a Title on the reel is pointed out, and gets another Viewing once the Owner knows`() {
        val fake = fake()
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            val id = owner.enter("""$ALIEN,"finishedOn":"2019"""").titleId()
            fake.requests.clear()

            for (entry in listOf(ALIEN, """$ALIEN,"isRepeat":true""", """$ALIEN,"finishedOn":"2020"""")) {
                val refused = owner.enter(entry)
                assertEquals(HttpStatusCode.Conflict, refused.status, entry)
                assertEquals("""{"titleId":$id}""", refused.bodyAsText())
            }
            assertEquals(listOf("2019 null -"), owner.recorded(id))

            assertEquals(HttpStatusCode.Created, owner.enter("""$ALIEN,"finishedOn":"2020","rating":3,"isRepeat":true""").status)
            assertEquals(listOf("2020 null 3", "2019 null -"), owner.recorded(id))
            assertEquals(listOf("Alien"), client.reelNames())
            assertEquals(0, fake.requests.size)
        }
    }

    @Test
    fun `a Title that was removed in the meantime is added anew`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        val id = owner.enter("""$ALIEN,"finishedOn":"2019","isRepeat":true""").titleId()
        assertEquals(listOf("2019 null -"), owner.recorded(id))
    }

    @Test
    fun `what is wrong with an entry is named, and nothing of it is saved`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        for ((entry, field) in listOf(
            """$ALIEN,"finishedOn":"2028"""" to "finishedOn",
            """$ALIEN,"finishedOn":"soon"""" to "finishedOn",
            """$ALIEN,"finishedOn":"2019","rating":6""" to "rating",
            """$ALIEN,"finishedOn":"2019","rating":2.5""" to "rating",
            """$ALIEN,"rating":5""" to "rating",
            """$ALIEN,"finishedOn":"2019","lastSeason":1""" to "lastSeason",
            """$DARK,"lastSeason":1""" to "lastSeason",
            """$DARK,"finishedOn":"2019"""" to "lastSeason",
            """$DARK,"finishedOn":"2019","lastSeason":3""" to "lastSeason",
            """$DARK,"finishedOn":"2019","lastSeason":27""" to "lastSeason",
        )) {
            val response = owner.enter(entry, key = "key")
            assertEquals(HttpStatusCode.BadRequest, response.status, entry)
            assertEquals(setOf(field), response.errorFields(), entry)
        }
        assertEquals(emptyList(), client.reelNames())
        // Once corrected, it is not taken for one that was saved.
        assertEquals(HttpStatusCode.Created, owner.enter("""$DARK,"finishedOn":"2019","lastSeason":1""", key = "key").status)
    }

    @Test
    fun `an entry is refused with the reason if TMDB fails, and can be sent again`() {
        val fake = fake()
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            fake.answers["/3/movie/1"] = answer("{}", HttpStatusCode.TooManyRequests)
            val refused = owner.enter(ALIEN, key = "key")
            assertEquals(HttpStatusCode.ServiceUnavailable, refused.status)
            assertEquals("""{"problem":"busy"}""", refused.bodyAsText())
            assertEquals(emptyList(), client.reelNames())

            fake.answers["/3/movie/1"] = answer("""{"title":"Alien"}""")
            assertEquals(HttpStatusCode.Created, owner.enter(ALIEN, key = "key").status)
        }
    }

    @Test
    fun `what is sent again with its key is saved once`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        val entry = """$ALIEN,"finishedOn":"2019""""
        val id = owner.enter(entry, key = "first").titleId()

        // The page did not learn that the Title is on the reel now.
        val again = owner.enter(entry, key = "first")
        assertEquals(HttpStatusCode.OK, again.status)
        assertEquals("""{"titleId":$id,"posterFailed":false}""", again.bodyAsText())
        assertEquals(1, owner.recorded(id).size)

        // The same Viewing on purpose, with another key.
        val repeat = """$entry,"isRepeat":true"""
        assertEquals(HttpStatusCode.Created, owner.enter(repeat, key = "second").status)
        assertEquals(HttpStatusCode.OK, owner.enter(repeat, key = "second").status)
        assertEquals(2, owner.recorded(id).size)

        // It does not come back after it was removed.
        owner.delete("/api/titles/$id")
        assertEquals("""{"titleId":null,"posterFailed":false}""", owner.enter(entry, key = "first").bodyAsText())
        assertEquals(emptyList(), client.reelNames())
    }

    @Test
    fun `what is sent several times at once is saved once`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        val answers = coroutineScope { List(8) { async { owner.enter("""$ALIEN,"finishedOn":"2019"""", key = "same") } }.awaitAll() }
        assertEquals(1, answers.count { it.status == HttpStatusCode.Created })
        assertEquals(7, answers.count { it.status == HttpStatusCode.OK })
        assertEquals(1, owner.recorded(answers.first().titleId()).size)
    }

    @Test
    fun `the Owner learns the seasons of a series before adding it`() {
        val fake = fake()
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            suspend fun seasons(number: Any) = owner.get("/api/search/series/$number/seasons")
            fun season(number: Int) = "${2000 + number}-01-01".let {
                """{"number":$number,"startsOn":"$it","completeOn":"$it","episodes":1}"""
            }
            val expected = """{"seasons":[${season(1)},${season(2)},${season(27)}]}"""

            assertEquals(expected, seasons(1).bodyAsText())
            assertEquals(emptyList(), client.reelNames())

            // Of a series on the reel, they are known.
            owner.enter(DARK)
            fake.answers["/3/tv/1"] = answer("{}", HttpStatusCode.ServiceUnavailable)
            fake.answers["/3/tv/2"] = answer("{}", HttpStatusCode.ServiceUnavailable)
            assertEquals(expected, seasons(1).bodyAsText())
            assertEquals("""{"problem":"unavailable"}""", seasons(2).bodyAsText())
            assertEquals(HttpStatusCode.NotFound, seasons("x").status)
        }
    }

    @Test
    fun `Visitors can neither add entries nor ask for seasons, even with a key`() {
        val fake = fake()
        filmreelTest(tmdb = fake.tmdb()) {
            client.owner().enter(DARK, key = "key")
            fake.requests.clear()

            val visitor = Owner(client, "made-up")
            for (response in listOf(visitor.enter(ALIEN), visitor.enter(DARK, key = "key"), client.get("/api/search/series/1/seasons"))) {
                assertEquals(HttpStatusCode.Unauthorized, response.status)
                assertEquals("", response.bodyAsText())
            }
            assertEquals(listOf("Dark"), client.reelNames())
            assertEquals(0, fake.requests.size)
        }
    }
}
