package filmreel

import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals

private fun JsonElement.text(name: String) = jsonObject.getValue(name).jsonPrimitive.content
private fun JsonElement.list(name: String) = jsonObject.getValue(name).jsonArray
private fun JsonObject.isMissing(name: String) = getValue(name) == JsonNull

class YearInReviewTest {
    private val fake = FakeTmdb()

    private fun test(date: String = "2026-01-01", block: suspend (Owner) -> Unit) =
        filmreelTest(TestClock(Instant.parse("${date}T12:00:00Z")), fake.tmdb()) { block(client.owner()) }

    /** A series whose seasons each have one episode of an hour. */
    private suspend fun Owner.series(number: Int, name: String, seasons: Int): Long {
        val all = 1..seasons
        val details = all.joinToString("") {
            ""","season/$it":{"episodes":[{"episode_number":1,"air_date":"2020-01-01","runtime":60}]}"""
        }
        val listed = all.joinToString(",") { """{"season_number":$it,"air_date":"2020-01-01"}""" }
        fake.answers["/3/tv/$number"] = answer("""{"name":"$name","status":"Ended","seasons":[$listed]$details}""")
        return add("series", number).id()
    }

    private suspend fun Owner.film(number: Int, name: String, runtime: Int = 100): Long {
        fake.answers["/3/movie/$number"] = answer("""{"title":"$name","runtime":$runtime}""")
        return add("film", number).id()
    }

    private suspend fun Owner.watched(title: Long, on: String, rating: Int? = null, lastSeason: Int? = null) =
        record(title, """{"finishedOn":"$on","rating":$rating,"lastSeason":$lastSeason}""").id()

    private suspend fun Owner.year(year: Int) = get("/api/years/$year").json()

    @Test
    fun `every past year in which something was finished has a review, and the current one from December on`() {
        for ((date, expected) in listOf(
            "2026-11-30" to """{"years":[2024],"current":null}""",
            "2026-12-01" to """{"years":[2026,2024],"current":2026}""",
            "2027-01-31" to """{"years":[2026,2024],"current":2026}""",
            "2027-02-01" to """{"years":[2026,2024],"current":null}""",
        )) test(date) { owner ->
            val film = owner.film(1, "Film")
            owner.watched(film, "2026-03-01")
            owner.watched(film, "2024")

            assertEquals(expected, owner.get("/api/years").bodyAsText(), date)
            assertEquals(HttpStatusCode.NotFound, owner.get("/api/years/2025").status)
            assertEquals(HttpStatusCode.NotFound, owner.get("/api/years/abc").status)
        }
    }

    @Test
    fun `the numbers are those of the statistics, next to the year before and the Yearly Goals`() = test { owner ->
        val film = owner.film(1, "Film")
        owner.watched(film, "2024-03-01")
        owner.watched(film, "2025-03-01")
        owner.watched(film, "2025")
        owner.watched(owner.series(1, "Series", 2), "2025-04-01", lastSeason = 2)
        owner.put("/api/goals/2025/film", """{"viewings":5}""")

        val review = owner.year(2025)
        assertEquals(listOf("1", "2", "320", "false", "false"), listOf("series", "films", "minutes", "incomplete", "soFar").map { review.text(it) })
        assertEquals("""{"series":0,"films":1}""", review.getValue("before").toString())
        assertEquals("""[{"kind":"film","viewings":5}]""", review.getValue("goals").toString())
        assertEquals(true, owner.year(2024).isMissing("before"))
    }

    @Test
    fun `a year that is not over yet is not compared`() = test("2026-12-24") { owner ->
        val film = owner.film(1, "Film")
        owner.watched(film, "2025-03-01")
        owner.watched(film, "2026-03-01")

        val review = owner.year(2026)
        assertEquals("true", review.text("soFar"))
        assertEquals(true, review.isMissing("before"))
    }

    @Test
    fun `favourites are up to three Titles with four stars or more, of equal ones those finished last`() = test { owner ->
        owner.watched(owner.film(1, "Early"), "2025-01-01", 4)
        owner.watched(owner.film(2, "Late"), "2025-06-01", 4)
        owner.watched(owner.film(3, "Undated"), "2025", 4)
        owner.watched(owner.film(4, "Poor"), "2025-07-01", 3)
        val best = owner.film(5, "Best")
        owner.watched(best, "2025-02-01", 5)
        owner.watched(best, "2025-03-01", 5)

        assertEquals(listOf("Best", "Late", "Early"), owner.year(2025).list("favourites").map { it.text("name") })
    }

    @Test
    fun `New Seasons stand in the month they were finished and count towards the hours`() = test { owner ->
        val series = owner.series(1, "Series", 3)
        val viewing = owner.watched(series, "2024-12-30", lastSeason = 1)
        owner.post("/api/titles/$series/stretches", """{"startedOn":"2025-01-02"}""")
        // Still being watched.
        assertEquals(HttpStatusCode.NotFound, owner.get("/api/years/2025").status)
        owner.finish(viewing, "2025-02-01", ""","lastSeason":3""")
        owner.watched(owner.film(1, "Film"), "2025")

        val review = owner.year(2025)
        assertEquals(listOf("0", "1", "220"), listOf("series", "films", "minutes").map { review.text(it) })
        val months = review.list("months").map { month ->
            month.text("month") to month.list("titles").map { listOf("name", "firstSeason", "lastSeason").map { name -> it.text(name) } }
        }
        assertEquals(listOf("2" to listOf(listOf("Series", "2", "3")), "null" to listOf(listOf("Film", "null", "null"))), months)
        assertEquals(1, owner.year(2024).list("months").size)
    }

    @Test
    fun `what stood out needs something to stand out from`() = test { owner ->
        val long = owner.film(1, "Long", 200)
        val big = owner.series(1, "Big", 5)
        owner.watched(long, "2024-03-01")
        owner.watched(big, "2024-04-01", lastSeason = 5)
        val alone = owner.year(2024)
        assertEquals(true, listOf("longestFilm", "longestSeries", "busiestMonth").all { alone.isMissing(it) }, "$alone")

        owner.watched(long, "2025-03-01")
        owner.watched(owner.film(2, "Short", 80), "2025-03-02")
        owner.watched(big, "2025-04-01", lastSeason = 5)
        owner.watched(owner.series(2, "Small", 1), "2025", lastSeason = 1)

        val review = owner.year(2025)
        assertEquals("""{"name":"Long","minutes":200}""", review.getValue("longestFilm").toString())
        assertEquals("""{"name":"Big","minutes":300}""", review.getValue("longestSeries").toString())
        assertEquals("""{"month":3,"titles":2}""", review.getValue("busiestMonth").toString())
    }

    @Test
    fun `reviews never reach a Visitor`() = filmreelTest(TestClock(), fake.tmdb()) {
        val owner = client.owner()
        owner.watched(owner.film(1, "Film"), "2025")

        for (path in listOf("/api/years", "/api/years/2025", "/api/years/2024")) {
            val response = client.get(path)
            assertEquals(HttpStatusCode.Unauthorized, response.status)
            assertEquals("", response.bodyAsText())
        }
    }
}
