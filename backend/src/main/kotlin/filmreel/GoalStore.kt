package filmreel

import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.upsert
import java.time.LocalDate

/** A Yearly Goal: how many Viewings of series, or of films, the Owner wants to finish in one year. */
data class Goal(val year: Int, val kind: Kind, val viewings: Int) {
    /**
     * How many Viewings the Owner is ahead of an even pace, or behind it if negative. Null for any year but the current
     * one. Today is not over yet, so it does not count as gone.
     */
    fun ahead(finished: Int, today: LocalDate): Int? =
        if (year == today.year) finished - viewings * (today.dayOfYear - 1) / today.lengthOfYear() else null
}

private object GoalRows : Table("yearly_goal") {
    val year = integer("year")
    val kind = text("kind")
    val viewings = integer("viewings")
    override val primaryKey = PrimaryKey(year, kind)
}

class GoalStore(private val database: Database) {
    /** Newest first, and that for series before that for films. */
    suspend fun all(): List<Goal> = database.query {
        GoalRows.selectAll().map { row -> Goal(row[GoalRows.year], Kind.entries.first { it.key == row[GoalRows.kind] }, row[GoalRows.viewings]) }
    }.sortedWith(compareByDescending<Goal> { it.year }.thenBy { it.kind })

    /** Sets the goal of a year for its kind, or changes it. */
    suspend fun set(goal: Goal) {
        database.query {
            GoalRows.upsert {
                it[year] = goal.year
                it[kind] = goal.kind.key
                it[viewings] = goal.viewings
            }
        }
    }

    /** Returns whether there was such a goal. */
    suspend fun remove(year: Int, kind: Kind): Boolean = database.query {
        GoalRows.deleteWhere { (GoalRows.year eq year) and (GoalRows.kind eq kind.key) } > 0
    }
}
