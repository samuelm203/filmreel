package filmreel

import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import kotlin.system.exitProcess

fun main(args: Array<String>) {
    when (args.toList()) {
        emptyList<String>() -> serve()
        listOf("hash-password") -> printPasswordHash()
        else -> fail("Unknown arguments. Run without any to start the server, or with hash-password.")
    }
}

private fun serve() {
    val config = try {
        Config.from(System.getenv())
    } catch (e: IllegalArgumentException) {
        fail(e.message)
    }
    embeddedServer(Netty, port = config.port) { filmreel(config) }.start(wait = true)
}

private fun printPasswordHash() {
    val password = System.console()?.readPassword("Password: ")?.concatToString() ?: readlnOrNull()
    if (password.isNullOrBlank()) fail("The password must not be empty.")
    println(hashPassword(password))
}

private fun fail(message: String?): Nothing {
    System.err.println(message)
    exitProcess(1)
}
