package filmreel

import java.net.Inet6Address
import java.net.InetAddress
import java.net.UnknownHostException
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Slows down password guessing: an address gets [ATTEMPTS] tries, then has to wait until [WINDOW]
 * after its first one. The addresses of one IPv6 network count together. Kept in memory, so a restart resets it.
 */
class LoginLimit(private val clock: Clock) {
    private class Tries(val since: Instant, var count: Int = 0)

    private val tries = HashMap<String, Tries>()

    /**
     * Counts an attempt before its password is checked, so parallel attempts cannot slip through.
     * Returns null if it may go ahead, or how long to wait.
     */
    @Synchronized
    fun attempt(address: String): Duration? {
        val now = clock.instant()
        tries.values.removeIf { it.since + WINDOW <= now }
        val current = tries.getOrPut(networkOf(address)) { Tries(since = now) }
        if (current.count >= ATTEMPTS) return Duration.between(now, current.since + WINDOW)
        current.count++
        return null
    }

    @Synchronized
    fun clear(address: String) {
        tries.remove(networkOf(address))
    }

    companion object {
        const val ATTEMPTS = 5
        val WINDOW: Duration = Duration.ofMinutes(15)
    }
}

/**
 * What the addresses of one connection have in common. With IPv6 a home has many of them, which only share the first
 * half. An IPv4 address stands for itself, however it is written.
 */
private fun networkOf(address: String): String {
    // Without a colon it may be a name, which Java would look up.
    if (':' !in address) return address
    val parsed = try {
        InetAddress.getByName(address.substringBefore('%'))
    } catch (_: UnknownHostException) {
        return address
    }
    return if (parsed is Inet6Address) parsed.address.take(8).toByteArray().toHexString() else parsed.hostAddress
}
