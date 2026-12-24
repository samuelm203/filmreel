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
import org.sqlite.SQLiteException
import java.sql.DriverManager
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

private val names = listOf("Alien", "Heat", "Jaws", "Up")

/** Four films, numbered from 1, and series with the given number and seasons. */
private fun fake(vararg series: Pair<Int, String>) = FakeTmdb(
    *names.mapIndexed { index, name -> "/3/movie/${index + 1}" to answer("""{"title":"$name","runtime":100}""") }.toTypedArray(),
    *series.map { (number, seasons) -> "/3/tv/$number" to seriesAnswer(seasons) }.toTypedArray(),
)

/** Seasons are written as their number, the date of the season and those of its episodes, such as 1:2020-01-01:2020-01-01. */
private fun seriesAnswer(seasons: String): Answer {
    fun date(text: String) = if (text == "-") "null" else "\"$text\""
    val each = seasons.split(" ").filter { it.isNotEmpty() }.map { it.split(":") }
    val listed = each.joinToString(",") { """{"season_number":${it[0]},"air_date":${date(it[1])}}""" }
    val details = each.joinToString("") { season ->
        val episodes = season.drop(2).withIndex().joinToString(",") { (index, on) -> """{"episode_number":${index + 1},"air_date":${date(on)}}""" }
        ""","season/${season[0]}":{"episodes":[$episodes]}"""
    }
    return answer("""{"name":"Series","seasons":[$listed]$details}""")
}

suspend fun Owner.start(title: Long, on: String = "2025-03-01") = post("/api/titles/$title/viewings", """{"startedOn":"$on"}""")
suspend fun Owner.finish(viewing: Long, on: String = "2025-04-01", more: String = "") =
    post("/api/viewings/$viewing/finish", """{"finishedOn":"$on"$more}""")
suspend fun Owner.record(title: Long, details: String) = post("/api/titles/$title/past-viewings", details)
suspend fun Owner.correct(viewing: Long, details: String, stretch: Int = 1) = put("/api/viewings/$viewing/stretches/$stretch", details)
suspend fun Owner.viewings(title: Long) = get("/api/titles/$title/viewings").bodyAsText()
suspend fun Owner.status(title: Long) = get("/api/titles/$title").json().getValue("status").jsonPrimitive.content
private suspend fun HttpClient.film(number: Int = 1) = owner().add("film", number).id()

private fun String?.quoted() = this?.let { "\"$it\"" }

/** A Viewing with one Stretch, as the API sends it. */
private fun viewing(id: Long, started: String?, finished: String? = null, seasons: Pair<Int?, Int?> = null to null) =
    """{"id":$id,"status":"${if (finished == null) "in-progress" else "finished"}","stretches":[{"startedOn":${started.quoted()},""" +
        """"finishedOn":${finished.quoted()},"firstSeason":${seasons.first},"lastSeason":${seasons.second}}]}"""

private fun viewings(vararg each: String) = """{"viewings":[${each.joinToString(",")}]}"""

class ViewingTest {
    @Test
    fun `the Owner sees status and dates of a Viewing from start to finish`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()
        assertEquals(viewings(), owner.viewings(film))
        assertEquals("want-to-watch", owner.status(film))

        val started = owner.start(film)
        val id = started.id()
        assertEquals(HttpStatusCode.Created, started.status)
        assertEquals(viewing(id, "2025-03-01"), started.bodyAsText())
        assertEquals("in-progress", owner.status(film))

        assertEquals(viewing(id, "2025-03-01", "2025-04-01"), owner.finish(id).bodyAsText())
        assertEquals(viewings(viewing(id, "2025-03-01", "2025-04-01")), owner.viewings(film))
        assertEquals("finished", owner.status(film))
        assertEquals(HttpStatusCode.Conflict, owner.finish(id, "2025-05-01").status)
    }

    @Test
    fun `every Title has its own status on the reel`() = filmreelTest(tmdb = fake().tmdb()) {
        val (alien, heat, jaws) = (1..4).map { client.film(it) }
        val owner = client.owner()
        owner.start(alien)
        owner.record(heat, """{"finishedOn":"2020"}""")
        owner.record(jaws, """{"finishedOn":"2020"}""")
        owner.start(jaws)

        assertEquals(
            mapOf("Alien" to "in-progress", "Heat" to "finished", "Jaws" to "in-progress", "Up" to "want-to-watch"),
            owner.get("/api/reel").json().getValue("titles").jsonArray.map { it.jsonObject }
                .associate { it.getValue("name").jsonPrimitive.content to it.getValue("status").jsonPrimitive.content },
        )
    }

    @Test
    fun `a Title can be marked as watched without starting it`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()

        val watched = owner.record(film, """{"finishedOn":"2026-01-01"}""")
        assertEquals(HttpStatusCode.Created, watched.status)
        assertEquals(viewings(viewing(watched.id(), null, "2026-01-01")), owner.viewings(film))
        assertEquals("finished", owner.status(film))
    }

    @Test
    fun `a finished Title can be watched again, and each Viewing keeps its dates`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()
        val first = owner.start(film, "2024-01-01").id()
        owner.finish(first, "2024-02-01")

        val second = owner.start(film, "2025-01-01").id()
        assertEquals(viewings(viewing(second, "2025-01-01"), viewing(first, "2024-01-01", "2024-02-01")), owner.viewings(film))
        assertEquals("in-progress", owner.status(film))
    }

    @Test
    fun `starting several Viewings at the same moment leaves one`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()

        val statuses = coroutineScope { List(20) { async { owner.start(film).status } }.awaitAll() }
        assertEquals(1, statuses.count { it == HttpStatusCode.Created }, "$statuses")
        assertEquals(19, statuses.count { it == HttpStatusCode.Conflict }, "$statuses")
    }

    @Test
    fun `the database refuses what makes no sense`() {
        lateinit var file: String
        filmreelTest(tmdb = fake().tmdb(), configure = { also { file = it.database.toString() } }) {
            val film = client.film()
            client.owner().start(film)

            DriverManager.getConnection("jdbc:sqlite:$file").use { connection ->
                val statement = connection.createStatement()
                statement.execute("PRAGMA foreign_keys = ON")
                statement.execute("INSERT INTO viewing (id, title_id) VALUES (50, $film)")
                fun insert(values: String) = statement.execute(
                    "INSERT INTO stretch (viewing_id, title_id, number, started_on, finished_on, first_season, last_season) VALUES ($values)",
                )
                for ((reason, values) in listOf(
                    "a second Viewing in progress" to "50, $film, 1, '2025-01-01', NULL, NULL, NULL",
                    "one hidden behind another Title" to "50, ${film + 1}, 1, '2025-01-01', NULL, NULL, NULL",
                    "a finish before the start" to "50, $film, 1, '2025-01-02', '2025-01-01', NULL, NULL",
                    "a start with only a year of finish" to "50, $film, 1, '2024-01-02', '2025', NULL, NULL",
                    "no date at all" to "50, $film, 1, NULL, NULL, NULL, NULL",
                    "seasons that end before they begin" to "50, $film, 1, NULL, '2025', 3, 2",
                )) assertFailsWith<SQLiteException>(reason) { insert(values) }
                insert("50, $film, 1, NULL, '2025', 1, 2")
            }
        }
    }

    @Test
    fun `a past Viewing takes a date or only a year, also while another is in progress`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()
        val open = owner.start(film).id()
        val exact = owner.record(film, """{"startedOn":"2018-12-24","finishedOn":"2019-01-01"}""").id()
        val laterThatYear = owner.record(film, """{"finishedOn":"2019-08-01"}""").id()
        val year = owner.record(film, """{"startedOn":"","finishedOn":"2019"}""").id()
        val twin = owner.record(film, """{"finishedOn":"2019"}""").id()
        val older = owner.record(film, """{"finishedOn":"2018-12-31"}""").id()

        // Of what is known by its year only, nobody can tell whether it was before a date in that year, so it counts as older.
        assertEquals(
            viewings(
                viewing(open, "2025-03-01"), viewing(laterThatYear, null, "2019-08-01"), viewing(exact, "2018-12-24", "2019-01-01"),
                viewing(twin, null, "2019"), viewing(year, null, "2019"), viewing(older, null, "2018-12-31"),
            ),
            owner.viewings(film),
        )
        assertEquals("in-progress", owner.status(film))
    }

    @Test
    fun `dates that make no sense are refused and named`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()
        suspend fun assertRefused(field: String, body: String, send: suspend (String) -> HttpResponse) {
            val response = send(body)
            assertEquals(HttpStatusCode.BadRequest, response.status, body)
            assertEquals(setOf(field), response.errorFields(), body)
        }

        // The clock says 1 January 2026.
        for (date in listOf("null", "\"\"", "\"2025-02-30\"", "\"1 May\"", "\"2025\"", "\"1899-12-31\"", "\"2026-01-03\"")) {
            assertRefused("startedOn", """{"startedOn":$date}""") { owner.post("/api/titles/$film/viewings", it) }
        }
        for ((field, body) in listOf(
            "finishedOn" to "{}",
            "finishedOn" to """{"startedOn":"2019-07-01"}""",
            "finishedOn" to """{"finishedOn":"2019-02-30"}""",
            "finishedOn" to """{"finishedOn":"2026-01-03"}""",
            "finishedOn" to """{"finishedOn":"2027"}""",
            "finishedOn" to """{"finishedOn":"1899"}""",
            "finishedOn" to """{"startedOn":"2019-08-02","finishedOn":"2019-08-01"}""",
            "startedOn" to """{"startedOn":"2019","finishedOn":"2019-08-01"}""",
            "startedOn" to """{"startedOn":"2018-08-02","finishedOn":"2019"}""",
            "lastSeason" to """{"finishedOn":"2019","lastSeason":1}""",
        )) assertRefused(field, body) { owner.record(film, it) }
        assertEquals(viewings(), owner.viewings(film))

        val id = owner.start(film).id()
        for (date in listOf("", "2025", "2025-02-28", "2026-01-03")) assertRefused("finishedOn", date) { owner.finish(id, it) }
        assertEquals("in-progress", owner.status(film))
    }

    @Test
    fun `tomorrow is accepted, because the Owner's day may be ahead of the server's`() = filmreelTest(tmdb = fake().tmdb()) {
        assertEquals(HttpStatusCode.Created, client.owner().start(client.film(), "2026-01-02").status)
    }

    @Test
    fun `dates can be corrected, but that neither finishes nor reopens a Viewing`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()
        val id = owner.start(film).id()

        assertEquals(viewing(id, "2025-03-02"), owner.correct(id, """{"startedOn":"2025-03-02"}""").bodyAsText())
        assertEquals(HttpStatusCode.Conflict, owner.correct(id, """{"startedOn":"2025-03-02","finishedOn":"2025-04-01"}""").status)
        assertEquals(setOf("startedOn"), owner.correct(id, "{}").errorFields())

        owner.finish(id)
        assertEquals(setOf("finishedOn"), owner.correct(id, """{"startedOn":"2025-03-02"}""").errorFields())
        assertEquals(setOf("startedOn"), owner.correct(id, """{"finishedOn":"2025-04-02"}""").errorFields())
        val reversed = owner.correct(id, """{"startedOn":"2025-04-02","finishedOn":"2025-04-01"}""")
        assertEquals("""{"errors":{"finishedOn":"The finish date must not be before the start date."}}""", reversed.bodyAsText())
        assertEquals(viewings(viewing(id, "2025-03-02", "2025-04-01")), owner.viewings(film))

        // With only the year, the start is no longer known. From there, it may stay open or be filled in.
        assertEquals(viewing(id, null, "2024"), owner.correct(id, """{"finishedOn":"2024"}""").bodyAsText())
        assertEquals(viewing(id, null, "2024-05-01"), owner.correct(id, """{"finishedOn":"2024-05-01"}""").bodyAsText())
        val filled = owner.correct(id, """{"startedOn":"2024-05-01","finishedOn":"2024-05-01"}""")
        assertEquals(viewing(id, "2024-05-01", "2024-05-01"), filled.bodyAsText())
        assertEquals(HttpStatusCode.NotFound, owner.correct(id, """{"startedOn":"2024-05-01","finishedOn":"2024-05-01"}""", stretch = 2).status)
    }

    @Test
    fun `finishing a series needs its last season, which must have started airing`() {
        // Of season 2 the date is missing, season 4 is still airing, and 5 and 6 are only announced.
        val seasons = "1:2020-01-01:2020-01-01:2020-01-08 2:-:- 3:-:2023-01-01:2023-01-08 4:2025-12-30:2025-12-30:2026-01-06 " +
            "5:2026-02-01:2026-02-01 6:-"
        filmreelTest(tmdb = fake(7 to seasons).tmdb()) {
            val owner = client.owner()
            val series = owner.add("series", 7).id()

            assertEquals(
                listOf("2020-01-01 2020-01-08", "null null", "2023-01-01 2023-01-08", "2025-12-30 2026-01-06", "2026-02-01 2026-02-01", "null null"),
                owner.get("/api/titles/$series").json().getValue("seasons").jsonArray.map { it.jsonObject }
                    .map { "${it.getValue("startsOn").jsonPrimitive.content} ${it.getValue("completeOn").jsonPrimitive.content}" },
            )

            val started = owner.start(series)
            val id = started.id()
            assertEquals(viewing(id, "2025-03-01", seasons = 1 to null), started.bodyAsText())
            assertEquals(HttpStatusCode.Conflict, owner.correct(id, """{"startedOn":"2025-03-01","lastSeason":1}""").status)
            for (season in listOf("null", "0", "-1", "5", "6", "7")) {
                val refused = owner.finish(id, more = ""","lastSeason":$season""")
                assertEquals(HttpStatusCode.BadRequest, refused.status, season)
                assertEquals(setOf("lastSeason"), refused.errorFields(), season)
            }

            val finished = owner.finish(id, more = ""","lastSeason":4""")
            assertEquals(viewing(id, "2025-03-01", "2025-04-01", seasons = 1 to 4), finished.bodyAsText())
            val corrected = owner.correct(id, """{"startedOn":"2025-03-01","finishedOn":"2025-04-01","lastSeason":2}""")
            assertEquals(viewing(id, "2025-03-01", "2025-04-01", seasons = 1 to 2), corrected.bodyAsText())
            assertEquals(setOf("lastSeason"), owner.correct(id, """{"startedOn":"2025-03-01","finishedOn":"2025-04-01"}""").errorFields())

            assertEquals(setOf("lastSeason"), owner.record(series, """{"finishedOn":"2024"}""").errorFields())
            val past = owner.record(series, """{"finishedOn":"2024","lastSeason":3}""")
            assertEquals(viewing(past.id(), null, "2024", seasons = 1 to 3), past.bodyAsText())
        }
    }

    @Test
    fun `a series without a season that has started can be finished all the same`() {
        for (seasons in listOf("", "1:2026-02-01:2026-02-01", "1:-")) filmreelTest(tmdb = fake(7 to seasons).tmdb()) {
            val owner = client.owner()
            val series = owner.add("series", 7).id()
            val id = owner.start(series).id()

            assertEquals(setOf("lastSeason"), owner.finish(id, more = ""","lastSeason":1""").errorFields(), seasons)
            assertEquals(viewing(id, "2025-03-01", "2025-04-01", seasons = 1 to null), owner.finish(id).bodyAsText(), seasons)
        }
    }

    @Test
    fun `dates can be corrected even if TMDB has changed the seasons since`() {
        lateinit var file: String
        filmreelTest(tmdb = fake(7 to "1:2020-01-01 2:2021-01-01").tmdb(), configure = { also { file = it.database.toString() } }) {
            val owner = client.owner()
            val series = owner.add("series", 7).id()
            val known = owner.record(series, """{"finishedOn":"2024","lastSeason":2}""").id()
            fun change(sql: String) = DriverManager.getConnection("jdbc:sqlite:$file").use { it.createStatement().execute(sql) }

            change("DELETE FROM season WHERE number = 2")
            assertEquals(HttpStatusCode.OK, owner.correct(known, """{"finishedOn":"2023","lastSeason":2}""").status)

            change("DELETE FROM season")
            val unknown = owner.record(series, """{"finishedOn":"2024"}""").id()
            change("INSERT INTO season VALUES ($series, 1, '2020-01-01')")
            assertEquals(HttpStatusCode.OK, owner.correct(unknown, """{"finishedOn":"2023"}""").status)
        }
    }

    @Test
    fun `deleting a Viewing leaves the others and lets the status follow`() = filmreelTest(tmdb = fake().tmdb()) {
        val film = client.film()
        val owner = client.owner()
        val first = owner.record(film, """{"finishedOn":"2024-02-01"}""").id()
        val second = owner.start(film).id()

        assertEquals(HttpStatusCode.NoContent, owner.delete("/api/viewings/$second").status)
        assertEquals(viewings(viewing(first, null, "2024-02-01")), owner.viewings(film))
        assertEquals("finished", owner.status(film))
        owner.delete("/api/viewings/$first")
        assertEquals("want-to-watch", owner.status(film))
        assertEquals(HttpStatusCode.NotFound, owner.delete("/api/viewings/$first").status)
    }

    @Test
    fun `removing a Title removes its Viewings and no others`() {
        lateinit var file: String
        filmreelTest(tmdb = fake().tmdb(), configure = { also { file = it.database.toString() } }) {
            val (gone, kept) = listOf(1, 2).map { client.film(it) }
            val owner = client.owner()
            owner.start(gone)
            val id = owner.start(kept).id()

            owner.delete("/api/titles/$gone")
            assertEquals(HttpStatusCode.NotFound, owner.get("/api/titles/$gone/viewings").status)
            assertEquals(viewings(viewing(id, "2025-03-01")), owner.viewings(kept))
            assertEquals(listOf("1 1"), rows(file, "SELECT (SELECT count(*) FROM viewing), (SELECT count(*) FROM stretch)"))
        }
    }

    @Test
    fun `unknown Titles and Viewings are not found`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        for (response in listOf(
            owner.get("/api/titles/99/viewings"), owner.get("/api/titles/dune/viewings"), owner.start(99), owner.finish(99),
            owner.record(99, """{"finishedOn":"2024"}"""), owner.correct(99, """{"startedOn":"2025-01-01"}"""),
            owner.delete("/api/viewings/99"), owner.delete("/api/viewings/dune"),
        )) assertEquals(HttpStatusCode.NotFound, response.status)
    }

    @Test
    fun `a Visitor neither sees nor changes Viewings, nor learns of the status`() = filmreelTest(tmdb = fake().tmdb()) {
        val owner = client.owner()
        val film = client.film()
        val untouched = client.reel()
        val id = owner.start(film).id()
        assertEquals("""{"titles":[{"id":$film,"name":"Alien","hasPoster":false}]}""", untouched)
        assertEquals(untouched, client.reel())
        owner.finish(id)
        assertEquals(untouched, client.reel())

        val visitor = Owner(client, "made-up")
        assertEquals(untouched, visitor.get("/api/reel").bodyAsText())
        for (title in listOf("$film", "99")) for (path in listOf("/api/titles/$title/viewings", "/api/titles/$title")) {
            for (response in listOf(client.get(path), visitor.get(path))) {
                assertEquals(HttpStatusCode.Unauthorized, response.status, path)
                assertEquals("", response.bodyAsText(), path)
            }
        }
        for (response in listOf(
            visitor.start(film), visitor.finish(id), visitor.record(film, """{"finishedOn":"2024"}"""),
            visitor.correct(id, """{"startedOn":"2025-01-01"}"""), visitor.delete("/api/viewings/$id"),
        )) {
            assertEquals(HttpStatusCode.Unauthorized, response.status)
            assertFalse("2025" in response.bodyAsText())
        }
        assertEquals(viewings(viewing(id, "2025-03-01", "2025-04-01")), owner.viewings(film))
    }
}

private suspend fun HttpClient.reel() = get("/api/reel").bodyAsText()
