package hub.server

import java.io.File

/**
 * Runs the Kotlin server on a computer against the repo's public/ folder,
 * to test it without an Android device:
 *
 *   ./gradlew :server:run --args="../../public"
 */
fun main(args: Array<String>) {
    val root = File(args.getOrElse(0) { "../../public" }).canonicalFile
    val port = args.getOrNull(1)?.toInt() ?: 8080
    val server = HubServer(
        files = { path -> File(root, path).takeIf { it.isFile && it.canonicalPath.startsWith(root.path) }?.readBytes() },
        preferredPort = port,
        publicHost = System.getenv("PUBLIC_HOST"),
        log = ::println,
        tls = Tls.context(File(System.getProperty("java.io.tmpdir"), "party-hub-tls.p12")),
    )
    server.start()
    Thread.currentThread().join()
}
