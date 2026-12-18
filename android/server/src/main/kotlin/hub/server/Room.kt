package hub.server

/**
 * The room: one TV and up to [maxPlayers] phones. A straight port of the relay
 * in server/index.js, so the TV app and `npm start` behave the same.
 *
 * The TV runs all game logic. The room only hands out player slots (and gives
 * a reconnecting phone its old slot back) and forwards messages.
 */
internal class Room(private val maxPlayers: Int) {
    private class Slot(var ws: WebSocket?, val token: String, val name: String)

    private var tv: WebSocket? = null
    private val slots = arrayOfNulls<Slot>(maxPlayers)

    // ---- TV --------------------------------------------------------------------

    @Synchronized
    fun tvConnected(ws: WebSocket) {
        tv?.close(4000, "replaced")
        tv = ws
        ws.send("""{"t":"config","maxPlayers":$maxPlayers}""")
        // Tell the new TV about phones already connected.
        slots.forEachIndexed { i, s -> if (s?.ws != null) ws.send(joinMsg(i, s.name)) }
    }

    @Synchronized
    fun tvMessage(ws: WebSocket, text: String) {
        if (ws !== tv) return
        val msg = Json.obj(text) ?: return
        // TV removes an idle or disconnected player: free the slot and tell the phone why.
        if (msg["t"] == "kick") {
            val i = (msg["slot"] as? Double)?.toInt() ?: return
            val s = slots.getOrNull(i) ?: return
            slots[i] = null
            val reason = msg["reason"] as? String
            s.ws?.send("""{"t":"kicked","reason":${if (reason != null) Json.quote(reason) else "null"}}""")
            s.ws?.close(4002, "kicked")
            return
        }
        // TV -> one phone ({to: slot}) or all phones.
        val to = msg["to"]
        if (to is Double) slots.getOrNull(to.toInt())?.ws?.send(text)
        else slots.forEach { it?.ws?.send(text) }
    }

    @Synchronized
    fun tvClosed(ws: WebSocket) {
        if (tv === ws) tv = null
    }

    // ---- Phones ----------------------------------------------------------------

    /** A phone's connection. [slot] is -1 until it says hello. */
    inner class Phone(private val ws: WebSocket) {
        private var slot = -1

        fun message(text: String): Unit = synchronized(this@Room) {
            val msg = Json.obj(text) ?: return
            if (msg["t"] == "hello") {
                val token = (msg["token"]?.toString() ?: "").take(64)
                val name = (msg["name"] as? String ?: "Player").take(12)
                slot = freeSlot(token)
                if (slot == -1) { ws.send("""{"t":"full"}"""); ws.close(); return }
                val old = slots[slot]
                if (old?.ws != null && old.ws !== ws) old.ws?.close(4001, "replaced")
                slots[slot] = Slot(ws, token, name)
                ws.send("""{"t":"welcome","slot":$slot}""")
                tv?.send(joinMsg(slot, name))
                return
            }
            if (slot == -1) return
            if (msg["t"] == "bye") {
                // Player pressed Exit: give the slot away now.
                slots[slot] = null
                tv?.send("""{"t":"leave","slot":$slot,"reason":"quit"}""")
                slot = -1
                ws.close(4003, "bye")
                return
            }
            // Everything else from a phone goes to the TV, tagged with its slot.
            // The slot goes last so it wins over any "slot" the phone sent.
            tv?.send(withSlot(text, slot))
        }

        fun closed(): Unit = synchronized(this@Room) {
            val s = slots.getOrNull(slot)
            if (slot != -1 && s?.ws === ws) {
                // Keep the token so the same phone gets its slot back if it reconnects.
                s.ws = null
                tv?.send("""{"t":"leave","slot":$slot,"reason":"lost"}""")
            }
        }
    }

    private fun freeSlot(token: String): Int {
        val again = slots.indexOfFirst { it != null && it.token == token }
        if (again != -1) return again
        // An empty slot first; only take a dropped player's slot when the room is otherwise full.
        val empty = slots.indexOfFirst { it == null }
        return if (empty != -1) empty else slots.indexOfFirst { it?.ws == null }
    }

    private fun joinMsg(slot: Int, name: String) = """{"t":"join","slot":$slot,"name":${Json.quote(name)}}"""

    companion object {
        /** Adds "slot" as the last key of a JSON object's text. */
        fun withSlot(text: String, slot: Int): String {
            val body = text.trim()
            val close = body.lastIndexOf('}')
            val inner = body.substring(1, close).trim()
            return if (inner.isEmpty()) """{"slot":$slot}""" else "{$inner,\"slot\":$slot}"
        }
    }
}
