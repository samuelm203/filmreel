package filmreel

import java.time.Clock
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** When a Stretch was finished: on a known [day], or on an unknown day of the [year]. */
data class FinishDate private constructor(val year: Int, val day: LocalDate?) : Comparable<FinishDate> {
    constructor(day: LocalDate) : this(day.year, day)

    constructor(year: Int) : this(year, null)

    /** An unknown day counts as earlier than every known one of the same year. */
    override fun compareTo(other: FinishDate) = compareValuesBy(this, other, { it.year }, { it.day })

    /** Whether this was certainly after [date]. Nobody can tell the order of an unknown day and another one of the same year. */
    fun isAfter(date: FinishDate) = if (day != null && date.day != null) day > date.day else year > date.year

    /** An ISO date, or only its year. */
    override fun toString() = day?.toString() ?: year.toString()

    companion object {
        private val onlyYear = Regex("[0-9]{4}")

        /** Reads what [toString] writes. */
        fun parse(text: String) = if (onlyYear.matches(text)) FinishDate(text.toInt()) else FinishDate(LocalDate.parse(text))

        /** What is wrong with an entered text, or null if it is a date or a year. */
        fun problem(text: String?, clock: Clock): String? = when {
            text == null -> "Enter a date, or only a year."
            // Every date has a dash.
            '-' !in text && !onlyYear.matches(text) -> "Enter a year with four digits."
            !onlyYear.matches(text) -> dateProblem(text, clock)
            text.toInt() < EARLIEST_DATE.year -> "Enter a year from ${EARLIEST_DATE.year} or later."
            text.toInt() > latestDate(clock).year -> "This year is in the future."
            else -> null
        }
    }
}

val EARLIEST_DATE: LocalDate = LocalDate.of(1900, 1, 1)

fun dateProblem(text: String?, clock: Clock): String? {
    if (text == null) return "Enter a date."
    val date = try {
        LocalDate.parse(text)
    } catch (_: DateTimeParseException) {
        return "Enter a valid date."
    }
    return when {
        date < EARLIEST_DATE -> "Enter a date from ${EARLIEST_DATE.year} or later."
        date > latestDate(clock) -> "This date is in the future."
        else -> null
    }
}

/** The Owner's day may be ahead of the server's, but by no more than one. */
fun latestDate(clock: Clock): LocalDate = LocalDate.now(clock).plusDays(1)
