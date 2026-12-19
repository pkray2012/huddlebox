package hub.server

/**
 * A very small JSON reader, enough for the relay: it only needs to look at a
 * few fields of each message (type, slot, name, token). Messages are passed on
 * as the original text, so nothing is re-encoded.
 *
 * Objects become Map<String, Any?>, arrays List<Any?>, numbers Double.
 */
internal object Json {
    fun parse(text: String): Any? {
        val p = Parser(text)
        p.skipWs()
        val value = p.value()
        p.skipWs()
        if (!p.atEnd()) throw IllegalArgumentException("Trailing characters")
        return value
    }

    /** Parses [text] and returns it if it is a JSON object, otherwise null. */
    @Suppress("UNCHECKED_CAST")
    fun obj(text: String): Map<String, Any?>? =
        try { parse(text) as? Map<String, Any?> } catch (_: Exception) { null }

    /** Encodes a string as a JSON string literal. */
    fun quote(s: String): String {
        val b = StringBuilder(s.length + 2).append('"')
        for (c in s) {
            when (c) {
                '"' -> b.append("\\\"")
                '\\' -> b.append("\\\\")
                '\n' -> b.append("\\n")
                '\r' -> b.append("\\r")
                '\t' -> b.append("\\t")
                else -> if (c < ' ') b.append(String.format("\\u%04x", c.code)) else b.append(c)
            }
        }
        return b.append('"').toString()
    }

    private class Parser(val s: String) {
        var i = 0
        private var depth = 0

        fun atEnd() = i >= s.length
        fun skipWs() { while (i < s.length && s[i].isWhitespace()) i++ }

        fun value(): Any? {
            if (atEnd()) fail()
            return when (s[i]) {
                '{' -> obj()
                '[' -> arr()
                '"' -> str()
                't' -> lit("true", true)
                'f' -> lit("false", false)
                'n' -> lit("null", null)
                else -> num()
            }
        }

        private fun obj(): Map<String, Any?> {
            if (++depth > 32) fail()
            i++
            val m = LinkedHashMap<String, Any?>()
            skipWs()
            if (peek('}')) { i++; depth--; return m }
            while (true) {
                skipWs()
                if (!peek('"')) fail()
                val k = str()
                skipWs(); expect(':'); skipWs()
                m[k] = value()
                skipWs()
                if (peek(',')) { i++; continue }
                expect('}')
                depth--
                return m
            }
        }

        private fun arr(): List<Any?> {
            if (++depth > 32) fail()
            i++
            val l = ArrayList<Any?>()
            skipWs()
            if (peek(']')) { i++; depth--; return l }
            while (true) {
                skipWs()
                l.add(value())
                skipWs()
                if (peek(',')) { i++; continue }
                expect(']')
                depth--
                return l
            }
        }

        private fun str(): String {
            i++ // opening quote
            val b = StringBuilder()
            while (true) {
                if (atEnd()) fail()
                val c = s[i++]
                when (c) {
                    '"' -> return b.toString()
                    '\\' -> {
                        if (atEnd()) fail()
                        when (val e = s[i++]) {
                            '"', '\\', '/' -> b.append(e)
                            'b' -> b.append('\b')
                            'f' -> b.append('\u000c')
                            'n' -> b.append('\n')
                            'r' -> b.append('\r')
                            't' -> b.append('\t')
                            'u' -> {
                                if (i + 4 > s.length) fail()
                                b.append(s.substring(i, i + 4).toInt(16).toChar())
                                i += 4
                            }
                            else -> fail()
                        }
                    }
                    else -> b.append(c)
                }
            }
        }

        private fun num(): Double {
            val start = i
            while (i < s.length && (s[i].isDigit() || s[i] in "+-.eE")) i++
            if (start == i) fail()
            return s.substring(start, i).toDoubleOrNull() ?: fail()
        }

        private fun lit(word: String, v: Any?): Any? {
            if (!s.startsWith(word, i)) fail()
            i += word.length
            return v
        }

        private fun peek(c: Char) = i < s.length && s[i] == c
        private fun expect(c: Char) { if (!peek(c)) fail(); i++ }
        private fun fail(): Nothing = throw IllegalArgumentException("Bad JSON at $i")
    }
}
