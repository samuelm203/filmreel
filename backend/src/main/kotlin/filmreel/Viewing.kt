package filmreel

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.LocalDate

/** One pass through a Title. It is in progress while its last Stretch is. */
data class Viewing(
    val id: Long,
    val titleId: Long,
    /** In the order in which they were watched, never empty. */
    val stretches: List<Stretch>,
    /** Whole stars from 1 to 5. While in progress they are set aside, and [rating] is what counts. */
    val givenRating: Int? = null,
) {
    val finishedOn get() = stretches.last().finishedOn
    val isInProgress get() = finishedOn == null
    val rating get() = givenRating.takeUnless { isInProgress }

    /** Up to which season of a series this Viewing has got; 0 if that of none is known. */
    val lastSeasonCovered get() = stretches.mapNotNull { it.lastSeason }.maxOrNull() ?: 0

    /** Whether it was finished before and is now in progress again, with new seasons. */
    val isGoingOn get() = isInProgress && stretches.size > 1
}

/** A part of a Viewing watched without a break between seasons. Without a finish it is in progress. */
data class Stretch(
    /** Null only if the start of a finished Stretch is unknown. */
    val startedOn: LocalDate?,
    val finishedOn: FinishDate? = null,
    /** Null for a film. */
    val firstSeason: Int? = null,
    /** Null for a film, while in progress, and if no season of the series had started airing. */
    val lastSeason: Int? = null,
)

/** Status of a Title or, except for Want to Watch, of a Viewing. Derived rather than stored. */
@Serializable
enum class Status {
    @SerialName("want-to-watch") WANT_TO_WATCH,
    @SerialName("in-progress") IN_PROGRESS,
    @SerialName("finished") FINISHED,

    /** Of a series only: finished, but the series goes on. */
    @SerialName("waiting") WAITING,
}

fun Viewing.status() = if (isInProgress) Status.IN_PROGRESS else Status.FINISHED

/** Status of the [title] these Viewings belong to: one in progress counts before any finished ones. */
fun List<Viewing>.titleStatus(title: Title): Status = when {
    isEmpty() -> Status.WANT_TO_WATCH
    any { it.isInProgress } -> Status.IN_PROGRESS
    title.details.goesOn(title.tmdbId.kind) == true -> Status.WAITING
    else -> Status.FINISHED
}

/** The latest finished of these Viewings, given newest first. */
fun List<Viewing>.latestFinished() = firstOrNull { !it.isInProgress }

/** The Rating a Title with these Viewings shows, given newest first. */
fun List<Viewing>.titleRating() = latestFinished()?.rating

/**
 * The seasons of a series that have started airing by [today] and come after those of the latest finished Viewing, given
 * newest first. There are none for a series that is in progress or was never finished.
 */
fun List<Viewing>.newSeasons(title: Title, today: LocalDate): List<Int> {
    val covered = if (any { it.isInProgress }) null else latestFinished()?.lastSeasonCovered
    val latest = title.details.seasons.latestStarted(today)
    if (covered == null || latest == null) return emptyList()
    return title.details.seasons.map { it.number }.filter { it in covered + 1..latest }
}

/** Of finished Viewings, the later is the one finished later or, if that is equal, added later. */
private val byFinish = compareBy<Viewing> { it.finishedOn }.thenBy { it.id }

/** The one in progress first, then the finished ones from the latest on. */
val newestFirst: Comparator<Viewing> = compareByDescending<Viewing> { it.isInProgress }.then(byFinish.reversed())
