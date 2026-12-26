package filmreel

import io.ktor.client.HttpClient
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals

private const val IP = "X-Real-IP"

private suspend fun HttpClient.failLogins(times: Int, ip: String) =
    repeat(times) { assertEquals(HttpStatusCode.Unauthorized, login("wrong", IP to ip).status) }

class LoginLimitTest {
    private val clock = TestClock()

    private fun behindProxy(block: suspend io.ktor.server.testing.ApplicationTestBuilder.() -> Unit) =
        filmreelTest(clock, configure = { copy(clientIpHeader = IP) }, block = block)

    @Test
    fun `after 5 failures even the right password is refused for 15 minutes`() = behindProxy {
        client.failLogins(5, "192.0.2.1")

        val blocked = client.login(PASSWORD, IP to "192.0.2.1")
        assertEquals(HttpStatusCode.TooManyRequests, blocked.status)
        assertEquals("900", blocked.headers[HttpHeaders.RetryAfter])

        clock.advance(Duration.ofMinutes(15))
        assertEquals(HttpStatusCode.NoContent, client.login(PASSWORD, IP to "192.0.2.1").status)
    }

    @Test
    fun `another address is not affected`() = behindProxy {
        client.failLogins(5, "192.0.2.1")

        assertEquals(HttpStatusCode.NoContent, client.login(PASSWORD, IP to "192.0.2.2").status)
    }

    @Test
    fun `the addresses of one IPv6 network count together`() = behindProxy {
        listOf("2001:db8:1:2::1", "2001:DB8:1:2::2", "2001:0db8:0001:0002:0:0:0:3", "2001:db8:1:2:a:b:c:d", "2001:db8:1:2:ffff::")
            .forEach { client.failLogins(1, it) }

        assertEquals(HttpStatusCode.TooManyRequests, client.login(PASSWORD, IP to "2001:db8:1:2::9").status)
        assertEquals(HttpStatusCode.NoContent, client.login(PASSWORD, IP to "2001:db8:1:3::1").status)
    }

    @Test
    fun `an IPv4 address counts for itself, also when written as IPv6`() = behindProxy {
        client.failLogins(5, "::ffff:192.0.2.1")

        assertEquals(HttpStatusCode.TooManyRequests, client.login(PASSWORD, IP to "192.0.2.1").status)
        assertEquals(HttpStatusCode.NoContent, client.login(PASSWORD, IP to "::ffff:192.0.2.2").status)
    }

    @Test
    fun `an address that cannot be read counts for itself`() = behindProxy {
        client.failLogins(5, "not:an:address")

        assertEquals(HttpStatusCode.TooManyRequests, client.login(PASSWORD, IP to "not:an:address").status)
        assertEquals(HttpStatusCode.NoContent, client.login(PASSWORD, IP to "another:one").status)
    }

    @Test
    fun `a successful login clears earlier failures`() = behindProxy {
        client.failLogins(4, "192.0.2.1")
        client.login(PASSWORD, IP to "192.0.2.1")

        client.failLogins(4, "192.0.2.1")
        assertEquals(HttpStatusCode.NoContent, client.login(PASSWORD, IP to "192.0.2.1").status)
    }

    @Test
    fun `parallel attempts do not get around the limit`() = behindProxy {
        val statuses = coroutineScope {
            List(12) { async { client.login("wrong", IP to "192.0.2.1").status } }.awaitAll()
        }

        assertEquals(5, statuses.count { it == HttpStatusCode.Unauthorized })
        assertEquals(7, statuses.count { it == HttpStatusCode.TooManyRequests })
    }

    @Test
    fun `addresses a client puts in front of the proxy's own are ignored`() = behindProxy {
        repeat(5) { client.login("wrong", IP to "198.51.100.$it, 192.0.2.1") }

        assertEquals(HttpStatusCode.TooManyRequests, client.login(PASSWORD, IP to "192.0.2.1").status)
    }

    @Test
    fun `the header is ignored without a configured proxy`() = filmreelTest(clock) {
        repeat(5) { client.login("wrong", IP to "192.0.2.$it") }

        assertEquals(HttpStatusCode.TooManyRequests, client.login(PASSWORD, IP to "192.0.2.9").status)
    }
}
