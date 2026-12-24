package filmreel

import io.ktor.client.request.get
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals

class ReelOrderTest {
    /** Adds the names in reverse and as series and films in turn, neither of which may matter. */
    private fun assertOrder(vararg expected: String) {
        val fake = FakeTmdb()
        filmreelTest(tmdb = fake.tmdb()) {
            val owner = client.owner()
            expected.withIndex().reversed().forEach { (number, name) ->
                fake.answers["/3/tv/$number"] = answer("""{"name":"$name","seasons":[]}""")
                fake.answers["/3/movie/$number"] = answer("""{"title":"$name"}""")
                owner.add(if (number % 2 == 0) "series" else "film", number)
            }
            assertEquals(
                expected.toList(),
                client.get("/api/reel").json().getValue("titles").jsonArray.map { it.jsonObject.getValue("name").jsonPrimitive.content },
            )
        }
    }

    @Test
    fun `English articles do not count`() = assertOrder("Emma", "The Good Place", "An Hour", "Industry", "A Quiet Place", "THE Wire")

    @Test
    fun `articles of other languages count`() = assertOrder("Das Boot", "Die Hard", "Emma", "La La Land")

    @Test
    fun `umlauts and case sort like their plain letters`() = assertOrder("Ab jetzt", "Ähnlichkeit", "animal Kingdom", "Zorro")

    @Test
    fun `a name that is just an article keeps its place`() = assertOrder("A", "Emma", "The")
}
