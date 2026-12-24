package filmreel

import java.time.Duration
import java.time.Instant

/** What decides when a Title is refreshed. */
data class RefreshState(
    val titleId: Long,
    /** Null if what TMDB knew has been deleted. */
    val fetchedAt: Instant?,
    /** Null if the last refresh worked. */
    val retryAt: Instant?,
)

/** TMDB forbids keeping its data for more than 6 months, see https://www.themoviedb.org/api-terms-of-use. */
val KEPT_FOR: Duration = Duration.ofDays(180)

/** How long to wait after a refresh that failed. */
val RETRY_AFTER: Duration = Duration.ofDays(1)

/** How long to wait before asking again for a Title that TMDB does not have. That is an answer and no failure. */
val ASK_AGAIN_AFTER: Duration = Duration.ofDays(7)

private val week: Long = Duration.ofDays(7).toSeconds()

/** Each Title has its own moment of the week, by its random id. This spreads them, even if all were added or caught up on in one day. */
fun RefreshState.dueAt(): Instant {
    if (retryAt != null) return retryAt
    if (fetchedAt == null) return Instant.EPOCH
    val moment = titleId % week
    val sinceMoment = Math.floorMod(fetchedAt.epochSecond - moment, week)
    return fetchedAt.plusSeconds(week - sinceMoment)
}

fun RefreshState.isDue(now: Instant) = dueAt() <= now

/** The Title that has been due the longest; null if none is due. */
fun List<RefreshState>.mostDue(now: Instant): Long? = filter { it.isDue(now) }.minByOrNull { it.dueAt() }?.titleId
