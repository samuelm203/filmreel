package filmreel

import io.ktor.client.engine.java.Java
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationStopped
import io.ktor.server.application.install
import io.ktor.server.http.content.staticFiles
import io.ktor.server.plugins.bodylimit.RequestBodyLimit
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Clock
import java.time.Duration

fun Application.filmreel(
    config: Config,
    clock: Clock = Clock.systemUTC(),
    tmdb: Tmdb = Tmdb(Java.create(), config.tmdbToken),
    /** How the refreshing waits, so that a test can let weeks go by. */
    pause: suspend (Duration) -> Unit = { delay(it.toMillis()) },
) {
    monitor.subscribe(ApplicationStopped) { tmdb.close() }
    val database = openDatabase(config.database)
    val sessions = Sessions(database, clock, config.passwordHash)
    val titles = TitleStore(database)
    val viewings = ViewingStore(database, clock)
    val entries = EntryStore(database, clock)
    val posters = PosterStore(database)
    val goals = GoalStore(database)
    val refresher = Refresher(titles, tmdb, clock)
    // Ends together with the app.
    launch { RefreshJob(titles, refresher, tmdb, clock, pause).run() }

    install(securityHeaders(config.frontend))
    install(ContentNegotiation) { json() }
    install(RequestBodyLimit) { bodyLimit { 1024 * 1024 } }

    routing {
        get("/health") {
            // Everyone may ask, so the answer does not say what is wrong.
            if (database.isUsable()) call.respondText("ok") else call.respond(HttpStatusCode.ServiceUnavailable)
        }

        route("/api") {
            install(ownerWrites(sessions))
            login(config, sessions, LoginLimit(clock))
            titles(titles, viewings, posters, tmdb, refresher, sessions, clock)
            viewings(titles, viewings, sessions, clock)
            statistics(titles, viewings, sessions)
            goals(goals, titles, viewings, sessions, clock)
            entries(entries, titles, tmdb, sessions, clock)
            posters(titles, posters, sessions)
            titleSearch(titles, tmdb, sessions)
            // Without this, the frontend below would answer unknown API paths.
            route("{...}") { handle { call.respond(HttpStatusCode.NotFound) } }
        }

        config.frontend?.let { directory ->
            // The frontend has its own routes such as /login, so unknown paths load it too.
            staticFiles("/", directory.toFile()) { default("index.html") }
        }
    }
}
