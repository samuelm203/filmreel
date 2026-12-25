package filmreel

import io.ktor.server.application.createApplicationPlugin
import io.ktor.server.response.header
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Base64
import kotlin.io.path.exists
import kotlin.io.path.readText

private val inlineScript = Regex("<script>(.*?)</script>", RegexOption.DOT_MATCHES_ALL)

/**
 * Tells the browser to load and run only what belongs to the [frontend], and never without HTTPS. Its inline scripts are
 * allowed by their hashes, which are taken from the page itself, so that they cannot get out of step.
 */
fun securityHeaders(frontend: Path?) = createApplicationPlugin("SecurityHeaders") {
    val page = frontend?.resolve("index.html")?.takeIf { it.exists() }?.readText().orEmpty()
    val scripts = inlineScript.findAll(page).joinToString("") { " 'sha256-${sha256(it.groupValues[1])}'" }
    val policy = listOf(
        "default-src 'self'",
        "script-src 'self'$scripts",
        // Dialogs add a style that keeps the page behind them from scrolling, and differs with the width of the scrollbar.
        "style-src 'self' 'unsafe-inline'",
        // The build puts small fonts right into the styles.
        "font-src 'self' data:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ).joinToString("; ")

    onCall { call ->
        call.response.header("Content-Security-Policy", policy)
        // Browsers ignore this without HTTPS, so it does not get in the way of local development.
        call.response.header("Strict-Transport-Security", "max-age=31536000")
        call.response.header("X-Content-Type-Options", "nosniff")
        call.response.header("Referrer-Policy", "same-origin")
        call.response.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    }
}

private fun sha256(text: String): String =
    Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))
