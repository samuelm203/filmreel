package filmreel

import io.ktor.client.request.get
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

private const val TWO = "0:2019-01-01 1:2020-01-01:2020-01-01 2:2021-01-01:2021-01-01"
/** The clock says 1 January 2026, so 3 has aired, 4 is airing, and 5 and 6 are only announced. */
private const val SIX = "$TWO 3:2023-01-01:2023-01-01 4:2025-12-30:2025-12-30:2026-01-06 5:2026-01-10:2026-01-10 6:-"

private suspend fun Owner.goOn(title: Long, on: String = "2025-12-31") = post("/api/titles/$title/stretches", """{"startedOn":"$on"}""")
private suspend fun Owner.stopGoingOn(viewing: Long) = delete("/api/viewings/$viewing/going-on")
private suspend fun Owner.newSeasons(title: Long) = get("/api/titles/$title").json().getValue("newSeasons").toString()
private suspend fun Owner.onReel(title: Long): JsonObject = get("/api/reel").json().getValue("titles").jsonArray.map { it.jsonObject }
    .single { it.getValue("id").jsonPrimitive.content == "$title" }

private suspend fun Owner.watched(title: Long, lastSeason: Int?, on: String = "2024-01-01", rating: Int? = null) =
    record(title, """{"finishedOn":"$on","lastSeason":$lastSeason,"rating":$rating}""").id()

/** The Stretches of an answer, such as 2024-01-01..2024-02-01 S1-3. */
private suspend fun HttpResponse.stretches(): List<String> {
    assertEquals(HttpStatusCode.OK, status, bodyAsText())
    return json().getValue("stretches").jsonArray.map { stretch ->
        fun field(name: String) = stretch.jsonObject.getValue(name).jsonPrimitive.content.takeUnless { it == "null" } ?: ""
        "${field("startedOn")}..${field("finishedOn")} S${field("firstSeason")}-${field("lastSeason")}"
    }
}

class NewSeasonTest {
    private val fake = FakeTmdb("/3/tv/7" to seriesAnswer(TWO))
    private val clock = TestClock()

    /** With a series of which the Owner knows two seasons, before TMDB knows more. */
    private fun test(later: String = SIX, status: String = "Returning Series", block: suspend (Owner, Long, io.ktor.client.HttpClient) -> Unit) =
        filmreelTest(clock, fake.tmdb()) {
            val owner = client.owner()
            val series = owner.add("series", 7).id()
            fake.answers["/3/tv/7"] = seriesAnswer(later, status)
            block(owner, series, client)
        }

    private suspend fun Owner.refresh(title: Long) = assertEquals(HttpStatusCode.OK, post("/api/titles/$title/refresh", "").status)

    @Test
    fun `a finished series is Waiting while it goes on, and has a New Season once its first episode has aired`() = test { owner, series, _ ->
        owner.watched(series, 2)
        assertEquals("waiting", owner.status(series))
        assertEquals("[]", owner.newSeasons(series))
        assertFalse("newSeasons" in owner.onReel(series))

        owner.refresh(series)
        assertEquals("[3,4]", owner.newSeasons(series))
        assertEquals("[3,4]", owner.onReel(series).getValue("newSeasons").toString())
        assertEquals("waiting", owner.onReel(series).getValue("status").jsonPrimitive.content)

        // No refresh is needed for a season to become new.
        clock.passAtOnce(Duration.ofDays(9))
        assertEquals("[3,4,5]", owner.newSeasons(series))
    }

    @Test
    fun `the weekly refresh finds a New Season by itself`() = test { owner, series, _ ->
        owner.watched(series, 2)
        clock.pass(Duration.ofDays(7))
        assertEquals("[3,4]", owner.newSeasons(series))
    }

    @Test
    fun `a series that ended or was cancelled is not Waiting, but still has its New Season`() {
        for (status in listOf("Ended", "Canceled")) {
            fake.answers["/3/tv/7"] = seriesAnswer(TWO)
            test(status = status) { owner, series, _ ->
                owner.watched(series, 3 - 1)
                owner.refresh(series)
                assertEquals("finished", owner.status(series), status)
                assertEquals("[3,4]", owner.newSeasons(series), status)
                owner.watched(series, 4, on = "2025-12-31")
                assertEquals("[]", owner.newSeasons(series), status)
            }
        }
    }

    @Test
    fun `there is no New Season for Want to Watch or while in progress, and season 0 never is one`() = test { owner, series, _ ->
        owner.refresh(series)
        assertEquals("[]", owner.newSeasons(series))
        assertEquals("want-to-watch", owner.status(series))

        val old = owner.watched(series, 2)
        val open = owner.start(series).id()
        assertEquals("[]", owner.newSeasons(series))
        assertFalse("newSeasons" in owner.onReel(series))
        assertEquals("in-progress", owner.status(series))
        owner.delete("/api/viewings/$open")
        assertEquals("[3,4]", owner.newSeasons(series))
        owner.delete("/api/viewings/$old")
        assertEquals("[]", owner.newSeasons(series))
    }

    @Test
    fun `only the latest finished Viewing counts, and one without a season has covered none`() = test { owner, series, _ ->
        owner.refresh(series)
        owner.watched(series, 4, on = "2024-05-01")
        // Watched again, but not as far.
        owner.watched(series, 1, on = "2025-05-01")
        assertEquals("[2,3,4]", owner.newSeasons(series))

        fake.answers["/3/tv/8"] = seriesAnswer("1:-")
        val early = owner.add("series", 8).id()
        owner.watched(early, null)
        assertEquals("[]", owner.newSeasons(early))
        fake.answers["/3/tv/8"] = seriesAnswer("0:2020-01-01 1:2026-01-01")
        owner.refresh(early)
        assertEquals("[1]", owner.newSeasons(early))
        owner.goOn(early)
        assertEquals("""{"startedOn":"2025-12-31","finishedOn":null,"firstSeason":1,"lastSeason":null}""", owner.lastStretch(early))
    }

    @Test
    fun `going on reopens the latest finished Viewing after the last season covered, and sets its Rating aside`() = test { owner, series, _ ->
        owner.refresh(series)
        val older = owner.watched(series, 2, on = "2022", rating = 1)
        val viewing = owner.watched(series, 3, on = "2024-01-01", rating = 5)

        val going = owner.goOn(series)
        assertEquals(HttpStatusCode.Created, going.status)
        assertEquals(
            """{"id":$viewing,"status":"in-progress","stretches":[{"startedOn":null,"finishedOn":"2024-01-01","firstSeason":1,"lastSeason":3},""" +
                """{"startedOn":"2025-12-31","finishedOn":null,"firstSeason":4,"lastSeason":null}],"ratingSetAside":5}""",
            going.bodyAsText(),
        )
        assertEquals("in-progress", owner.status(series))
        // That of the other Viewing is now the one of the most recently finished.
        assertEquals("1", owner.onReel(series).getValue("rating").toString())
        assertEquals(HttpStatusCode.Conflict, owner.put("/api/viewings/$viewing/rating", """{"rating":2}""").status)
        assertEquals(HttpStatusCode.Conflict, owner.goOn(series).status)
        assertEquals(HttpStatusCode.Conflict, owner.start(series).status)

        assertEquals(setOf("lastSeason"), owner.finish(viewing, "2026-01-01", ""","lastSeason":3""").errorFields())
        val finished = owner.finish(viewing, "2026-01-01", ""","lastSeason":4,"rating":4""")
        assertEquals("4", finished.json().getValue("rating").toString())
        assertEquals(listOf("..2024-01-01 S1-3", "2025-12-31..2026-01-01 S4-4"), finished.stretches())
        assertEquals("waiting", owner.status(series))
        assertEquals("[]", owner.newSeasons(series))
        assertEquals("4", owner.onReel(series).getValue("rating").toString())
        assertEquals(2, owner.get("/api/titles/$series/viewings").json().getValue("viewings").jsonArray.size)
        owner.delete("/api/viewings/$viewing")
        assertEquals(listOf("$older"), owner.get("/api/titles/$series/viewings").json().getValue("viewings").jsonArray.map { it.jsonObject.getValue("id").toString() })
    }

    @Test
    fun `giving up while going on deletes only the new Stretch`() = test { owner, series, _ ->
        owner.refresh(series)
        val viewing = owner.watched(series, 2, rating = 5)
        val before = owner.viewings(series)
        assertEquals(HttpStatusCode.Conflict, owner.stopGoingOn(viewing).status)

        owner.goOn(series)
        // Deleting the whole Viewing must not happen by accident, such as in another tab.
        assertEquals(HttpStatusCode.Conflict, owner.delete("/api/viewings/$viewing").status)
        assertEquals(HttpStatusCode.OK, owner.stopGoingOn(viewing).status)
        assertEquals(before, owner.viewings(series))
        assertEquals("5", owner.onReel(series).getValue("rating").toString())
        assertEquals("[3,4]", owner.newSeasons(series))

        val fresh = owner.start(series).id()
        assertEquals(HttpStatusCode.Conflict, owner.stopGoingOn(fresh).status)
        assertEquals(HttpStatusCode.NoContent, owner.delete("/api/viewings/$fresh").status)
        assertEquals(before, owner.viewings(series))
        assertEquals(HttpStatusCode.NotFound, owner.stopGoingOn(99).status)
    }

    @Test
    fun `going on needs a New Season and does not start before the end of the previous Stretch`() = test { owner, series, _ ->
        assertEquals(HttpStatusCode.Conflict, owner.goOn(series).status)
        owner.watched(series, 2, on = "2025-05-05")
        assertEquals(HttpStatusCode.Conflict, owner.goOn(series).status)
        owner.refresh(series)
        for (date in listOf("", "2025", "2025-05-04", "2026-01-03")) assertEquals(setOf("startedOn"), owner.goOn(series, date).errorFields(), date)
        assertEquals(HttpStatusCode.Created, owner.goOn(series, "2025-05-05").status)
        assertEquals(HttpStatusCode.NotFound, owner.goOn(99).status)

        fake.answers["/3/movie/1"] = answer("""{"title":"Film"}""")
        val film = owner.add("film", 1).id()
        owner.record(film, """{"finishedOn":"2024"}""")
        assertEquals(HttpStatusCode.Conflict, owner.goOn(film).status)
        assertEquals("finished", owner.status(film))
    }

    @Test
    fun `after a finish of which only the year is known, going on starts in that year at the earliest`() = test { owner, series, _ ->
        owner.refresh(series)
        val viewing = owner.watched(series, 2, on = "2024")
        assertEquals(setOf("startedOn"), owner.goOn(series, "2023-12-31").errorFields())
        owner.goOn(series, "2024-01-01")
        owner.finish(viewing, "2024-06-01", ""","lastSeason":3""")

        // A Stretch without a start is compared by its finish.
        assertEquals(setOf("finishedOn"), owner.correct(viewing, """{"finishedOn":"2023","lastSeason":3}""", 2).errorFields())
        assertEquals(listOf("..2024 S1-2", "..2024 S3-3"), owner.correct(viewing, """{"finishedOn":"2024","lastSeason":3}""", 2).stretches())
        assertEquals(setOf("finishedOn"), owner.correct(viewing, """{"finishedOn":"2025","lastSeason":2}""").errorFields())
    }

    @Test
    fun `each Stretch can be corrected, but the dates stay in order`() = test { owner, series, _ ->
        owner.refresh(series)
        val viewing = owner.record(series, """{"startedOn":"2024-01-01","finishedOn":"2024-02-01","lastSeason":2}""").id()
        owner.goOn(series, "2025-01-01")

        assertEquals(setOf("startedOn"), owner.correct(viewing, """{"startedOn":"2024-01-31"}""", 2).errorFields())
        assertEquals(setOf("finishedOn"), owner.correct(viewing, """{"startedOn":"2024-01-01","finishedOn":"2025-01-02","lastSeason":2}""").errorFields())
        assertEquals(
            listOf("2024-01-02..2025-01-01 S1-2", "2025-01-01.. S3-"),
            owner.correct(viewing, """{"startedOn":"2024-01-02","finishedOn":"2025-01-01","lastSeason":2}""").stretches(),
        )
        assertEquals(HttpStatusCode.Conflict, owner.correct(viewing, """{"startedOn":"2025-01-01","finishedOn":"2025-02-01"}""", 2).status)
        assertEquals(HttpStatusCode.NotFound, owner.correct(viewing, """{"startedOn":"2025-01-01"}""", 3).status)
    }

    @Test
    fun `the dates stay in order also across a Stretch of which only the year is known`() = test { owner, series, _ ->
        val viewing = owner.watched(series, 1, "2025-01-10")
        owner.goOn(series, "2025-01-11")
        owner.finish(viewing, "2025-02-01", ""","lastSeason":2""")
        owner.refresh(series)
        owner.goOn(series, "2025-03-01")
        assertEquals(HttpStatusCode.OK, owner.correct(viewing, """{"finishedOn":"2025","lastSeason":2}""", 2).status)

        assertEquals(HttpStatusCode.BadRequest, owner.correct(viewing, """{"finishedOn":"2025-12-01","lastSeason":1}""", 1).status)
        assertEquals(HttpStatusCode.BadRequest, owner.correct(viewing, """{"startedOn":"2025-01-09"}""", 3).status)
        assertEquals(HttpStatusCode.OK, owner.correct(viewing, """{"finishedOn":"2025-02-28","lastSeason":1}""", 1).status)
    }

    @Test
    fun `changing the last season of a Stretch moves the beginning of the next one, which keeps at least one season`() = test { owner, series, _ ->
        owner.refresh(series)
        val viewing = owner.watched(series, 2)
        owner.goOn(series)
        suspend fun first(season: Int) = owner.correct(viewing, """{"finishedOn":"2024-01-01","lastSeason":$season}""")

        assertEquals(listOf("..2024-01-01 S1-3", "2025-12-31.. S4-"), first(3).stretches())
        assertEquals(setOf("lastSeason"), first(4).errorFields())
        assertEquals(listOf("..2024-01-01 S1-1", "2025-12-31.. S2-"), first(1).stretches())

        owner.finish(viewing, "2026-01-01", ""","lastSeason":3""")
        assertEquals(setOf("lastSeason"), first(3).errorFields())
        assertEquals(listOf("..2024-01-01 S1-2", "2025-12-31..2026-01-01 S3-3"), first(2).stretches())
        owner.goOn(series, "2026-01-01")
        suspend fun second(season: Int) = owner.correct(viewing, """{"startedOn":"2025-12-31","finishedOn":"2026-01-01","lastSeason":$season}""", 2)
        assertEquals(setOf("lastSeason"), second(2).errorFields())
        assertEquals(setOf("lastSeason"), second(4).errorFields())
        assertEquals(listOf("..2024-01-01 S1-2", "2025-12-31..2026-01-01 S3-3", "2026-01-01.. S4-"), second(3).stretches())
    }

    @Test
    fun `a Visitor learns nothing of New Seasons and cannot go on`() = test { owner, series, client ->
        val seen = client.get("/api/reel").bodyAsText()
        assertEquals("""{"titles":[{"id":$series,"name":"Series","hasPoster":false}]}""", seen)
        val viewing = owner.watched(series, 2, rating = 5)
        owner.refresh(series)
        assertEquals("[3,4]", owner.newSeasons(series))
        val visitor = Owner(client, "made-up")
        suspend fun assertHidden() {
            for (response in listOf(client.get("/api/reel"), visitor.get("/api/reel"))) assertEquals(seen, response.bodyAsText())
            for (path in listOf("/api/titles/$series", "/api/titles/$series/viewings")) {
                assertEquals(HttpStatusCode.Unauthorized, client.get(path).status)
                assertEquals("", client.get(path).bodyAsText())
            }
        }
        assertHidden()
        assertEquals(HttpStatusCode.Unauthorized, visitor.goOn(series).status)
        owner.goOn(series)
        assertHidden()
        assertEquals(HttpStatusCode.Unauthorized, visitor.stopGoingOn(viewing).status)
        assertEquals("in-progress", owner.status(series))
    }
}

private suspend fun Owner.lastStretch(title: Long) =
    get("/api/titles/$title/viewings").json().getValue("viewings").jsonArray.first().jsonObject.getValue("stretches").jsonArray.last().toString()
