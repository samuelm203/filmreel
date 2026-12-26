package filmreel

import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.client.statement.readRawBytes
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.nio.file.Files
import java.sql.DriverManager
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.concurrent.atomic.AtomicInteger
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

private val HOUR = Duration.ofHours(1)
private val DAY = Duration.ofDays(1)
private val WEEK = Duration.ofDays(7)

private val missing = answer("{}", HttpStatusCode.NotFound)
private val broken = answer("{}", HttpStatusCode.InternalServerError)
private val busy = answer("{}", HttpStatusCode.TooManyRequests)

private fun film(name: String, more: String = "") = answer("""{"title":"$name"$more}""")
private const val POSTER = ""","poster_path":"/p.jpg""""

/** Lets half a year go by, after which the Owner has to log in again. */
private suspend fun ApplicationTestBuilder.passUntilDeleted(clock: TestClock): Owner {
    clock.passAtOnce(KEPT_FOR)
    clock.pass(HOUR)
    return client.owner()
}

/** Films numbered from 1, which note when they are asked for. */
private class Films(count: Int, val clock: TestClock = TestClock()) {
    val asked = java.util.concurrent.CopyOnWriteArrayList<Pair<Int, Instant>>()
    val fake = FakeTmdb()

    init {
        for (number in 1..count) set(number, film("Film $number"))
    }

    operator fun set(number: Int, answer: Answer) {
        fake.answers["/3/movie/$number"] = { asked += number to clock.instant(); answer(it) }
    }

    fun forget() = asked.clear()
}

private suspend fun Owner.addFilms(count: Int) = (1..count).map { add("film", it).id() }
private suspend fun Owner.refresh(title: Long) = post("/api/titles/$title/refresh", "")
private suspend fun Owner.rename(title: Long, name: String) = put("/api/titles/$title/name", """{"name":"$name"}""")
private suspend fun Owner.title(id: Long, field: String): JsonElement = get("/api/titles/$id").json().getValue(field)
private suspend fun Owner.name(id: Long) = title(id, "name").takeUnless { it is JsonNull }?.jsonPrimitive?.content

private suspend fun HttpClient.visibleNames() =
    get("/api/reel").json().getValue("titles").jsonArray.map { it.jsonObject.getValue("name").jsonPrimitive.content }

private fun test(films: Films, block: suspend ApplicationTestBuilder.(file: () -> String) -> Unit) {
    lateinit var file: String
    filmreelTest(films.clock, films.fake.tmdb(), { also { file = it.database.toString() } }) { block { file } }
}

class RefreshTest {
    @Test
    fun `Titles added on one day are refreshed once a week each, spread over the week`() {
        val films = Films(28)
        test(films) {
            client.owner().addFilms(28)
            films.forget()

            val added = films.clock.instant()
            films.clock.pass(WEEK.multipliedBy(4))
            val byFilm = films.asked.groupBy({ it.first }, { it.second })
            assertEquals((1..28).toSet(), byFilm.keys)
            // The app looks once an hour.
            for ((film, times) in byFilm) {
                assertTrue(times.first() <= added + WEEK + HOUR, "$film")
                for ((one, next) in times.zipWithNext()) assertTrue(Duration.between(one, next) in WEEK - HOUR..WEEK + HOUR, "$film")
            }
            val perDay = films.asked.groupingBy { (_, at) -> Duration.between(added, at).toDays() }.eachCount()
            // By chance it is 4 a day, and practically never this many.
            assertTrue(perDay.values.all { it < 16 }, "$perDay")
        }
    }

    @Test
    fun `after a longer time without the app running, it catches up on one Title after another`() {
        val films = Films(20)
        test(films) {
            client.owner().addFilms(20)
            films.forget()

            films.clock.passAtOnce(Duration.ofDays(30))
            assertEquals(1, films.asked.size)
            films.clock.pass(HOUR)
            assertEquals((1..20).toSet(), films.asked.map { it.first }.toSet())
            assertEquals(20, films.asked.size)
            val times = films.asked.map { it.second }
            for ((one, next) in times.zipWithNext()) assertTrue(Duration.between(one, next) >= Duration.ofSeconds(5))
        }
    }

    @Test
    fun `a refresh brings the current details, seasons and poster`() {
        val films = Films(0)
        films.fake.answers["/3/tv/1"] = seriesAnswer("1:2020-01-01:2020-01-01 2:2021-01-01", name = "Old")
        test(films) {
            val owner = client.owner()
            val id = owner.add("series", 1).id()
            films.fake.answers["/3/tv/1"] = { request ->
                val seasons = """"seasons":[{"season_number":1,"air_date":"2020-01-02"},{"season_number":3,"air_date":"2025-01-01"}]"""
                respond("""{"name":"New","status":"Ended","first_air_date":"2020-01-02",$seasons$POSTER,"season/3":{"episodes":[{"episode_number":1}]}}""")
            }
            films.fake.answers["/t/p/w500/p.jpg"] = image(JPEG)
            // Left out above, so it is asked for by itself.
            films.fake.answers["/3/tv/1/season/1"] = answer("{}", HttpStatusCode.NotFound)

            films.clock.pass(WEEK)
            assertEquals("New", owner.name(id))
            assertEquals("Ended", owner.title(id, "tmdbStatus").jsonPrimitive.content)
            assertEquals(
                listOf("1 2020-01-02 0", "3 2025-01-01 1"),
                owner.title(id, "seasons").jsonArray.map { it.jsonObject }
                    .map { listOf("number", "startsOn", "episodes").joinToString(" ") { field -> it.getValue(field).jsonPrimitive.content } },
            )
            assertContentEquals(JPEG, client.get("/api/titles/$id/poster").readRawBytes())
        }
    }

    @Test
    fun `the Owner refreshes a single Title at once, and a Visitor cannot`() {
        val films = Films(2)
        test(films) {
            val owner = client.owner()
            val (first, second) = owner.addFilms(2)
            films[1] = film("Renamed")
            films[2] = film("Untouched")
            films.forget()

            assertEquals(HttpStatusCode.Unauthorized, Owner(client, "made-up").refresh(first).status)
            assertEquals(emptyList(), films.asked)
            assertEquals("""{"posterFailed":false}""", owner.refresh(first).bodyAsText())
            assertEquals(listOf("Renamed", "Film 2"), listOf(first, second).map { owner.name(it) })
            assertEquals(HttpStatusCode.NotFound, owner.refresh(99).status)
        }
    }

    @Test
    fun `a failed refresh keeps the old data and is tried again the next day`() {
        val films = Films(1)
        test(films) {
            val owner = client.owner()
            val (id) = owner.addFilms(1)
            films[1] = broken
            films.forget()

            val failed = owner.refresh(id)
            assertEquals(HttpStatusCode.ServiceUnavailable, failed.status)
            assertEquals("""{"problem":"unavailable"}""", failed.bodyAsText())
            assertEquals("Film 1", owner.name(id))

            films.clock.pass(DAY - HOUR)
            assertEquals(1, films.asked.size)
            films.clock.pass(HOUR.multipliedBy(2))
            assertEquals(2, films.asked.size)
            assertEquals("Film 1", owner.name(id))
            films[1] = film("Back")
            films.clock.pass(DAY + HOUR)
            assertEquals("Back", owner.name(id))
            // Its weekly moment may come right after, so there can be one more.
            val (_, second, third) = films.asked.map { it.second }
            assertTrue(Duration.between(second, third) in DAY..DAY + HOUR)
        }
    }

    @Test
    fun `an answer without the seasons or their episodes is a failed refresh`() {
        val films = Films(0)
        films.fake.answers["/3/tv/1"] = seriesAnswer("1:2020-01-01:2020-01-01")
        test(films) {
            val owner = client.owner()
            val id = owner.add("series", 1).id()
            val seasons = owner.title(id, "seasons")
            films.fake.answers["/3/tv/1/season/1"] = broken
            for (incomplete in listOf("", ""","seasons":[{"season_number":1}]""", ""","seasons":[{"season_number":1}],"season/1":{}""")) {
                films.fake.answers["/3/tv/1"] = answer("""{"name":"New"$incomplete}""")
                assertEquals(HttpStatusCode.ServiceUnavailable, owner.refresh(id).status, incomplete)
                assertEquals(seasons, owner.title(id, "seasons"))
            }
        }
    }

    @Test
    fun `when to try again is remembered over a restart`() {
        val directory = Files.createTempDirectory("filmreel")
        val films = Films(1)
        try {
            fun run(block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
                val pausing = TestClock(films.clock.instant())
                application { filmreel(testConfig(directory), films.clock, films.fake.tmdb(), pausing::pause) }
                block()
                pausing.passAtOnce(HOUR) // lets the job finish what it does at the start
            }
            run {
                val (id) = client.owner().addFilms(1)
                films[1] = broken
                client.owner().refresh(id)
            }
            films.forget()
            films.clock.advance(DAY - HOUR)
            run { client.get("/health") }
            assertEquals(0, films.asked.size)
            films.clock.advance(HOUR)
            run { client.get("/health") }
            assertEquals(1, films.asked.size)
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun `if TMDB says that it is asked too often, the others wait for a while`() {
        val films = Films(5)
        test(films) {
            client.owner().addFilms(5)
            for (number in 1..5) films[number] = busy
            films.forget()

            films.clock.passAtOnce(WEEK)
            films.clock.pass(HOUR - Duration.ofSeconds(1))
            assertEquals(1, films.asked.size)
            films.clock.pass(HOUR)
            assertEquals(2, films.asked.size)
        }
    }

    @Test
    fun `without a token TMDB is not asked, but what is old is deleted all the same`() {
        val clock = TestClock()
        val films = Films(1, clock)
        lateinit var file: String
        filmreelTest(clock, films.fake.tmdb(token = null), { also { file = it.database.toString() } }) {
            val owner = client.owner()
            change(file, "INSERT INTO title (kind, tmdb_id, name, fetched_at) VALUES ('film', 1, 'Old', ${clock.instant().epochSecond})")
            assertEquals("""{"problem":"not-set-up"}""", owner.refresh(1).bodyAsText())
            clock.pass(WEEK)
            assertEquals(listOf("Old"), client.visibleNames())
            clock.passAtOnce(KEPT_FOR)
            assertEquals(emptyList(), client.visibleNames())
            assertEquals(emptyList(), films.fake.requests)
        }
    }

    @Test
    fun `a poster that cannot be had stays as it was, is tried again the next day, and goes if TMDB has none any more`() {
        val films = Films(1)
        films[1] = film("Film", POSTER)
        films.fake.answers["/t/p/w500/p.jpg"] = image(JPEG)
        test(films) {
            val owner = client.owner()
            val (id) = owner.addFilms(1)
            films.fake.answers["/t/p/w500/p.jpg"] = broken
            assertEquals("""{"posterFailed":true}""", owner.refresh(id).bodyAsText())
            assertContentEquals(JPEG, client.get("/api/titles/$id/poster").readRawBytes())

            val newer = JPEG + 1
            films.fake.answers["/t/p/w500/p.jpg"] = image(newer)
            films.clock.pass(DAY + HOUR)
            assertContentEquals(newer, client.get("/api/titles/$id/poster").readRawBytes())
            films[1] = film("Film")
            owner.refresh(id)
            assertEquals(HttpStatusCode.NotFound, client.get("/api/titles/$id/poster").status)
        }
    }

    @Test
    fun `what was not refreshed for 180 days is deleted, except what is the Owner's, and a refresh brings it back`() {
        val films = Films(0)
        films.fake.answers["/3/tv/1"] = seriesAnswer("1:2020-01-01:2020-01-01 2:2021-01-01:2021-01-01")
        films.fake.answers["/3/movie/2"] = film("Kept")
        test(films) { file ->
            var owner = client.owner()
            val id = owner.add("series", 1).id()
            val viewing = owner.record(id, """{"finishedOn":"2022","lastSeason":2,"rating":4}""").id()
            owner.add("film", 2)
            change(file(), "INSERT INTO poster VALUES ($id, 'image/jpeg', x'FFD8FF00', ${films.clock.instant().epochSecond})")
            val seen = owner.viewings(id)
            films.fake.answers["/3/tv/1"] = broken

            films.clock.passAtOnce(KEPT_FOR - HOUR)
            films.clock.pass(Duration.ofMinutes(50))
            owner = client.owner()
            assertEquals("Series", owner.name(id))
            assertEquals(2, owner.title(id, "seasons").jsonArray.size)
            films.clock.pass(HOUR)

            assertEquals(null, owner.name(id))
            assertEquals(
                listOf("$id series 1 - - - - - 0 0 0"),
                rows(file(), "SELECT id, kind, tmdb_id, name, year, status, runtime, fetched_at, (SELECT count(*) FROM season), " +
                    "(SELECT count(*) FROM episode), (SELECT count(*) FROM poster) FROM title WHERE id = $id"),
            )
            assertEquals("finished", owner.status(id))
            assertEquals(seen, owner.viewings(id))
            // The other one was refreshed in time.
            assertEquals(listOf("Kept"), client.visibleNames())
            assertEquals(HttpStatusCode.OK, owner.correct(viewing, """{"finishedOn":"2021","lastSeason":3}""").status)

            films.fake.answers["/3/tv/1"] = seriesAnswer("1:2020-01-01 4:2025-01-01", name = "Back")
            films.clock.pass(DAY + HOUR)
            assertEquals("Back", owner.name(id))
            assertEquals("waiting", owner.status(id))
            assertEquals("[4]", owner.title(id, "newSeasons").toString())
        }
    }

    @Test
    fun `the poster has its own 180 days`() {
        val films = Films(1)
        films[1] = film("Film", POSTER)
        films.fake.answers["/t/p/w500/p.jpg"] = image(JPEG)
        test(films) {
            val (id) = client.owner().addFilms(1)
            films.fake.answers["/t/p/w500/p.jpg"] = broken
            films.clock.passAtOnce(KEPT_FOR - DAY)
            assertEquals(HttpStatusCode.OK, client.get("/api/titles/$id/poster").status)
            films.clock.pass(DAY + HOUR)
            assertEquals(HttpStatusCode.NotFound, client.get("/api/titles/$id/poster").status)
            assertEquals(listOf("Film"), client.visibleNames())
        }
    }

    @Test
    fun `without its seasons, a series can be finished with any season, but not without one`() {
        val films = Films(0)
        films.fake.answers["/3/tv/1"] = seriesAnswer("1:2020-01-01 2:2021-01-01")
        test(films) {
            val id = client.owner().add("series", 1).id()
            films.fake.answers["/3/tv/1"] = missing
            val owner = passUntilDeleted(films.clock)

            val viewing = owner.start(id).id()
            assertEquals(setOf("lastSeason"), owner.finish(viewing).errorFields())
            assertEquals(setOf("lastSeason"), owner.finish(viewing, more = ""","lastSeason":0""").errorFields())
            assertEquals(setOf("lastSeason"), owner.finish(viewing, more = ""","lastSeason":1000""").errorFields())
            assertEquals(HttpStatusCode.OK, owner.finish(viewing, more = ""","lastSeason":2""").status)
            assertEquals("finished", owner.status(id))
        }
    }

    @Test
    fun `if TMDB no longer has a Title, the Owner is told and gives it a name that stays`() {
        val films = Films(2)
        test(films) {
            var owner = client.owner()
            val (id, other) = owner.addFilms(2)
            films[1] = missing
            assertFalse("gone" in owner.get("/api/reel").bodyAsText())

            val refused = owner.refresh(id)
            assertEquals(HttpStatusCode.NotFound, refused.status)
            assertEquals("""{"problem":"not-found"}""", refused.bodyAsText())
            assertEquals("true", owner.title(id, "gone").toString())
            assertEquals("false", owner.title(other, "gone").toString())
            assertEquals(
                """{"titles":[{"id":$id,"name":"Film 1","hasPoster":false,"status":"want-to-watch","gone":true},""" +
                    """{"id":$other,"name":"Film 2","hasPoster":false,"status":"want-to-watch"}]}""",
                owner.get("/api/reel").bodyAsText(),
            )
            // What is known stays until it is too old, and TMDB is asked again only a week later.
            films.forget()
            films.clock.pass(WEEK - HOUR)
            assertFalse(films.asked.any { it.first == 1 })

            assertEquals(HttpStatusCode.NoContent, owner.rename(id, " Zoo ").status)
            owner = passUntilDeleted(films.clock)
            assertEquals("Zoo", owner.name(id))
            assertEquals(null, owner.title(id, "refreshedAt").takeUnless { it is JsonNull })
            assertEquals(listOf("Film 2", "Zoo"), client.visibleNames())

            // If TMDB has it again, the Owner's name stays until the Owner takes it back.
            films[1] = film("From TMDB")
            owner.refresh(id)
            assertEquals("Zoo", owner.name(id))
            assertEquals("false", owner.title(id, "gone").toString())
            assertEquals(HttpStatusCode.NoContent, owner.delete("/api/titles/$id/name").status)
            assertEquals("From TMDB", owner.name(id))
        }
    }

    @Test
    fun `a name of one's own needs letters, a Title and the Owner`() {
        val films = Films(1)
        test(films) {
            val owner = client.owner()
            val (id) = owner.addFilms(1)
            for (name in listOf("", "  ", "x".repeat(201))) {
                val refused = owner.rename(id, name)
                assertEquals(HttpStatusCode.BadRequest, refused.status)
                assertEquals(setOf("name"), refused.errorFields())
            }
            assertEquals(HttpStatusCode.NotFound, owner.rename(99, "Name").status)
            assertEquals(HttpStatusCode.NotFound, owner.delete("/api/titles/99/name").status)
            val visitor = Owner(client, "made-up")
            assertEquals(HttpStatusCode.Unauthorized, visitor.rename(id, "Name").status)
            assertEquals(HttpStatusCode.Unauthorized, visitor.delete("/api/titles/$id/name").status)
            assertEquals("Film 1", owner.name(id))
        }
    }

    @Test
    fun `a Title without a name and its poster are hidden from Visitors, but not from the Owner`() {
        val films = Films(2)
        test(films) { file ->
            val (id, other) = client.owner().addFilms(2)
            films[1] = missing
            client.owner().refresh(id)
            val owner = passUntilDeleted(films.clock)
            change(file(), "INSERT INTO poster VALUES ($id, 'image/jpeg', x'FFD8FF00', ${films.clock.instant().epochSecond})")

            for (visitor in listOf(client.get("/api/reel"), Owner(client, "made-up").get("/api/reel"))) {
                assertEquals("""{"titles":[{"id":$other,"name":"Film 2","hasPoster":false}]}""", visitor.bodyAsText())
            }
            assertEquals(HttpStatusCode.NotFound, client.get("/api/titles/$id/poster").status)
            assertEquals(HttpStatusCode.OK, owner.get("/api/titles/$id/poster").status)
            assertEquals(
                """{"id":$id,"name":null,"hasPoster":true,"status":"want-to-watch","gone":true}""",
                owner.get("/api/reel").json().getValue("titles").jsonArray.first().toString(),
            )

            owner.rename(id, "Named")
            assertEquals(listOf("Film 2", "Named"), client.visibleNames())
            assertEquals(HttpStatusCode.OK, client.get("/api/titles/$id/poster").status)
        }
    }

    @Test
    fun `a refresh does not bring back a Title that was removed meanwhile`() {
        val films = Films(0)
        test(films) { file ->
            val owner = client.owner()
            val (asked, go) = List(2) { CompletableDeferred<Unit>() }
            films.fake.answers["/3/tv/1"] = seriesAnswer("1:2020-01-01")
            val id = owner.add("series", 1).id()
            val later = seriesAnswer("1:2020-01-01:2020-01-01")
            films.fake.answers["/3/tv/1"] = { asked.complete(Unit); go.await(); later(it) }

            coroutineScope {
                val refreshing = async { owner.refresh(id) }
                asked.await()
                owner.delete("/api/titles/$id")
                go.complete(Unit)
                refreshing.await()
            }
            assertEquals(listOf("0 0 0"), rows(file(), "SELECT (SELECT count(*) FROM title), (SELECT count(*) FROM season), (SELECT count(*) FROM episode)"))
        }
    }

    @Test
    fun `the same Title is never refreshed twice at a time, also not by the Owner and the app`() {
        val films = Films(1)
        test(films) {
            val owner = client.owner()
            val (id) = owner.addFilms(1)
            val running = AtomicInteger()
            val most = AtomicInteger()
            films[1] = {
                most.accumulateAndGet(running.incrementAndGet(), ::maxOf)
                kotlinx.coroutines.delay(20)
                running.decrementAndGet()
                film("Film")(it)
            }
            coroutineScope {
                val app = async { films.clock.passAtOnce(WEEK) }
                val byOwner = List(5) { async { owner.refresh(id).status } }
                assertEquals(List(5) { HttpStatusCode.OK }, byOwner.awaitAll())
                app.await()
            }
            assertEquals(1, most.get())
        }
    }

    @Test
    fun `the refreshing goes on whatever happens`() {
        val films = Films(2)
        test(films) { file ->
            val owner = client.owner()
            val (first, second) = owner.addFilms(2)
            for (number in 1..2) films[number] = film("New $number")
            // Storing the first one fails, and later reading any of them does.
            change(file(), "CREATE TRIGGER odd BEFORE UPDATE OF name ON title WHEN NEW.id = $first BEGIN SELECT RAISE(ABORT, 'odd'); END")
            films.clock.passAtOnce(WEEK)
            films.clock.pass(HOUR)
            assertEquals(listOf("Film 1", "New 2"), listOf(first, second).map { owner.name(it) })

            change(file(), "DROP TRIGGER odd")
            change(file(), "ALTER TABLE title RENAME COLUMN retry_at TO lost")
            films.clock.pass(DAY)
            change(file(), "ALTER TABLE title RENAME COLUMN lost TO retry_at")
            films.clock.pass(HOUR.multipliedBy(2))
            assertEquals("New 1", owner.name(first))
        }
    }

    @Test
    fun `the moments of the week lie apart`() {
        val added = LocalDate.of(2026, 1, 1).atStartOfDay().toInstant(java.time.ZoneOffset.UTC)
        val random = Random(1)
        val due = List(700) { RefreshState(random.nextInt(1, Int.MAX_VALUE).toLong(), added, null).dueAt() }
        assertTrue(due.all { it > added && it <= added + WEEK })
        val perDay = due.groupingBy { Duration.between(added, it).toDays() }.eachCount()
        assertTrue((0L..6L).all { (perDay[it] ?: 0) in 70..130 }, "$perDay")
    }
}

fun change(file: String, sql: String) {
    DriverManager.getConnection("jdbc:sqlite:$file").use {
        it.createStatement().execute("PRAGMA busy_timeout = 5000")
        it.createStatement().execute(sql)
    }
}
