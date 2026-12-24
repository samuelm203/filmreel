package filmreel

import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals

/** Seasons are written as their number and the runtimes of their episodes, such as 1:50,50. Unknown ones are a dash. */
private fun seriesWith(seasons: String): Answer {
    val each = seasons.split(" ").map { it.split(":") }
    val listed = each.joinToString(",") { (number) -> """{"season_number":$number,"air_date":"2020-01-01"}""" }
    val details = each.joinToString("") { (number, runtimes) ->
        val episodes = runtimes.split(",").filter { it.isNotEmpty() }.withIndex().joinToString(",") { (index, runtime) ->
            """{"episode_number":${index + 1},"air_date":"2020-01-01","runtime":${if (runtime == "-") "null" else runtime}}"""
        }
        ""","season/$number":{"episodes":[$episodes]}"""
    }
    return answer("""{"name":"Series","status":"Ended","seasons":[$listed]$details}""")
}

private fun filmWith(runtime: Int) = answer("""{"title":"Film","runtime":$runtime}""")

private suspend fun Owner.statistics() = get("/api/statistics").bodyAsText()

private fun year(year: Int, series: Int, films: Int, minutes: Int, incomplete: Boolean = false) =
    """{"year":$year,"series":$series,"films":$films,"minutes":$minutes,"incomplete":$incomplete}"""

private fun expected(vararg years: String, leftOut: Int = 0, partlyLeftOut: Int = 0) =
    """{"years":[${years.joinToString(",")}],"leftOut":$leftOut,"partlyLeftOut":$partlyLeftOut}"""

class StatisticsTest {
    private val clock = TestClock()
    private val fake = FakeTmdb()

    private fun test(block: suspend (Owner) -> Unit) = filmreelTest(clock, fake.tmdb()) { block(client.owner()) }

    private suspend fun Owner.series(number: Int, seasons: String): Long {
        fake.answers["/3/tv/$number"] = seriesWith(seasons)
        return add("series", number).id()
    }

    private suspend fun Owner.film(number: Int, runtime: Int): Long {
        fake.answers["/3/movie/$number"] = filmWith(runtime)
        return add("film", number).id()
    }

    private suspend fun Owner.watched(title: Long, on: String, lastSeason: Int? = null) =
        record(title, """{"finishedOn":"$on","lastSeason":$lastSeason}""").id()

    @Test
    fun `a series gone on with in the next year counts once, and its hours are split between both years`() = test { owner ->
        val series = owner.series(1, "0:500 1:50,50 2:60 3:30,30,30")
        val viewing = owner.watched(series, "2024-12-30", lastSeason = 2)
        owner.post("/api/titles/$series/stretches", """{"startedOn":"2025-01-02"}""")

        // While going on, it still counts as before.
        assertEquals(expected(year(2024, 1, 0, 160)), owner.statistics())

        owner.finish(viewing, "2025-02-01", ""","lastSeason":3""")
        assertEquals(expected(year(2025, 0, 0, 90), year(2024, 1, 0, 160)), owner.statistics())
    }

    @Test
    fun `watching again counts again, and a finish of which only the year is known counts in that year`() = test { owner ->
        val film = owner.film(1, 100)
        for (on in listOf("2023", "2025-01-01", "2025-12-31")) owner.watched(film, on)
        owner.watched(owner.series(1, "1:50"), "2023", lastSeason = 1)
        owner.start(film)
        owner.film(2, 90)

        assertEquals(expected(year(2025, 0, 2, 200), year(2023, 1, 1, 150)), owner.statistics())
    }

    @Test
    fun `an episode without a runtime counts with the average of its season, or else of the series`() = test { owner ->
        // Season 1 lacks one of 25, season 2 two of the series' (20 + 30 + 60) / 3.
        owner.watched(owner.series(1, "1:20,30,- 2:-,- 3:60"), "2025-01-01", lastSeason = 2)
        assertEquals(expected(year(2025, 1, 0, 148)), owner.statistics())
    }

    @Test
    fun `Titles without any runtime are left out of the hours and counted once each`() = test { owner ->
        val film = owner.film(1, 0)
        owner.watched(film, "2024")
        owner.watched(film, "2025")
        owner.watched(owner.series(1, "1:-,-"), "2025", lastSeason = 1)
        owner.watched(owner.film(2, 100), "2025")
        // Nothing of it was finished, so nothing is missing.
        owner.film(3, 0)

        assertEquals(
            expected(year(2025, 1, 2, 100, incomplete = true), year(2024, 0, 1, 0, incomplete = true), leftOut = 2),
            owner.statistics(),
        )
    }

    @Test
    fun `what is missing of a series is told apart from what is left out`() = test { owner ->
        // Of season 2 not even the number of episodes is known.
        owner.watched(owner.series(1, "1:50 2: 3:40"), "2025", lastSeason = 3)
        assertEquals(expected(year(2025, 1, 0, 90, incomplete = true), partlyLeftOut = 1), owner.statistics())
    }

    @Test
    fun `a Viewing without a last season counts, but its hours are unknown`() = test { owner ->
        fake.answers["/3/tv/1"] = seriesAnswer("1:2027-01-01:2027-01-01")
        val series = owner.add("series", 1).id()
        owner.watched(series, "2025")
        fake.answers["/3/tv/1"] = seriesWith("1:50")
        owner.post("/api/titles/$series/refresh", "")

        assertEquals(expected(year(2025, 1, 0, 0, incomplete = true), leftOut = 1), owner.statistics())
    }

    @Test
    fun `once the data from TMDB is deleted, Viewings still count and the hours are pointed out as missing`() =
        filmreelTest(clock, fake.tmdb()) {
            val before = client.owner()
            before.watched(before.series(1, "1:50 2:50"), "2025", lastSeason = 2)
            before.watched(before.film(1, 100), "2025")
            assertEquals(expected(year(2025, 1, 1, 200)), before.statistics())

            fake.answers.keys.toList().forEach { fake.answers[it] = answer("{}", HttpStatusCode.InternalServerError) }
            clock.passAtOnce(KEPT_FOR)
            clock.pass(Duration.ofHours(1))
            assertEquals(expected(year(2025, 1, 1, 0, incomplete = true), leftOut = 2), client.owner().statistics())
        }

    @Test
    fun `deleting a Viewing removes its contribution`() = test { owner ->
        val viewing = owner.watched(owner.film(1, 100), "2025")
        owner.delete("/api/viewings/$viewing")
        assertEquals(expected(), owner.statistics())
    }

    @Test
    fun `statistics never reach a Visitor`() = filmreelTest(clock, fake.tmdb()) {
        val owner = client.owner()
        owner.watched(owner.film(1, 100), "2025")

        val response = client.get("/api/statistics")
        assertEquals(HttpStatusCode.Unauthorized, response.status)
        assertEquals("", response.bodyAsText())
    }
}
