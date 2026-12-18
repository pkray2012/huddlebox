package hub.server

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ServerTest {
    @Test fun parsesMessages() {
        val m = Json.obj("""{"t":"hello","name":"Ana \"A\" \u00e9","token":"x","n":[1,2.5,-3e2],"b":true,"z":null}""")!!
        assertEquals("hello", m["t"])
        assertEquals("Ana \"A\" é", m["name"])
        assertEquals(listOf(1.0, 2.5, -300.0), m["n"])
        assertEquals(true, m["b"])
        assertNull(Json.obj("not json"))
        assertNull(Json.obj("[1,2]"))
        assertNull(Json.obj("""{"a":1} extra"""))
    }

    @Test fun quotesStrings() {
        assertEquals("\"a\\\"b\\\\c\\n\"", Json.quote("a\"b\\c\n"))
    }

    @Test fun tagsSlotLast() {
        assertEquals("""{"t":"in","x":1,"slot":3}""", Room.withSlot("""{"t":"in","x":1}""", 3))
        assertEquals("""{"slot":0}""", Room.withSlot("{ }", 0))
        // A phone can't pretend to be another slot: the last key wins in JSON.parse.
        assertEquals("""{"slot":7,"slot":2}""", Room.withSlot("""{"slot":7}""", 2))
    }

    @Test fun websocketAcceptKey() {
        // Example from RFC 6455.
        assertEquals("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=", WebSocket.acceptKey("dGhlIHNhbXBsZSBub25jZQ=="))
    }

    @Test fun qrCodeIsSvg() {
        val svg = QrSvg.make("http://192.168.1.20:8080/play")
        assert(svg.startsWith("<svg") && svg.contains("<path"))
    }
}
