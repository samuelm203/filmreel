package filmreel

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Duration

/** Between two Titles. Even a series with many seasons takes only a few requests, so this stays far below what TMDB allows. */
private val BETWEEN_TITLES: Duration = Duration.ofSeconds(10)

/** When no Title is due, or when TMDB does not want to be asked at the moment. */
private val BETWEEN_ROUNDS: Duration = Duration.ofHours(1)

private val log = LoggerFactory.getLogger(RefreshJob::class.java)

/** Fetches Titles again, for the Owner and for the [RefreshJob]. */
class Refresher(private val titles: TitleStore, private val tmdb: Tmdb, private val clock: Clock) {
    // Titles share these locks, so there is no need to clean up after each. Two with the same one merely wait for each other.
    private val locks = List(16) { Mutex() }

    /** Returns null if there is no such Title, or if it is no longer due and [onlyIfDue] is set. */
    suspend fun refresh(titleId: Long, onlyIfDue: Boolean = false): TmdbAnswer<TmdbTitle>? =
        locks[Math.floorMod(titleId, locks.size)].withLock {
            if (onlyIfDue && titles.refreshStates().none { it.titleId == titleId && it.isDue(clock.instant()) }) return null
            val tmdbId = titles.tmdbId(titleId) ?: return null
            val answer = tmdb.title(tmdbId)
            // The Title may have been removed meanwhile. Then none of these does anything.
            when (answer) {
                is TmdbAnswer.Found -> titles.refresh(titleId, answer.value, clock.instant())
                is TmdbAnswer.Failed -> when (answer.problem) {
                    TmdbProblem.NOT_FOUND -> titles.markAsGone(titleId, retryAt = clock.instant() + ASK_AGAIN_AFTER)
                    TmdbProblem.NOT_SET_UP -> {} // nobody was asked
                    else -> titles.postpone(titleId, retryAt = clock.instant() + RETRY_AFTER)
                }
            }
            answer
        }
}

/** Keeps what comes from TMDB fresh, and deletes it before it gets too old. */
class RefreshJob(
    private val titles: TitleStore,
    private val refresher: Refresher,
    private val tmdb: Tmdb,
    private val clock: Clock,
    private val pause: suspend (Duration) -> Unit,
) {
    suspend fun run(): Nothing {
        while (true) pause(nextStep())
    }

    /** Does what is due now, but for one Title at most, so that many never make a burst. Returns how long to wait afterwards. */
    private suspend fun nextStep(): Duration = try {
        titles.deleteFetchedUntil(clock.instant() - KEPT_FOR)
        val due = if (tmdb.isSetUp) titles.refreshStates().mostDue(clock.instant()) else null
        if (due == null) BETWEEN_ROUNDS else refresh(due)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        log.error("Refreshing failed", e)
        BETWEEN_ROUNDS
    }

    private suspend fun refresh(titleId: Long): Duration {
        val answer = try {
            refresher.refresh(titleId, onlyIfDue = true)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            log.error("Refreshing title {} failed", titleId, e)
            // Otherwise it would stay the one most due, and no other would get its turn.
            titles.postpone(titleId, retryAt = clock.instant() + RETRY_AFTER)
            null
        }
        val problem = (answer as? TmdbAnswer.Failed)?.problem
        return if (problem == TmdbProblem.BUSY || problem == TmdbProblem.REFUSED) BETWEEN_ROUNDS else BETWEEN_TITLES
    }
}
