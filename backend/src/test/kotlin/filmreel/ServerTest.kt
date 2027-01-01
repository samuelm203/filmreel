package filmreel

import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.testApplication
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Base64
import kotlin.io.path.createDirectories
import kotlin.io.path.deleteIfExists
import kotlin.io.path.readText
import kotlin.io.path.writeText
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

class ServerTest {
    private fun withFrontend(directory: Path): Path = directory.resolve("frontend").also {
        it.resolve("assets").createDirectories().resolve("app.js").writeText("app")
        it.resolve("index.html").writeText("<title>filmreel</title>")
        directory.resolve("secret.txt").writeText("secret")
    }

    @Test
    fun `health check answers`() = filmreelTest {
        assertEquals(HttpStatusCode.OK, client.get("/health").status)
    }

    @Test
    fun `an unusable database makes the health check fail without saying why`() {
        lateinit var database: Path
        filmreelTest(configure = { also { database = it.database } }) {
            assertEquals("ok", client.get("/health").bodyAsText())
            database.resolveSibling("${database.fileName}-wal").deleteIfExists()
            database.resolveSibling("${database.fileName}-shm").deleteIfExists()
            database.writeText("This is not a database.".repeat(1000))

            val health = client.get("/health")

            assertEquals(HttpStatusCode.ServiceUnavailable, health.status)
            assertEquals("", health.bodyAsText())
        }
    }

    @Test
    fun `the browser may only run what belongs to the frontend`() =
        filmreelTest(configure = {
            val frontend = withFrontend(it)
            frontend.resolve("index.html").writeText("<script>first()</script><script src=\"/a.js\"></script><script>\nsecond()\n</script>")
            copy(frontend = frontend)
        }) {
            for (path in listOf("/", "/login", "/assets/app.js", "/api/session", "/api/nope")) {
                val headers = client.get(path).headers
                val scripts = headers["Content-Security-Policy"].orEmpty().split("; ").single { it.startsWith("script-src ") }
                assertContains(scripts, "'sha256-${sha256("first()")}'")
                assertContains(scripts, "'sha256-${sha256("\nsecond()\n")}'")
                assertFalse("'unsafe-inline'" in scripts)
                assertContains(headers["Content-Security-Policy"].orEmpty(), "frame-ancestors 'none'")
                assertEquals("max-age=31536000", headers["Strict-Transport-Security"])
                assertEquals(listOf("nosniff"), headers.getAll("X-Content-Type-Options"))
            }
        }

    private fun sha256(text: String) = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))

    @Test
    fun `the frontend is served, and its own routes load it too`() =
        filmreelTest(configure = { copy(frontend = withFrontend(it)) }) {
            assertEquals("app", client.get("/assets/app.js").bodyAsText())
            assertEquals("<title>filmreel</title>", client.get("/").bodyAsText())
            assertEquals("<title>filmreel</title>", client.get("/login").bodyAsText())
        }

    @Test
    fun `every page of the frontend is found, and no other`() =
        filmreelTest(configure = { copy(frontend = withFrontend(it)) }) {
            val listed = Regex("""<Route path="(/[^"]*)"""").findAll(Path.of("../frontend/src/pages/Pages.tsx").readText())
            val pages = listed.map { it.groupValues[1].replace(":id", "7") }.toList()
            assertContains(pages, "/login")
            for (page in pages) assertEquals(HttpStatusCode.OK, client.get(page).status, page)
            for (path in listOf("/nope", "/login/nope", "/assets/old.js")) {
                val answer = client.get(path)
                assertEquals(HttpStatusCode.NotFound, answer.status, path)
                assertEquals("<title>filmreel</title>", answer.bodyAsText())
                assertEquals("no-cache", answer.headers[HttpHeaders.CacheControl])
            }
        }

    @Test
    fun `browsers keep what has a hash in its name, and ask for the rest`() =
        filmreelTest(configure = { copy(frontend = withFrontend(it)) }) {
            assertEquals("max-age=31536000, public, immutable", client.get("/assets/app.js").headers[HttpHeaders.CacheControl])
            for (path in listOf("/", "/login")) assertEquals("no-cache", client.get(path).headers[HttpHeaders.CacheControl])
        }

    @Test
    fun `an unknown api path is not found instead of loading the frontend`() =
        filmreelTest(configure = { copy(frontend = withFrontend(it)) }) {
            assertEquals(HttpStatusCode.NotFound, client.get("/api/nope").status)
        }

    @Test
    fun `files outside the frontend stay private`() =
        filmreelTest(configure = { copy(frontend = withFrontend(it)) }) {
            assertFalse("secret" in client.get("/%2e%2e/secret.txt").bodyAsText())
        }

    @Test
    fun `a session survives a restart`() {
        val directory = Files.createTempDirectory("filmreel")
        try {
            lateinit var cookie: String
            testApplication {
                application { filmreel(testConfig(directory)) }
                cookie = client.login(PASSWORD).sessionCookie().value
            }
            testApplication {
                application { filmreel(testConfig(directory)) }
                val session = client.get("/api/session") { header(HttpHeaders.Cookie, "filmreel_session=$cookie") }
                assertEquals("""{"owner":true}""", session.bodyAsText())
            }
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun `changing the password logs out every device`() {
        val directory = Files.createTempDirectory("filmreel")
        try {
            lateinit var cookie: String
            testApplication {
                application { filmreel(testConfig(directory)) }
                cookie = client.login(PASSWORD).sessionCookie().value
            }
            testApplication {
                application { filmreel(testConfig(directory).copy(passwordHash = hashPassword("another password"))) }
                val before = client.get("/api/session") { header(HttpHeaders.Cookie, "filmreel_session=$cookie") }
                assertEquals("""{"owner":false}""", before.bodyAsText())
                val new = client.login("another password").sessionCookie().value
                val after = client.get("/api/session") { header(HttpHeaders.Cookie, "filmreel_session=$new") }
                assertEquals("""{"owner":true}""", after.bodyAsText())
            }
        } finally {
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun `starting without a password hash fails and says what to do`() {
        for (hash in listOf(null, "", "plain text", "\$argon2id\$broken")) {
            val env = listOfNotNull(hash?.let { "FILMREEL_PASSWORD_HASH" to it }).toMap()
            val error = assertFailsWith<IllegalArgumentException> { Config.from(env) }
            assertContains(error.message!!, "hash-password")
        }
    }
}
