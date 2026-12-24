package filmreel

import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.lessEq
import org.jetbrains.exposed.v1.core.statements.api.ExposedBlob
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import java.time.Instant

private object PosterRows : Table("poster") {
    val titleId = long("title_id")
    val type = text("type")
    val image = blob("image")
    val fetchedAt = long("fetched_at")
    override val primaryKey = PrimaryKey(titleId)
}

class PosterStore(private val database: Database) {
    /** The Titles that have a poster, found without reading the images. */
    suspend fun titleIds(): Set<Long> = database.query {
        PosterRows.select(PosterRows.titleId).map { it[PosterRows.titleId] }.toSet()
    }

    suspend fun has(titleId: Long): Boolean = database.query {
        !PosterRows.select(PosterRows.titleId).where { PosterRows.titleId eq titleId }.empty()
    }

    suspend fun find(titleId: Long): PosterImage? = database.query {
        PosterRows.selectAll().where { PosterRows.titleId eq titleId }.singleOrNull()
            ?.let { PosterImage(it[PosterRows.type], it[PosterRows.image].bytes) }
    }
}

/** For use inside another store's transaction. */
fun insertPoster(titleId: Long, poster: PosterImage, at: Instant) {
    PosterRows.insert {
        it[PosterRows.titleId] = titleId
        it[type] = poster.type
        it[image] = ExposedBlob(poster.bytes)
        it[fetchedAt] = at.epochSecond
    }
}

/** For use inside another store's transaction. */
fun deletePoster(titleId: Long) {
    PosterRows.deleteWhere { PosterRows.titleId eq titleId }
}

/** For use inside another store's transaction. */
fun deletePostersFetchedUntil(at: Instant) {
    PosterRows.deleteWhere { fetchedAt lessEq at.epochSecond }
}
