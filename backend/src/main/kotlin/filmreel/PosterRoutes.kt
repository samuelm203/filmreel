package filmreel

import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondBytes
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import java.security.MessageDigest

/** The posters of Titles on the reel. Everyone may see them, except of a Title without a name, which only the Owner sees. */
fun Route.posters(titles: TitleStore, posters: PosterStore, sessions: Sessions) {
    get("/titles/{id}/poster") {
        val id = call.titleId()?.takeIf { titles.hasName(it) || call.isOwner(sessions) }
        val poster = id?.let { posters.find(it) } ?: return@get call.respond(HttpStatusCode.NotFound)
        val tag = "\"${MessageDigest.getInstance("SHA-256").digest(poster.bytes).toHexString()}\""
        call.response.header(HttpHeaders.ETag, tag)
        // The address names the Title and not the image, so a browser must ask whether its copy is still the right one.
        call.response.header(HttpHeaders.CacheControl, "public, no-cache")
        if (call.request.headers[HttpHeaders.IfNoneMatch] == tag) return@get call.respond(HttpStatusCode.NotModified)
        call.respondPoster(poster)
    }
}

suspend fun ApplicationCall.respondPoster(poster: PosterImage) {
    response.header("X-Content-Type-Options", "nosniff")
    respondBytes(poster.bytes, ContentType.parse(poster.type))
}
