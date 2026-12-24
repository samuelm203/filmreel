package filmreel

import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

private fun films() = FakeTmdb(
    "/3/movie/1" to answer("""{"title":"Alien"}"""),
    "/3/movie/2" to answer("""{"title":"Heat"}"""),
    "/3/movie/3" to answer("""{"title":"Up"}"""),
).tmdb()

private suspend fun Owner.rate(viewing: Long, stars: Any) = put("/api/viewings/$viewing/rating", """{"rating":$stars}""")
private suspend fun Owner.unrate(viewing: Long) = delete("/api/viewings/$viewing/rating")
private suspend fun Owner.watched(title: Long, on: String, rating: Any? = null) =
    record(title, """{"finishedOn":"$on","rating":$rating}""").id()

private fun JsonObject.rating() = this["rating"]?.jsonPrimitive?.content?.toInt()

private suspend fun Owner.titleRating(title: Long) = get("/api/titles/$title").json().rating()

/** The Ratings of a Title's Viewings by Viewing. */
private suspend fun Owner.ratings(title: Long): Map<Long, Int?> =
    get("/api/titles/$title/viewings").json().getValue("viewings").jsonArray.map { it.jsonObject }
        .associate { it.getValue("id").jsonPrimitive.content.toLong() to it.rating() }

private suspend fun Owner.reelRatings(): Map<String, Int?> =
    get("/api/reel").json().getValue("titles").jsonArray.map { it.jsonObject }
        .associate { it.getValue("name").jsonPrimitive.content to it.rating() }

class RatingTest {
    @Test
    fun `the Owner rates a finished Viewing, changes the Rating and removes it`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val (alien, heat) = listOf(1, 2).map { owner.add("film", it).id() }
        val viewing = owner.watched(alien, "2024-02-01")
        val other = owner.watched(heat, "2024-02-01")
        assertEquals(mapOf(viewing to null), owner.ratings(alien))

        val rated = owner.rate(viewing, 1)
        assertEquals(HttpStatusCode.OK, rated.status)
        assertEquals(
            """{"id":$viewing,"status":"finished","stretches":[{"startedOn":null,"finishedOn":"2024-02-01","firstSeason":null,"lastSeason":null}],"rating":1}""",
            rated.bodyAsText(),
        )
        owner.rate(viewing, 5)
        assertEquals(mapOf(viewing to 5), owner.ratings(alien))
        assertEquals(mapOf(other to null), owner.ratings(heat))

        assertEquals(HttpStatusCode.OK, owner.unrate(viewing).status)
        assertEquals(mapOf(viewing to null), owner.ratings(alien))
    }

    @Test
    fun `the Rating can be given while finishing or recording`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        val first = owner.start(film).id()
        assertEquals(4, owner.finish(first, more = ""","rating":4""").json().rating())
        val second = owner.watched(film, "2019", 2)
        assertEquals(mapOf(first to 4, second to 2), owner.ratings(film))
    }

    @Test
    fun `each Viewing keeps its Rating, and the Title shows the one of the most recently finished`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val (alien, heat) = (1..3).map { owner.add("film", it).id() }
        val newer = owner.watched(alien, "2024-02-01", 4)
        // Recorded later, but finished earlier.
        val older = owner.watched(alien, "2020-02-01", 2)
        owner.watched(heat, "2023-02-01", 3)

        assertEquals(mapOf(newer to 4, older to 2), owner.ratings(alien))
        assertEquals(mapOf("Alien" to 4, "Heat" to 3, "Up" to null), owner.reelRatings())
        assertEquals(4, owner.titleRating(alien))

        // One in progress does not hide the Rating.
        owner.start(alien)
        assertEquals(4, owner.reelRatings()["Alien"])
        assertEquals(4, owner.titleRating(alien))

        // Correcting dates keeps the Rating and can change which Viewing is the most recent.
        owner.correct(older, """{"finishedOn":"2025-02-01"}""")
        assertEquals(2, owner.titleRating(alien))
    }

    @Test
    fun `in the same year, one with only a year counts as older than one with a date`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        val dated = owner.watched(film, "2019-01-01", 5)
        owner.watched(film, "2019", 1)
        owner.watched(film, "2018-12-31", 2)
        assertEquals(5, owner.titleRating(film))

        owner.delete("/api/viewings/$dated")
        assertEquals(1, owner.titleRating(film))
        // Of two with the same finish, the one added later counts.
        owner.watched(film, "2019", 3)
        assertEquals(3, owner.titleRating(film))
    }

    @Test
    fun `an unrated most recent Viewing leaves the Title without a Rating`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        owner.watched(film, "2020-02-01", 5)
        owner.watched(film, "2024-02-01")

        assertEquals(mapOf("Alien" to null), owner.reelRatings())
        assertEquals(null, owner.titleRating(film))
    }

    @Test
    fun `a Viewing in progress cannot be rated`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        val viewing = owner.start(film).id()

        assertEquals(HttpStatusCode.Conflict, owner.rate(viewing, 3).status)
        assertEquals(HttpStatusCode.Conflict, owner.unrate(viewing).status)
        owner.finish(viewing)
        assertEquals(mapOf(viewing to null), owner.ratings(film))
    }

    @Test
    fun `only 1 to 5 whole stars make a Rating`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        val viewing = owner.watched(film, "2024-02-01", 3)
        val open = owner.start(film).id()
        suspend fun assertRefused(response: HttpResponse, stars: String) {
            assertEquals(HttpStatusCode.BadRequest, response.status, stars)
            assertEquals(setOf("rating"), response.errorFields(), stars)
        }

        for (stars in listOf("0", "6", "-1", "2.5", "\"4\"", "true", "[4]", "99999999999")) {
            assertRefused(owner.rate(viewing, stars), stars)
            assertRefused(owner.finish(open, more = ""","rating":$stars"""), stars)
            assertRefused(owner.record(film, """{"finishedOn":"2024","rating":$stars}"""), stars)
        }
        assertRefused(owner.rate(viewing, "null"), "null")
        assertRefused(owner.put("/api/viewings/$viewing/rating", "{}"), "none")
        assertEquals(mapOf(open to null, viewing to 3), owner.ratings(film))
    }

    @Test
    fun `unknown Viewings are not found, and a Visitor neither sees nor changes Ratings`() = filmreelTest(tmdb = films()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        val viewing = owner.watched(film, "2024-02-01", 3)
        assertEquals(HttpStatusCode.NotFound, owner.rate(99, 3).status)
        assertEquals(HttpStatusCode.NotFound, owner.unrate(99).status)

        val visitor = Owner(client, "made-up")
        assertEquals(HttpStatusCode.Unauthorized, visitor.rate(viewing, 1).status)
        assertEquals(HttpStatusCode.Unauthorized, visitor.unrate(viewing).status)
        assertEquals(mapOf(viewing to 3), owner.ratings(film))
        for (path in listOf("/api/reel", "/api/titles/$film", "/api/titles/$film/viewings")) {
            for (response in listOf(client.get(path), visitor.get(path))) assertFalse("rating" in response.bodyAsText(), path)
        }
        assertEquals("""{"titles":[{"id":$film,"name":"Alien","hasPoster":false}]}""", client.get("/api/reel").bodyAsText())
    }
}
