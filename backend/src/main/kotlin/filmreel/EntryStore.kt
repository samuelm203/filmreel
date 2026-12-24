package filmreel

import org.jetbrains.exposed.v1.jdbc.Database
import java.time.Clock

/** A Viewing that was finished before it was recorded. */
data class PastViewing(val finishedOn: FinishDate, val lastSeason: Int?, val rating: Int?)

/** One of many Titles that are added in a row. */
data class Entry(
    val tmdbId: TmdbId,
    /** Without it, the Title becomes Want to Watch. */
    val viewing: PastViewing?,
    /** Whether the Owner knows that the Title is on the reel, and so wants another Viewing of it. */
    val isRepeat: Boolean,
    /** What tells this entry from another one with the same content. */
    val key: String?,
)

/** What came of saving an [Entry]. */
sealed interface EntryResult {
    data class Saved(val titleId: Long) : EntryResult

    /** It was saved before. The Title may be gone by now. */
    data class SavedBefore(val titleId: Long?) : EntryResult

    /** The Title is on the reel, and either the Owner does not know or the entry has no Viewing to add to it. */
    data class Present(val titleId: Long) : EntryResult

    /** The Title is not on the reel, so what TMDB knows about it is needed. */
    data object Unknown : EntryResult

    /** What is wrong with the Viewing, by field. */
    data class Invalid(val problems: Map<String, String>) : EntryResult
}

class EntryStore(private val database: Database, private val clock: Clock) {
    /**
     * Adds the Title, if it is not on the reel yet, together with its Viewing. Both are saved or neither is, so a failed
     * entry can simply be sent again.
     */
    suspend fun save(entry: Entry, fetched: TmdbTitle? = null): EntryResult = database.query {
        val present = titleIdOf(entry.tmdbId)
        if (isSaved(entry.key)) return@query EntryResult.SavedBefore(present)
        if (present != null && !(entry.isRepeat && entry.viewing != null)) return@query EntryResult.Present(present)

        val titleId = present ?: insertTitle(entry.tmdbId, fetched ?: return@query EntryResult.Unknown, clock.instant())
        val recorded = entry.viewing?.let { recordViewing(titleWithId(titleId)!!, null, it.finishedOn, it.lastSeason, it.rating, latestDate(clock)) }
        if (recorded is ViewingChange.Invalid) {
            // Takes back the Title as well.
            rollback()
            return@query EntryResult.Invalid(recorded.problems)
        }
        rememberSaved(entry.key)
        EntryResult.Saved(titleId)
    }
}
