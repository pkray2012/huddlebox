package hub.server

import java.io.BufferedInputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/** Where the web files (the contents of `public/`) come from: a folder, or the app's assets. */
fun interface Files {
    /** Bytes of the file at [path] (no leading slash, e.g. "tv/index.html"), or null if missing. */
    fun read(path: String): ByteArray?
}

/**
 * The hub's local server, built into the TV app.
 *
 * Serves the TV and phone pages, makes the join QR code, and relays messages
 * between phones and the TV page over WebSocket. Same behavior as
 * server/index.js, with no dependencies beyond ZXing for the QR code.
 */
class HubServer(
    private val files: Files,
    private val preferredPort: Int = 8080,
    maxPlayers: Int = 8,
    /** Address to put in the QR code instead of the detected one (for testing). */
    private val publicHost: String? = null,
    private val log: (String) -> Unit = {},
) {
    private val room = Room(maxPlayers.coerceIn(1, 8))
    private var serverSocket: ServerSocket? = null
    private var pool: ExecutorService? = null

    /** Port the server is listening on, once started. */
    var port: Int = -1
        private set

    /** Starts listening on [preferredPort], or the next free port. Returns the port. */
    @Synchronized
    fun start(): Int {
        if (serverSocket != null) return port
        var lastError: IOException? = null
        for (p in preferredPort until preferredPort + 20) {
            try {
                val ss = ServerSocket()
                ss.reuseAddress = true
                ss.bind(InetSocketAddress(p))
                serverSocket = ss
                port = p
                break
            } catch (e: IOException) {
                lastError = e
            }
        }
        val ss = serverSocket ?: throw lastError ?: IOException("No free port")
        val threads = Executors.newCachedThreadPool { r -> Thread(r, "hub-conn").apply { isDaemon = true } }
        pool = threads
        Thread({
            while (!ss.isClosed) {
                try {
                    val s = ss.accept()
                    threads.execute { handle(s) }
                } catch (_: SocketException) {
                    break // closed by stop()
                } catch (e: Exception) {
                    log("accept failed: $e")
                }
            }
        }, "hub-accept").apply { isDaemon = true; start() }
        log("Hub server on port $port, phones join at ${joinUrl()}")
        return port
    }

    @Synchronized
    fun stop() {
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
        pool?.shutdownNow()
        pool = null
    }

    /** Address phones open to join. Worked out per request, so it follows Wi-Fi changes. */
    fun joinUrl(): String = "http://${publicHost ?: Lan.address() ?: "localhost"}:$port/play"

    // ---- HTTP ------------------------------------------------------------------

    private fun handle(socket: Socket) {
        try {
            socket.tcpNoDelay = true // input is many tiny messages: send each at once
            socket.soTimeout = 15_000 // for reading the request; cleared for WebSockets
            val input = BufferedInputStream(socket.getInputStream())
            val request = readRequest(input) ?: return socket.close()
            if (request.headers["upgrade"]?.equals("websocket", ignoreCase = true) == true) {
                socket.soTimeout = 0
                upgrade(socket, input, request)
            } else {
                serve(socket, request)
            }
        } catch (_: Exception) {
            try { socket.close() } catch (_: Exception) {}
        }
    }

    private class Request(val method: String, val path: String, val query: String, val headers: Map<String, String>)

    private fun readRequest(input: InputStream): Request? {
        val lines = ArrayList<String>()
        val line = StringBuilder()
        var total = 0
        while (true) {
            val b = input.read()
            if (b < 0) return null
            if (++total > 16 * 1024) return null
            if (b == '\n'.code) {
                val l = line.toString().trimEnd('\r')
                if (l.isEmpty()) break
                lines.add(l)
                line.setLength(0)
            } else {
                line.append(b.toChar())
            }
        }
        val parts = lines.firstOrNull()?.split(' ') ?: return null
        if (parts.size < 2) return null
        val target = parts[1]
        val q = target.indexOf('?')
        val headers = HashMap<String, String>()
        for (l in lines.drop(1)) {
            val i = l.indexOf(':')
            if (i > 0) headers[l.substring(0, i).trim().lowercase()] = l.substring(i + 1).trim()
        }
        return Request(
            method = parts[0],
            path = if (q >= 0) target.substring(0, q) else target,
            query = if (q >= 0) target.substring(q + 1) else "",
            headers = headers,
        )
    }

    private fun serve(socket: Socket, req: Request) {
        if (req.method != "GET" && req.method != "HEAD") return respond(socket, req, 405, "text/plain", "Method not allowed".toByteArray())
        when (req.path) {
            "/join.json" -> return respond(socket, req, 200, MIME["json"]!!, """{"url":${Json.quote(joinUrl())}}""".toByteArray())
            "/qr.svg" -> return respond(socket, req, 200, MIME["svg"]!!, QrSvg.make(joinUrl()).toByteArray())
        }
        val path = when (req.path) {
            "/" -> "tv/index.html"
            "/play", "/play/" -> "controller/index.html"
            else -> safePath(req.path) ?: return respond(socket, req, 403, "text/plain", "Forbidden".toByteArray())
        }
        val body = files.read(path) ?: return respond(socket, req, 404, "text/plain", "Not found".toByteArray())
        respond(socket, req, 200, MIME[path.substringAfterLast('.', "")] ?: "application/octet-stream", body)
    }

    /** Turns a URL path into a file path, refusing anything that climbs out of the web folder. */
    private fun safePath(urlPath: String): String? {
        val decoded = try { java.net.URLDecoder.decode(urlPath.replace("+", "%2B"), "UTF-8") } catch (_: Exception) { return null }
        val parts = ArrayList<String>()
        for (seg in decoded.split('/')) {
            when (seg) {
                "", "." -> {}
                ".." -> return null
                else -> { if (seg.contains('\\') || seg.contains('\u0000')) return null; parts.add(seg) }
            }
        }
        return if (parts.isEmpty()) null else parts.joinToString("/")
    }

    private fun respond(socket: Socket, req: Request, status: Int, type: String, body: ByteArray) {
        val reason = when (status) { 200 -> "OK"; 403 -> "Forbidden"; 404 -> "Not Found"; 405 -> "Method Not Allowed"; else -> "Error" }
        val head = "HTTP/1.1 $status $reason\r\n" +
            "Content-Type: $type\r\n" +
            "Content-Length: ${body.size}\r\n" +
            "Cache-Control: no-cache\r\n" +
            "Connection: close\r\n\r\n"
        socket.getOutputStream().use { out ->
            out.write(head.toByteArray(Charsets.US_ASCII))
            if (req.method != "HEAD") out.write(body)
            out.flush()
        }
        socket.close()
    }

    // ---- WebSocket ---------------------------------------------------------------

    private fun upgrade(socket: Socket, input: InputStream, req: Request) {
        val key = req.headers["sec-websocket-key"] ?: return socket.close()
        val out = socket.getOutputStream()
        out.write((
            "HTTP/1.1 101 Switching Protocols\r\n" +
                "Upgrade: websocket\r\n" +
                "Connection: Upgrade\r\n" +
                "Sec-WebSocket-Accept: ${WebSocket.acceptKey(key)}\r\n\r\n"
            ).toByteArray(Charsets.US_ASCII))
        out.flush()

        val ws = WebSocket(socket, input)
        val role = req.query.split('&').firstOrNull { it.startsWith("role=") }?.substringAfter('=')
        if (role == "tv") {
            room.tvConnected(ws)
            ws.readLoop { room.tvMessage(ws, it) }
            room.tvClosed(ws)
        } else {
            val phone = room.Phone(ws)
            ws.readLoop { phone.message(it) }
            phone.closed()
        }
    }

    companion object {
        private val MIME = mapOf(
            "html" to "text/html; charset=utf-8",
            "js" to "text/javascript; charset=utf-8",
            "css" to "text/css; charset=utf-8",
            "svg" to "image/svg+xml",
            "png" to "image/png",
            "jpg" to "image/jpeg",
            "webp" to "image/webp",
            "json" to "application/json",
            "mp3" to "audio/mpeg",
            "ogg" to "audio/ogg",
            "wav" to "audio/wav",
            "woff2" to "font/woff2",
        )
    }
}
