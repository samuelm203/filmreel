package filmreel

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.JdbcTransaction
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.sqlite.SQLiteConfig
import org.sqlite.SQLiteDataSource
import java.nio.file.Path
import java.sql.SQLException
import kotlin.io.path.absolute
import kotlin.io.path.createDirectories

/** Opens the SQLite file, creating it if needed, and brings its schema up to date. */
fun openDatabase(file: Path): Database {
    file.absolute().parent.createDirectories()
    val settings = SQLiteConfig().apply {
        enforceForeignKeys(true)
        setJournalMode(SQLiteConfig.JournalMode.WAL)
        busyTimeout = 5_000
        // Transactions wait for each other from the start. SQLite would otherwise refuse, without waiting, a
        // transaction that reads first and then writes while another one is writing.
        transactionMode = SQLiteConfig.TransactionMode.IMMEDIATE
    }
    val source = SQLiteDataSource(settings).apply { url = "jdbc:sqlite:$file" }
    Flyway.configure().dataSource(source).load().migrate()
    return Database.connect(source)
}

suspend fun <T> Database.query(statement: JdbcTransaction.() -> T): T =
    withContext(Dispatchers.IO) { transaction(this@query, statement = statement) }

/** Whether the database can be read and written to right now. */
suspend fun Database.isUsable(): Boolean = try {
    // Reads the table rather than nothing at all, which would work with any file. A transaction starts by asking to write.
    query { exec("SELECT EXISTS (SELECT 1 FROM session)") }
    true
} catch (_: SQLException) {
    false
}
