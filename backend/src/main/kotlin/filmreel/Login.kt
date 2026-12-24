package filmreel

import io.ktor.http.Cookie
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.createRouteScopedPlugin
import io.ktor.server.plugins.origin
import io.ktor.server.request.httpMethod
import io.ktor.server.request.path
import io.ktor.server.request.receive
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable

private const val COOKIE = "filmreel_session"
private const val LOGIN_PATH = "/api/login"

private val readingMethods = setOf(HttpMethod.Get, HttpMethod.Head, HttpMethod.Options)

// Each check takes 19 MiB, so only a few may run at once.
private val passwordChecks = Dispatchers.IO.limitedParallelism(2)

@Serializable
private data class LoginRequest(val password: String)

@Serializable
private data class SessionResponse(val owner: Boolean)

/**
 * Rejects every writing request without a session, except the login itself. It is installed on the
 * route rather than matched by path, so new routes are protected without doing anything.
 */
fun ownerWrites(sessions: Sessions) = createRouteScopedPlugin("OwnerWrites") {
    onCall { call ->
        val writes = call.request.httpMethod !in readingMethods && call.request.path() != LOGIN_PATH
        if (writes && !call.isOwner(sessions)) call.respond(HttpStatusCode.Unauthorized)
    }
}

suspend fun ApplicationCall.isOwner(sessions: Sessions): Boolean =
    request.cookies[COOKIE]?.let { sessions.isValid(it) } ?: false

fun Route.login(config: Config, sessions: Sessions, limit: LoginLimit) {
    get("/session") {
        call.respond(SessionResponse(owner = call.isOwner(sessions)))
    }

    post("/login") {
        val password = call.receive<LoginRequest>().password
        val address = call.clientAddress(config)
        limit.attempt(address)?.let { wait ->
            call.response.header(HttpHeaders.RetryAfter, wait.toSeconds().coerceAtLeast(1))
            return@post call.respond(HttpStatusCode.TooManyRequests)
        }
        if (!withContext(passwordChecks) { passwordMatches(password, config.passwordHash) }) {
            return@post call.respond(HttpStatusCode.Unauthorized)
        }
        limit.clear(address)
        call.setSessionCookie(sessions.start(), Sessions.LIFETIME.toSeconds().toInt(), config.secureCookie)
        call.respond(HttpStatusCode.NoContent)
    }

    post("/logout") {
        call.request.cookies[COOKIE]?.let { sessions.end(it) }
        call.setSessionCookie("", maxAge = 0, config.secureCookie)
        call.respond(HttpStatusCode.NoContent)
    }
}

/**
 * With several addresses in the header, only the last was added by the trusted proxy; the client can
 * make up the ones before it.
 */
private fun ApplicationCall.clientAddress(config: Config): String =
    config.clientIpHeader
        ?.let { request.headers.getAll(it)?.lastOrNull()?.substringAfterLast(',')?.trim() }
        ?: request.origin.remoteAddress

private fun ApplicationCall.setSessionCookie(value: String, maxAge: Int, secure: Boolean) {
    response.cookies.append(
        Cookie(COOKIE, value, maxAge = maxAge, path = "/", secure = secure, httpOnly = true, extensions = mapOf("SameSite" to "Strict")),
    )
}
