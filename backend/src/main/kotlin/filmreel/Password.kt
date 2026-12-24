package filmreel

import com.password4j.Argon2Function
import com.password4j.BadParametersException
import com.password4j.Password
import com.password4j.types.Argon2

// 19 MiB, 2 passes and 1 lane: the OWASP minimum for Argon2id, chosen to fit a small container.
private val argon2id = Argon2Function.getInstance(19_456, 2, 1, 32, Argon2.ID)

fun hashPassword(password: String): String =
    Password.hash(password).addRandomSalt(16).with(argon2id).result

fun isPasswordHash(hash: String): Boolean =
    hash.startsWith("\$argon2id\$") && try {
        Argon2Function.getInstanceFromHash(hash)
        true
    } catch (_: BadParametersException) {
        false
    }

fun passwordMatches(password: String, hash: String): Boolean =
    Password.check(password, hash).with(Argon2Function.getInstanceFromHash(hash))
