package filmreel

import kotlin.math.roundToInt

data class YearTotals(
    val year: Int,
    val series: Int,
    val films: Int,
    /** Estimated, of what is known. */
    val minutes: Int,
    /** Whether [minutes] lacks something, because a runtime or the seasons watched are unknown. */
    val isIncomplete: Boolean,
)

data class Statistics(
    /** Newest first; only years in which something was finished. */
    val years: List<YearTotals>,
    /** How many finished Titles are left out of the minutes altogether. */
    val leftOut: Int,
    /** How many finished Titles are in the minutes with only a part of what was watched. */
    val partlyLeftOut: Int,
)

/** What is known about how long a Stretch took. */
private data class Estimate(val year: Int, val minutes: Int, val isComplete: Boolean)

/** A Viewing counts in the year it was first finished. Going on with New Seasons does not count it again. */
fun List<Viewing>.finishedByYear(): Map<Int, Int> =
    mapNotNull { it.stretches.first().finishedOn?.year }.groupingBy { it }.eachCount()

/** Worked out from the current runtimes each time, so the minutes of past years may change with what TMDB knows. */
fun statistics(titles: List<Title>, viewingsByTitle: Map<Long, List<Viewing>>): Statistics {
    fun finished(kind: Kind) =
        titles.filter { it.tmdbId.kind == kind }.flatMap { viewingsByTitle[it.id].orEmpty() }.finishedByYear()
    val series = finished(Kind.SERIES)
    val films = finished(Kind.FILM)

    val byTitle = titles.map { title -> viewingsByTitle[title.id].orEmpty().flatMap { it.stretches }.mapNotNull { title.estimate(it) } }
    // Every finished Stretch has an estimate, so these are all years in which a Viewing was finished as well.
    val years = byTitle.flatten().groupBy { it.year }.map { (year, ofYear) ->
        YearTotals(year, series[year] ?: 0, films[year] ?: 0, ofYear.sumOf { it.minutes }, ofYear.any { !it.isComplete })
    }
    val (leftOut, partly) = byTitle.filter { ofTitle -> ofTitle.any { !it.isComplete } }.partition { ofTitle -> ofTitle.all { it.minutes == 0 } }
    return Statistics(years.sortedByDescending { it.year }, leftOut.size, partly.size)
}

/** How long the Stretch took, as far as that is known. */
fun Title.minutesOf(stretch: Stretch): Int = estimate(stretch)?.minutes ?: 0

/** Null while the Stretch is in progress. */
private fun Title.estimate(stretch: Stretch): Estimate? {
    val year = stretch.finishedOn?.year ?: return null
    if (tmdbId.kind == Kind.FILM) return Estimate(year, details.runtime ?: 0, details.runtime != null)
    // Without a last season nobody knows what was watched, and what TMDB knew of the seasons may have been deleted.
    if (stretch.firstSeason == null || stretch.lastSeason == null) return Estimate(year, 0, isComplete = false)
    val average = details.seasons.flatMap { it.episodes }.averageRuntime()
    val seasons = (stretch.firstSeason..stretch.lastSeason).map { number ->
        details.seasons.find { it.number == number }?.minutes(average)
    }
    return Estimate(year, seasons.sumOf { it ?: 0.0 }.roundToInt(), seasons.none { it == null })
}

/** An episode without a runtime counts with the average of its season, or else of the series. Null if there is nothing to go by. */
private fun Season.minutes(averageOfSeries: Double?): Double? {
    val average = episodes.averageRuntime() ?: averageOfSeries
    if (average == null || episodes.isEmpty()) return null
    return episodes.sumOf { it.runtime?.toDouble() ?: average }
}

private fun List<Episode>.averageRuntime(): Double? = mapNotNull { it.runtime }.ifEmpty { null }?.average()
