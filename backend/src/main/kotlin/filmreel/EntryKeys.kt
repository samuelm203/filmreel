package filmreel

import io.ktor.server.application.ApplicationCall
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.selectAll

private object EntryKeyRows : Table("entry_key") {
    val key = text("key")
    override val primaryKey = PrimaryKey(key)
}

/** The key that the page gives something it may have to send again, if it did. */
val ApplicationCall.entryKey: String? get() = request.headers["Entry-Key"]?.take(100)

/** Whether something with this key was saved before, even if it is gone by now. For use inside a store's transaction. */
fun isSaved(key: String?): Boolean =
    key != null && !EntryKeyRows.selectAll().where { EntryKeyRows.key eq key }.empty()

/** For use inside the transaction that saves what has this key. */
fun rememberSaved(key: String?) {
    if (key != null) EntryKeyRows.insert { it[EntryKeyRows.key] = key }
}
