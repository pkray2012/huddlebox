import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("org.jetbrains.kotlin.jvm")
    application
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    implementation("com.google.zxing:core:3.5.3")
    testImplementation(kotlin("test"))
}

application {
    mainClass.set("hub.server.DevMainKt")
}

tasks.named<JavaExec>("run") {
    workingDir = projectDir
}

tasks.test { useJUnitPlatform() }
