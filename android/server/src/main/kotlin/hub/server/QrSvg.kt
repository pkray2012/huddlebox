package hub.server

import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/** QR code as an SVG image, the same look as the `qrcode` package in the Node server. */
object QrSvg {
    fun make(text: String, dark: String = "#0b0f1a", light: String = "#ffffff"): String {
        val hints = mapOf(EncodeHintType.MARGIN to 1, EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M)
        // Size 0 asks ZXing for one pixel per module.
        val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, hints)
        val path = StringBuilder()
        for (y in 0 until m.height) {
            var x = 0
            while (x < m.width) {
                if (!m.get(x, y)) { x++; continue }
                val start = x
                while (x < m.width && m.get(x, y)) x++
                path.append("M").append(start).append(' ').append(y).append("h").append(x - start).append("v1h-").append(x - start).append('z')
            }
        }
        return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.width} ${m.height}" shape-rendering="crispEdges">""" +
            """<rect width="100%" height="100%" fill="$light"/><path fill="$dark" d="$path"/></svg>"""
    }
}
