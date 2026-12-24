plugins {
    kotlin("jvm") version "2.5.0"
    kotlin("plugin.serialization") version "2.5.0"
    application
}

val ktor = "3.6.3"
val exposed = "1.6.2"

dependencies {
    implementation("io.ktor:ktor-server-netty:$ktor")
    implementation("io.ktor:ktor-server-content-negotiation:$ktor")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktor")
    implementation("io.ktor:ktor-server-body-limit:$ktor")
    implementation("io.ktor:ktor-client-java:$ktor")
    implementation("org.jetbrains.exposed:exposed-core:$exposed")
    implementation("org.jetbrains.exposed:exposed-jdbc:$exposed")
    implementation("org.flywaydb:flyway-core:13.15.0")
    implementation("org.xerial:sqlite-jdbc:3.55.0.0")
    implementation("com.password4j:password4j:1.8.4")
    runtimeOnly("ch.qos.logback:logback-classic:1.6.10")

    testImplementation(kotlin("test"))
    testImplementation("io.ktor:ktor-server-test-host:$ktor")
    testImplementation("io.ktor:ktor-client-mock:$ktor")
}

kotlin { jvmToolchain(21) }

application { mainClass = "filmreel.MainKt" }

tasks.test { useJUnitPlatform() }
