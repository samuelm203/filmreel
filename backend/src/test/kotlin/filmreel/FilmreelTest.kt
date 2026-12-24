package filmreel

import io.ktor.client.engine.mock.MockEngine
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

const val PASSWORD = "correct horse battery staple"

private val passwordHash = hashPassword(PASSWORD)

class TestClock(private var now: Instant = Instant.parse("2026-01-01T12:00:00Z")) : Clock() {
    override fun instant() = now
    override fun getZone() = ZoneOffset.UTC
    override fun withZone(zone: java.time.ZoneId) = this
    fun advance(by: Duration) { now += by }
}

fun testConfig(directory: Path) = Config(
    database = directory.resolve("data/filmreel.db"),
    passwordHash = passwordHash,
)

/** Runs the real app against a temporary SQLite database. */
fun filmreelTest(
    clock: Clock = TestClock(),
    tmdb: Tmdb = Tmdb(MockEngine { error("This test has no TMDB.") }, token = null),
    configure: Config.(Path) -> Config = { this },
    block: suspend ApplicationTestBuilder.() -> Unit,
) {
    val directory = Files.createTempDirectory("filmreel")
    try {
        testApplication {
            application { filmreel(testConfig(directory).configure(directory), clock, tmdb) }
            block()
        }
    } finally {
        directory.toFile().deleteRecursively()
    }
}
