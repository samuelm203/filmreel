package filmreel

import java.nio.file.Path
import kotlin.io.path.Path

data class Config(
    val database: Path,
    val passwordHash: String,
    val port: Int = 8080,
    /** Only send the session cookie over HTTPS. Turn off for local development only. */
    val secureCookie: Boolean = true,
    /** Header in which a trusted proxy passes on the client's address; null when there is no proxy. */
    val clientIpHeader: String? = null,
    /** Directory of the built frontend; null serves the API alone. */
    val frontend: Path? = null,
    /** API Read Access Token of TMDB. Without it, no Title can be searched or added. */
    val tmdbToken: String? = null,
) {
    init {
        require(isPasswordHash(passwordHash)) {
            "FILMREEL_PASSWORD_HASH must be an Argon2id hash. Create one with the hash-password command."
        }
    }

    companion object {
        fun from(env: Map<String, String>): Config {
            fun value(name: String) = env[name]?.takeIf { it.isNotBlank() }
            return Config(
                database = Path(value("FILMREEL_DATABASE") ?: "data/filmreel.db"),
                passwordHash = value("FILMREEL_PASSWORD_HASH").orEmpty(),
                port = (value("PORT") ?: "8080").let {
                    requireNotNull(it.toIntOrNull()) { "PORT must be a number, but is '$it'." }
                },
                secureCookie = (value("FILMREEL_SECURE_COOKIE") ?: "true").let {
                    requireNotNull(it.toBooleanStrictOrNull()) { "FILMREEL_SECURE_COOKIE must be true or false, but is '$it'." }
                },
                clientIpHeader = value("FILMREEL_CLIENT_IP_HEADER"),
                frontend = value("FILMREEL_FRONTEND")?.let(::Path),
                tmdbToken = value("FILMREEL_TMDB_TOKEN")?.trim(),
            )
        }
    }
}
