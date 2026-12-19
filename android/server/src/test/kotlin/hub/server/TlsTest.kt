package hub.server

import java.io.File
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TlsTest {
    @Test fun servesOverHttpsWithItsOwnCertificate() {
        val file = File.createTempFile("hub-tls", ".p12").apply { delete(); deleteOnExit() }
        Tls.context(file)
        assertTrue(file.isFile, "key store is saved")
        val again = file.readBytes()
        Tls.context(file) // loads, doesn't regenerate
        assertTrue(again.contentEquals(file.readBytes()))

        val server = HubServer(
            files = { if (it == "controller/index.html") "<p>hi</p>".toByteArray() else null },
            preferredPort = 18080, preferredSecurePort = 18443, publicHost = "10.0.0.2",
            tls = Tls.context(file),
        )
        server.start()
        try {
            assertTrue(server.securePort > 0)
            assertEquals("https://10.0.0.2:${server.securePort}/play", server.secureUrl())
            // A phone that accepted the self-signed certificate.
            val trustAll = arrayOf<TrustManager>(object : X509TrustManager {
                override fun checkClientTrusted(c: Array<X509Certificate>, a: String) {}
                override fun checkServerTrusted(c: Array<X509Certificate>, a: String) {}
                override fun getAcceptedIssuers() = arrayOf<X509Certificate>()
            })
            val client = SSLContext.getInstance("TLS").apply { init(null, trustAll, null) }
            fun get(path: String): String {
                (client.socketFactory.createSocket("127.0.0.1", server.securePort) as SSLSocket).use { s ->
                    s.outputStream.write("GET $path HTTP/1.1\r\nHost: x\r\n\r\n".toByteArray())
                    return s.inputStream.readBytes().toString(Charsets.UTF_8)
                }
            }
            assertTrue(get("/play").endsWith("<p>hi</p>"))
            assertTrue(get("/join.json").contains(""""secureUrl":"https://10.0.0.2:"""))
        } finally {
            server.stop()
        }
    }
}
