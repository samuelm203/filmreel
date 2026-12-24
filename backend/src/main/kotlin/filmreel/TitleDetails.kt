package filmreel

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.LocalDate

@Serializable
enum class Kind {
    @SerialName("series") SERIES,
    @SerialName("film") FILM,
    ;

    /** As in the API and the database. */
    val key = name.lowercase()
}

/** What identifies a Title at TMDB. Its number alone does not, because a series and a film may share one. */
data class TmdbId(val kind: Kind, val number: Int)

/** What TMDB knows about a Title. */
data class TitleDetails(
    val name: String,
    val year: Int?,
    /** In the words of TMDB. */
    val status: String?,
    /** Minutes, of a film only. */
    val runtime: Int?,
    /** By number and without season 0, where TMDB keeps specials. */
    val seasons: List<Season>,
)

/** [airDate] is that of the first episode. */
data class Season(val number: Int, val airDate: LocalDate?, val episodes: List<Episode>)

data class Episode(val number: Int, val airDate: LocalDate?, val runtime: Int?)

private val endedStatuses = setOf("Ended", "Canceled")

/** Whether a series has more to come; null for a film or if TMDB does not say. */
fun TitleDetails.goesOn(kind: Kind): Boolean? = if (kind == Kind.SERIES) status?.let { it !in endedStatuses } else null
