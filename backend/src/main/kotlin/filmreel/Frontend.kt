package filmreel

import io.ktor.http.CacheControl
import io.ktor.http.HttpStatusCode
import io.ktor.server.http.content.staticFiles
import io.ktor.server.request.path
import io.ktor.server.routing.Route
import java.nio.file.Path

/** The pages of the frontend besides the reel, as Pages.tsx lists them. */
private val pages = Regex("login|credits|statistics|years/[^/]+|titles/[^/]+|titles/new/many")

private val aYear = CacheControl.MaxAge(maxAgeSeconds = 31_536_000, visibility = CacheControl.Visibility.Public)

private object Immutable : CacheControl(null) {
    override fun toString() = "immutable"
}

/** The built frontend. It has pages of its own such as /login, so paths without a file load it too. */
fun Route.frontend(directory: Path) {
    val index = directory.resolve("index.html").toFile()
    val assets = directory.resolve("assets").toFile()
    staticFiles("/", directory.toFile()) {
        default("index.html")
        // The build puts a hash into the names of the assets, so what is in them never changes.
        cacheControl { file -> if (file.parentFile == assets) listOf(aYear, Immutable) else listOf(CacheControl.NoCache(null)) }
        modify { file, call ->
            val path = call.request.path().trim('/')
            // The frontend then says that there is no such page.
            if (file == index && path.isNotEmpty() && !pages.matches(path)) call.response.status(HttpStatusCode.NotFound)
        }
    }
}
