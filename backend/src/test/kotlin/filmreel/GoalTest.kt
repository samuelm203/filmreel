package filmreel

import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals

private suspend fun Owner.set(year: Int, kind: String, viewings: String) = put("/api/goals/$year/$kind", """{"viewings":$viewings}""")
private suspend fun Owner.remove(year: Int, kind: String) = delete("/api/goals/$year/$kind").status
private suspend fun Owner.goals() = get("/api/goals").bodyAsText()

private fun goal(year: Int, kind: String, viewings: Int, finished: Int = 0, ahead: Int? = null) =
    """{"year":$year,"kind":"$kind","viewings":$viewings,"finished":$finished,"ahead":$ahead}"""

private fun expected(vararg goals: String, thisYear: Int = 2026) = """{"thisYear":$thisYear,"goals":[${goals.joinToString(",")}]}"""

class GoalTest {
    private val fake = FakeTmdb(
        "/3/movie/1" to answer("""{"title":"Film"}"""),
        "/3/tv/1" to seriesAnswer("1:2020-01-01:2020-01-01 2:2021-01-01:2021-01-01"),
    )

    @Test
    fun `each year has a goal for series and one for films, each set, changed and removed on its own`() = filmreelTest {
        val owner = client.owner()
        assertEquals(expected(), owner.goals())

        assertEquals(HttpStatusCode.NoContent, owner.set(2025, "film", "20").status)
        owner.set(2026, "film", "30")
        owner.set(2026, "series", "9")
        owner.set(2026, "film", "24")
        assertEquals(
            expected(goal(2026, "series", 9, ahead = 0), goal(2026, "film", 24, ahead = 0), goal(2025, "film", 20)),
            owner.goals(),
        )

        assertEquals(HttpStatusCode.NoContent, owner.remove(2026, "film"))
        assertEquals(HttpStatusCode.NotFound, owner.remove(2026, "film"))
        assertEquals(expected(goal(2026, "series", 9, ahead = 0), goal(2025, "film", 20)), owner.goals())
    }

    @Test
    fun `progress counts Viewings by kind in the year they were first finished`() = filmreelTest(tmdb = fake.tmdb()) {
        val owner = client.owner()
        val film = owner.add("film", 1).id()
        for (on in listOf("2025", "2025-05-01", "2024")) owner.record(film, """{"finishedOn":"$on"}""")
        val series = owner.add("series", 1).id()
        val viewing = owner.record(series, """{"finishedOn":"2024-12-01","lastSeason":1}""").id()
        owner.post("/api/titles/$series/stretches", """{"startedOn":"2025-01-01"}""")
        owner.finish(viewing, "2025-02-01", ""","lastSeason":2""")
        for (year in 2024..2025) for (kind in listOf("series", "film")) owner.set(year, kind, "5")

        assertEquals(
            expected(goal(2025, "series", 5, 0), goal(2025, "film", 5, 2), goal(2024, "series", 5, 1), goal(2024, "film", 5, 1)),
            owner.goals(),
        )
    }

    @Test
    fun `the current year tells whether the Owner is ahead or behind`() {
        // 182 of 365 days are gone, so 14.96 of 30 Viewings are due.
        for ((finished, ahead) in listOf(12 to -2, 14 to 0, 16 to 2)) {
            filmreelTest(TestClock(Instant.parse("2026-07-02T12:00:00Z")), fake.tmdb()) {
                val owner = client.owner()
                val film = owner.add("film", 1).id()
                repeat(finished) { owner.record(film, """{"finishedOn":"2026-03-01"}""") }
                owner.set(2026, "film", "30")
                assertEquals(expected(goal(2026, "film", 30, finished, ahead)), owner.goals())
            }
        }
    }

    @Test
    fun `the current year is that of the app's clock`() = filmreelTest(TestClock(Instant.parse("2026-12-31T23:59:00Z"))) {
        val owner = client.owner()
        owner.set(2027, "film", "10")
        owner.set(2026, "film", "10")
        assertEquals(expected(goal(2027, "film", 10), goal(2026, "film", 10, ahead = -9)), owner.goals())
    }

    @Test
    fun `a goal is a whole number of Viewings for a kind and a year up to the next one`() = filmreelTest {
        val owner = client.owner()
        for (viewings in listOf("0", "-1", "1.5", "1001", "\"12\"", "null")) {
            val response = owner.set(2026, "series", viewings)
            assertEquals(HttpStatusCode.BadRequest, response.status, viewings)
            assertEquals(setOf("viewings"), response.errorFields())
        }
        assertEquals(HttpStatusCode.NoContent, owner.set(2027, "series", "1000").status)
        assertEquals(HttpStatusCode.NotFound, owner.set(2028, "series", "12").status)
        assertEquals(HttpStatusCode.NotFound, owner.set(2026, "books", "12").status)
    }

    @Test
    fun `a Visitor neither sees nor changes goals`() = filmreelTest {
        client.owner().set(2025, "film", "30")

        val seen = client.get("/api/goals")
        assertEquals(HttpStatusCode.Unauthorized, seen.status)
        assertEquals("", seen.bodyAsText())
        val changed = client.put("/api/goals/2025/film") { contentType(ContentType.Application.Json); setBody("""{"viewings":1}""") }
        assertEquals(HttpStatusCode.Unauthorized, changed.status)
        assertEquals(HttpStatusCode.Unauthorized, client.delete("/api/goals/2025/film").status)
        assertEquals(expected(goal(2025, "film", 30)), client.owner().goals())
    }
}
