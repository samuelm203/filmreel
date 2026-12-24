package filmreel

import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import io.ktor.http.encodeURLParameter
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The Owner's view of the API. */
class Owner(private val client: HttpClient, private val session: String) {
    suspend fun get(path: String): HttpResponse = client.get(path) { json(null) }
    suspend fun post(path: String, body: String, key: String? = null): HttpResponse = client.post(path) {
        json(body)
        key?.let { header("Entry-Key", it) }
    }
    suspend fun put(path: String, body: String): HttpResponse = client.put(path) { json(body) }
    suspend fun delete(path: String): HttpResponse = client.delete(path) { json(null) }

    suspend fun search(text: String): HttpResponse = get("/api/search?q=${text.encodeURLParameter()}")
    suspend fun add(kind: String, tmdbId: Int): HttpResponse = post("/api/titles", """{"kind":"$kind","tmdbId":$tmdbId}""")

    private fun HttpRequestBuilder.json(body: String?) {
        header(HttpHeaders.Cookie, "filmreel_session=$session")
        body?.let { contentType(ContentType.Application.Json); setBody(it) }
    }
}

suspend fun HttpClient.owner() = Owner(this, login(PASSWORD).sessionCookie().value)

suspend fun HttpResponse.json(): JsonObject = Json.parseToJsonElement(bodyAsText()) as JsonObject
suspend fun HttpResponse.errorFields(): Set<String> = json().getValue("errors").jsonObject.keys
suspend fun HttpResponse.id(): Long = json().getValue("id").jsonPrimitive.content.toLong()
