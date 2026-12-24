package filmreel

import io.ktor.client.engine.mock.MockEngine
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeout
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import kotlin.time.Duration.Companion.seconds

const val PASSWORD = "correct horse battery staple"

private val passwordHash = hashPassword(PASSWORD)

class TestClock(@Volatile private var now: Instant = Instant.parse("2026-01-01T12:00:00Z")) : Clock() {
    override fun instant() = now
    override fun getZone() = ZoneOffset.UTC
    override fun withZone(zone: java.time.ZoneId) = this
    fun advance(by: Duration) { now += by }

    /** Whether something waits in [pause] until this time; null while nothing does. */
    private val waitingUntil = MutableStateFlow<Instant?>(null)
    private val wake = Channel<Unit>(Channel.RENDEZVOUS)

    /** Stands in for a real pause, which lasts until [pass] or [passAtOnce] has let the time go by. */
    suspend fun pause(duration: Duration) {
        waitingUntil.value = now + duration
        wake.receive()
    }

    /** Lets time go by. Returns once everything due meanwhile has been done, each at its time. */
    suspend fun pass(by: Duration) {
        val end = now + by
        while (untilPause() <= end) wakeAt(waitingUntil.value!!)
        now = end
    }

    /** As [pass], but as if the app had not been running in between. */
    suspend fun passAtOnce(by: Duration) {
        untilPause()
        wakeAt(now + by)
        untilPause()
    }

    private suspend fun untilPause(): Instant = withTimeout(10.seconds) { waitingUntil.filterNotNull().first() }

    private suspend fun wakeAt(time: Instant) {
        now = time
        waitingUntil.value = null
        wake.send(Unit)
    }
}

fun testConfig(directory: Path) = Config(
    database = directory.resolve("data/filmreel.db"),
    passwordHash = passwordHash,
)

/** Runs the real app against a temporary SQLite database. */
fun filmreelTest(
    clock: TestClock = TestClock(),
    tmdb: Tmdb = Tmdb(MockEngine { error("This test has no TMDB.") }, token = null),
    configure: Config.(Path) -> Config = { this },
    block: suspend ApplicationTestBuilder.() -> Unit,
) {
    val directory = Files.createTempDirectory("filmreel")
    try {
        testApplication {
            application { filmreel(testConfig(directory).configure(directory), clock, tmdb, clock::pause) }
            block()
        }
    } finally {
        directory.toFile().deleteRecursively()
    }
}
