package filmreel

import java.text.Collator
import java.util.Locale

private val articles = setOf("the", "a", "an")

private val whitespace = Regex("\\s+")

/** Order of the names on the reel: as in a library, without a leading article and with umlauts next to their plain letters. */
fun reelOrder(): Comparator<String> = compareBy(Collator.getInstance(Locale.GERMAN)) { it.withoutArticle() }

/** Only English articles count, because TMDB is asked for English names. */
private fun String.withoutArticle(): String {
    val words = split(whitespace, limit = 2)
    return if (words.size == 2 && words[0].lowercase() in articles) words[1] else this
}
