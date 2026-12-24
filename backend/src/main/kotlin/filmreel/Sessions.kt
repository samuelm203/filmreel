package filmreel

import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.greater
import org.jetbrains.exposed.v1.core.lessEq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.util.Base64

private object SessionRows : Table("session") {
    val tokenHash = text("token_hash")
    val expiresAt = long("expires_at")
    override val primaryKey = PrimaryKey(tokenHash)
}

/** The Owner's logins, kept in the database so that they survive a restart. */
class Sessions(private val database: Database, private val clock: Clock) {
    private val random = SecureRandom()

    /** Starts a session and returns its token, which is not stored anywhere. */
    suspend fun start(): String {
        val token = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(random::nextBytes))
        val now = clock.instant()
        database.query {
            SessionRows.deleteWhere { expiresAt lessEq now.epochSecond }
            SessionRows.insert {
                it[tokenHash] = sha256(token)
                it[expiresAt] = now.plus(LIFETIME).epochSecond
            }
        }
        return token
    }

    suspend fun isValid(token: String): Boolean = database.query {
        !SessionRows.selectAll()
            .where { (SessionRows.tokenHash eq sha256(token)) and (SessionRows.expiresAt greater clock.instant().epochSecond) }
            .empty()
    }

    suspend fun end(token: String) {
        database.query { SessionRows.deleteWhere { tokenHash eq sha256(token) } }
    }

    companion object {
        val LIFETIME: Duration = Duration.ofDays(30)
    }
}

private fun sha256(token: String): String =
    MessageDigest.getInstance("SHA-256").digest(token.toByteArray()).toHexString()
