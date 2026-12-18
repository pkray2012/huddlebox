package hub.server

import java.io.EOFException
import java.io.InputStream
import java.io.OutputStream
import java.net.Socket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.LinkedBlockingQueue

/**
 * One WebSocket connection (RFC 6455), server side, text messages only.
 *
 * Reading happens on the connection's own thread. Writes go through a queue
 * drained by a second thread, so [send] never blocks: a phone that stops
 * reading (screen locked, Wi-Fi asleep) can't stall the room. If its queue
 * backs up, the connection is dropped and the phone reconnects later.
 */
internal class WebSocket(private val socket: Socket, private val input: InputStream) {
    private val out: OutputStream = socket.getOutputStream()
    private val queue = LinkedBlockingQueue<ByteArray>()
    @Volatile var isOpen = true
        private set
    @Volatile private var closing = false

    init {
        Thread({ writeLoop() }, "ws-writer").apply { isDaemon = true; start() }
    }

    /** Queues a text message. Returns false if the connection is gone. */
    fun send(text: String): Boolean {
        if (!isOpen || closing) return false
        if (queue.size > MAX_QUEUED) { closeSocket(); return false }
        queue.put(frame(OP_TEXT, text.toByteArray(Charsets.UTF_8)))
        return true
    }

    /** Closes with a code the browser sees in its `close` event (4000+ are ours). */
    fun close(code: Int = 1000, reason: String = "") {
        if (!isOpen || closing) return
        val r = reason.toByteArray(Charsets.UTF_8)
        val payload = ByteArray(2 + r.size)
        payload[0] = (code shr 8).toByte()
        payload[1] = code.toByte()
        r.copyInto(payload, 2)
        closing = true
        queue.put(frame(OP_CLOSE, payload)) // the writer closes the socket after sending it
    }

    private fun writeLoop() {
        try {
            while (isOpen) {
                val f = queue.take()
                if (f.isEmpty()) break // wake-up after closeSocket()
                out.write(f)
                // Send now rather than waiting for more data (low latency matters more than packets).
                if (queue.isEmpty()) out.flush()
                if (f[0].toInt() and 0x0f == OP_CLOSE) break
            }
        } catch (_: Exception) {
        } finally {
            closeSocket()
        }
    }

    /**
     * Reads messages until the connection ends, calling [onText] for each one.
     * Answers pings and close frames as the protocol requires.
     */
    fun readLoop(onText: (String) -> Unit) {
        val message = java.io.ByteArrayOutputStream()
        var messageOp = -1
        try {
            while (isOpen) {
                val b0 = readByte()
                val b1 = readByte()
                val fin = b0 and 0x80 != 0
                val op = b0 and 0x0f
                val masked = b1 and 0x80 != 0
                var len = (b1 and 0x7f).toLong()
                if (len == 126L) len = ((readByte() shl 8) or readByte()).toLong()
                else if (len == 127L) { len = 0; repeat(8) { len = (len shl 8) or readByte().toLong() } }
                if (!masked || len > MAX_MESSAGE) { close(1002, "Bad frame"); return }
                val mask = ByteArray(4).also { readFully(it) }
                val data = ByteArray(len.toInt()).also { readFully(it) }
                for (i in data.indices) data[i] = (data[i].toInt() xor mask[i and 3].toInt()).toByte()

                when (op) {
                    OP_TEXT, OP_BINARY, OP_CONTINUATION -> {
                        if (op != OP_CONTINUATION) { message.reset(); messageOp = op }
                        if (message.size() + data.size > MAX_MESSAGE) { close(1009, "Too big"); return }
                        message.write(data)
                        if (fin) {
                            if (messageOp == OP_TEXT) onText(message.toString("UTF-8"))
                            message.reset()
                        }
                    }
                    OP_PING -> if (!closing) queue.put(frame(OP_PONG, data))
                    OP_PONG -> {}
                    OP_CLOSE -> { close(1000); return }
                    else -> { close(1002, "Bad frame"); return }
                }
            }
        } catch (_: Exception) {
            // Connection dropped.
        } finally {
            closeSocket()
        }
    }

    /** Builds an unmasked frame (servers never mask). */
    private fun frame(op: Int, payload: ByteArray): ByteArray {
        val header = when {
            payload.size < 126 -> byteArrayOf((0x80 or op).toByte(), payload.size.toByte())
            payload.size < 65536 -> byteArrayOf(
                (0x80 or op).toByte(), 126, (payload.size shr 8).toByte(), payload.size.toByte(),
            )
            else -> ByteArray(10).also {
                it[0] = (0x80 or op).toByte(); it[1] = 127
                for (i in 0 until 8) it[9 - i] = (payload.size.toLong() shr (8 * i)).toByte()
            }
        }
        return header + payload
    }

    private fun readByte(): Int {
        val b = input.read()
        if (b < 0) throw EOFException()
        return b
    }

    private fun readFully(buf: ByteArray) {
        var off = 0
        while (off < buf.size) {
            val n = input.read(buf, off, buf.size - off)
            if (n < 0) throw EOFException()
            off += n
        }
    }

    private fun closeSocket() {
        if (!isOpen) return
        isOpen = false
        queue.offer(ByteArray(0)) // wake the writer so its thread ends
        try { socket.close() } catch (_: Exception) {}
    }

    companion object {
        private const val OP_CONTINUATION = 0x0
        private const val OP_TEXT = 0x1
        private const val OP_BINARY = 0x2
        private const val OP_CLOSE = 0x8
        private const val OP_PING = 0x9
        private const val OP_PONG = 0xA
        private const val MAX_MESSAGE = 64 * 1024
        private const val MAX_QUEUED = 512 // about 5 seconds of game updates

        /** Value of the Sec-WebSocket-Accept header for a client's key. */
        fun acceptKey(key: String): String {
            val sha1 = MessageDigest.getInstance("SHA-1")
                .digest((key.trim() + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray(Charsets.US_ASCII))
            return Base64.getEncoder().encodeToString(sha1)
        }
    }
}
