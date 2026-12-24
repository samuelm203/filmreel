package filmreel

import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Slows down password guessing: an address gets [ATTEMPTS] tries, then has to wait until [WINDOW]
 * after its first one. Kept in memory, so a restart resets it.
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
        val current = tries.getOrPut(address) { Tries(since = now) }
        if (current.count >= ATTEMPTS) return Duration.between(now, current.since + WINDOW)
        current.count++
        return null
    }

    @Synchronized
    fun clear(address: String) {
        tries.remove(address)
    }

    companion object {
        const val ATTEMPTS = 5
        val WINDOW: Duration = Duration.ofMinutes(15)
    }
}
