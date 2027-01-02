package filmreel

import io.ktor.http.HttpStatusCode
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.serialization.Serializable
import java.time.Clock
import java.time.LocalDate

/** [current] is the one to point out around New Year. */
@Serializable
private data class YearsResponse(val years: List<Int>, val current: Int?)

@Serializable
private data class YearInReviewResponse(
    val year: Int,
    /** Whether the year is not over yet. */
    val soFar: Boolean,
    val series: Int,
    val films: Int,
    /** Estimated, and too few if [incomplete]. */
    val minutes: Int,
    val incomplete: Boolean,
    /** What the year before had; null if nothing, or while the year is not over. */
    val before: CountsResponse?,
    val goals: List<GoalInReview>,
    val favourites: List<TitleInReview>,
    val longestFilm: TimedTitleResponse?,
    val longestSeries: TimedTitleResponse?,
    val busiestMonth: BusiestMonthResponse?,
    val months: List<MonthResponse>,
)

@Serializable
private data class CountsResponse(val series: Int, val films: Int)

@Serializable
private data class GoalInReview(val kind: Kind, val viewings: Int)

/** The seasons are null for a film and if they are not known. */
@Serializable
private data class TitleInReview(
    val id: Long,
    val name: String?,
    val hasPoster: Boolean,
    val rating: Int?,
    val firstSeason: Int?,
    val lastSeason: Int?,
)

@Serializable
private data class TimedTitleResponse(val name: String?, val minutes: Int)

@Serializable
private data class BusiestMonthResponse(val month: Int, val titles: Int)

/** [month] is null for what was finished on an unknown day. */
@Serializable
private data class MonthResponse(val month: Int?, val titles: List<TitleInReview>)

fun Route.yearsInReview(
    titles: TitleStore,
    viewings: ViewingStore,
    posters: PosterStore,
    goals: GoalStore,
    sessions: Sessions,
    clock: Clock,
) {
    suspend fun finishDates() = viewings.byTitle().values.flatten().flatMap { it.stretches }.mapNotNull { it.finishedOn }

    get("/years") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val today = LocalDate.now(clock)
        val years = yearsInReview(finishDates(), today)
        call.respond(YearsResponse(years, yearToLookBackOn(today)?.takeIf { it in years }))
    }

    get("/years/{year}") {
        if (!call.isOwner(sessions)) return@get call.respond(HttpStatusCode.Unauthorized)
        val today = LocalDate.now(clock)
        val allTitles = titles.all()
        val byTitle = viewings.byTitle()
        val totals = statistics(allTitles, byTitle).years
        val year = call.parameters["year"]?.toIntOrNull()?.takeIf { it in yearsInReview(finishDates(), today) }
        val ofYear = totals.find { it.year == year } ?: return@get call.respond(HttpStatusCode.NotFound)

        val review = yearInReview(
            allTitles.flatMap { title ->
                byTitle[title.id].orEmpty().flatMap { viewing ->
                    viewing.stretches.filter { it.finishedOn?.year == year }.map { FinishedStretch(title, viewing, it) }
                }
            },
        )
        val withPoster = posters.titleIds()
        fun FinishedStretch.toResponse() =
            TitleInReview(title.id, title.name, title.id in withPoster, viewing.rating, stretch.firstSeason, stretch.lastSeason)
        fun TimedTitle.toResponse() = TimedTitleResponse(title.name, minutes)
        val isOver = ofYear.year < today.year
        call.respond(
            YearInReviewResponse(
                ofYear.year,
                soFar = !isOver,
                ofYear.series,
                ofYear.films,
                ofYear.minutes,
                ofYear.isIncomplete,
                before = totals.find { it.year == ofYear.year - 1 }?.takeIf { isOver }?.let { CountsResponse(it.series, it.films) },
                goals = goals.all().filter { it.year == year }.map { GoalInReview(it.kind, it.viewings) },
                favourites = review.favourites.map { it.toResponse() },
                longestFilm = review.longestFilm?.toResponse(),
                longestSeries = review.longestSeries?.toResponse(),
                busiestMonth = review.busiestMonth?.let { BusiestMonthResponse(it.month!!.value, it.stretches.size) },
                months = review.months.map { month -> MonthResponse(month.month?.value, month.stretches.map { it.toResponse() }) },
            ),
        )
    }
}
