package filmreel

import java.time.LocalDate
import java.time.Month

/** With fewer stars, a Title is none of the favourites, even if no other has more. */
private const val STARS_OF_A_FAVOURITE = 4
private const val MOST_FAVOURITES = 3

/** A finished Stretch together with its Viewing and its Title. */
data class FinishedStretch(val title: Title, val viewing: Viewing, val stretch: Stretch) {
    val finishedOn get() = stretch.finishedOn!!
}

/** What was finished in a month, or on unknown days of the year if [month] is null. */
data class MonthInReview(val month: Month?, val stretches: List<FinishedStretch>)

/** A Title and how long it took in the year, as an estimate. */
data class TimedTitle(val title: Title, val minutes: Int)

/** What the finished Stretches of a year have to tell. Null or empty is what there is nothing to tell about. */
data class YearInReview(
    val favourites: List<FinishedStretch>,
    val longestFilm: TimedTitle?,
    val longestSeries: TimedTitle?,
    val busiestMonth: MonthInReview?,
    /** In the order of the calendar, without empty ones. */
    val months: List<MonthInReview>,
)

/** The years that have a review, newest first. That of the current year starts in December. */
fun yearsInReview(finished: Collection<FinishDate>, today: LocalDate): List<Int> =
    finished.map { it.year }.distinct()
        .filter { it < today.year || (it == today.year && today.month == Month.DECEMBER) }
        .sortedDescending()

/** The year to look back on around New Year, and null for the rest of the time. */
fun yearToLookBackOn(today: LocalDate): Int? = when (today.month) {
    Month.DECEMBER -> today.year
    Month.JANUARY -> today.year - 1
    else -> null
}

/** Looks back on the Stretches finished in one year. */
fun yearInReview(stretches: List<FinishedStretch>): YearInReview {
    val inOrder = stretches.sortedBy { it.finishedOn }
    val months = inOrder.groupBy { it.finishedOn.day?.month }
        .map { (month, ofMonth) -> MonthInReview(month, ofMonth) }
        .sortedWith(compareBy(nullsLast()) { it.month })
    return YearInReview(
        // A Rating is for a whole Viewing, so it counts in the year of its last Stretch.
        favourites = inOrder.reversed().filter { it.stretch == it.viewing.stretches.last() && (it.viewing.rating ?: 0) >= STARS_OF_A_FAVOURITE }
            // Keeps the order of equal ones.
            .sortedByDescending { it.viewing.rating }
            .distinctBy { it.title.id }
            .take(MOST_FAVOURITES),
        // Watching a film again does not make it longer.
        longestFilm = stretches.distinctBy { it.title.id }.longest(Kind.FILM),
        longestSeries = stretches.longest(Kind.SERIES),
        // Of equal ones the last.
        busiestMonth = months.filter { it.month != null && it.stretches.size > 1 }.reversed().maxByOrNull { it.stretches.size },
        months = months,
    )
}

/** Null unless there are others to compare it with. */
private fun List<FinishedStretch>.longest(kind: Kind): TimedTitle? =
    filter { it.title.tmdbId.kind == kind }.groupBy { it.title }
        .map { (title, ofTitle) -> TimedTitle(title, ofTitle.sumOf { title.minutesOf(it.stretch) }) }
        .filter { it.minutes > 0 }
        .takeIf { it.size > 1 }
        ?.maxBy { it.minutes }
