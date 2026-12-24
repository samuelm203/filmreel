package filmreel

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import java.time.LocalDate
import java.time.format.DateTimeParseException

// TMDB may leave out a field or change its type, which should cost that field and not the whole answer.

fun JsonObject.objectAt(name: String): JsonObject? = this[name] as? JsonObject

fun JsonObject.objectsAt(name: String): List<JsonObject> = (this[name] as? JsonArray).orEmpty().filterIsInstance<JsonObject>()

/** Null also if the text is blank. */
fun JsonObject.textAt(name: String): String? = (this[name] as? JsonPrimitive)?.contentOrNull?.trim()?.ifEmpty { null }

fun JsonObject.numberAt(name: String): Int? = (this[name] as? JsonPrimitive)?.intOrNull

fun JsonObject.dateAt(name: String): LocalDate? = try {
    textAt(name)?.let(LocalDate::parse)
} catch (_: DateTimeParseException) {
    null
}
