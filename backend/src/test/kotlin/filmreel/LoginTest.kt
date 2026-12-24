package filmreel

import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.Cookie
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.http.setCookie
import io.ktor.server.response.respondText
import io.ktor.server.routing.post
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

suspend fun HttpClient.login(password: String, vararg headers: Pair<String, String>): HttpResponse =
    post("/api/login") {
        contentType(ContentType.Application.Json)
        headers.forEach { (name, value) -> header(name, value) }
        setBody("""{"password":"$password"}""")
    }

fun HttpResponse.sessionCookie(): Cookie = setCookie().single { it.name == "filmreel_session" }

private suspend fun HttpClient.isOwner(cookie: Cookie?): Boolean {
    val body = get("/api/session") { cookie?.let { header(HttpHeaders.Cookie, "filmreel_session=${it.value}") } }.bodyAsText()
    return when (body) {
        """{"owner":true}""" -> true
        """{"owner":false}""" -> false
        else -> error("Unexpected session: $body")
    }
}

private suspend fun HttpClient.logout(cookie: Cookie?) =
    post("/api/logout") { cookie?.let { header(HttpHeaders.Cookie, "filmreel_session=${it.value}") } }

class LoginTest {
    @Test
    fun `without a session you are a Visitor`() = filmreelTest {
        assertFalse(client.isOwner(null))
    }

    @Test
    fun `the right password makes you the Owner`() = filmreelTest {
        val response = client.login(PASSWORD)

        assertEquals(HttpStatusCode.NoContent, response.status)
        assertTrue(client.isOwner(response.sessionCookie()))
    }

    @Test
    fun `a wrong password is rejected without a session`() = filmreelTest {
        val response = client.login("wrong")

        assertEquals(HttpStatusCode.Unauthorized, response.status)
        assertTrue(response.setCookie().isEmpty())
    }

    @Test
    fun `an unreadable login request is rejected`() = filmreelTest {
        val response = client.post("/api/login") {
            contentType(ContentType.Application.Json)
            setBody("not json")
        }

        assertEquals(HttpStatusCode.BadRequest, response.status)
    }

    @Test
    fun `the session cookie is protected and lasts 30 days`() = filmreelTest {
        val cookie = client.login(PASSWORD).sessionCookie()

        assertTrue(cookie.httpOnly)
        assertTrue(cookie.secure)
        assertEquals("Strict", cookie.extensions["SameSite"])
        assertEquals("/", cookie.path)
        assertEquals(2_592_000, cookie.maxAge)
    }

    @Test
    fun `local development can use the cookie without HTTPS`() = filmreelTest(configure = { copy(secureCookie = false) }) {
        assertFalse(client.login(PASSWORD).sessionCookie().secure)
    }

    @Test
    fun `a session ends 30 days after login`() {
        val clock = TestClock()
        filmreelTest(clock) {
            val cookie = client.login(PASSWORD).sessionCookie()

            clock.advance(Duration.ofDays(30).minusSeconds(1))
            assertTrue(client.isOwner(cookie))
            clock.advance(Duration.ofSeconds(1))
            assertFalse(client.isOwner(cookie))
        }
    }

    @Test
    fun `logging out ends the session even for a copied cookie`() = filmreelTest {
        val cookie = client.login(PASSWORD).sessionCookie()

        val response = client.logout(cookie)

        assertEquals(HttpStatusCode.NoContent, response.status)
        assertEquals(0, assertNotNull(response.sessionCookie()).maxAge)
        assertFalse(client.isOwner(cookie))
    }

    @Test
    fun `logging out on one device keeps the other logged in`() = filmreelTest {
        val phone = client.login(PASSWORD).sessionCookie()
        val laptop = client.login(PASSWORD).sessionCookie()

        client.logout(phone)

        assertTrue(client.isOwner(laptop))
    }

    @Test
    fun `any writing route under api needs a session, however its path is spelled`() {
        var writes = 0
        filmreelTest {
            routing { route("/api") { post("/probe") { writes++; call.respondText("written") } } }
            val cookie = client.login(PASSWORD).sessionCookie()

            assertEquals(HttpStatusCode.Unauthorized, client.post("/api/probe").status)
            assertEquals(HttpStatusCode.Unauthorized, client.post("/%61pi/probe").status)
            assertEquals(HttpStatusCode.Unauthorized, client.logout(null).status)
            assertEquals(0, writes)

            val allowed = client.post("/api/probe") { header(HttpHeaders.Cookie, "filmreel_session=${cookie.value}") }
            assertEquals(HttpStatusCode.OK, allowed.status)
            assertEquals(1, writes)
        }
    }
}
