package filmreel

import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.testApplication
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.createDirectories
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
    fun `the frontend is served, and its own routes load it too`() =
        filmreelTest(configure = { copy(frontend = withFrontend(it)) }) {
            assertEquals("app", client.get("/assets/app.js").bodyAsText())
            assertEquals("<title>filmreel</title>", client.get("/").bodyAsText())
            assertEquals("<title>filmreel</title>", client.get("/login").bodyAsText())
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
