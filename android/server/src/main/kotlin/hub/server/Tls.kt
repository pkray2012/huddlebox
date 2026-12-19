package hub.server

import java.io.ByteArrayOutputStream
import java.io.File
import java.math.BigInteger
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.SecureRandom
import java.security.Signature
import java.security.cert.CertificateFactory
import java.security.spec.ECGenParameterSpec
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext

/**
 * HTTPS for the hub's second port.
 *
 * Phone browsers only give motion sensors (gyro aiming, tilt steering) to
 * secure pages, so games that need them move the phone to https. There is no
 * certificate authority on a home network, so each TV makes its own
 * self-signed certificate once and keeps it; each phone accepts it once.
 */
object Tls {
    private const val ALIAS = "hub"
    private val PASSWORD = "party-hub".toCharArray() // the file stays in the app's private folder

    /** TLS context from the key store at [file], creating the key and certificate on first use. */
    fun context(file: File): SSLContext {
        val store = KeyStore.getInstance("PKCS12")
        if (file.isFile) {
            try {
                file.inputStream().use { store.load(it, PASSWORD) }
            } catch (_: Exception) {
                file.delete()
            }
        }
        if (!file.isFile) {
            store.load(null, null)
            val pair = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
            val signer = Signature.getInstance("SHA256withECDSA").apply { initSign(pair.private) }
            val der = selfSigned(pair.public.encoded) { tbs -> signer.update(tbs); signer.sign() }
            val cert = CertificateFactory.getInstance("X.509").generateCertificate(der.inputStream())
            store.setKeyEntry(ALIAS, pair.private, PASSWORD, arrayOf(cert))
            file.parentFile?.mkdirs()
            file.outputStream().use { store.store(it, PASSWORD) }
        }
        val kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm())
        kmf.init(store, PASSWORD)
        return SSLContext.getInstance("TLS").apply { init(kmf.keyManagers, null, null) }
    }

    /**
     * A minimal X.509 v3 certificate (DER) for an EC P-256 key, signed by itself.
     * [spki] is the public key's SubjectPublicKeyInfo; [sign] signs with SHA-256 ECDSA.
     */
    fun selfSigned(spki: ByteArray, name: String = "Party Hub", now: Date = Date(), sign: (ByteArray) -> ByteArray): ByteArray {
        val ecdsaSha256 = seq(oid(byteArrayOf(0x2A, 0x86.toByte(), 0x48, 0xCE.toByte(), 0x3D, 0x04, 0x03, 0x02)))
        val cn = seq(set(seq(oid(byteArrayOf(0x55, 0x04, 0x03)), tlv(0x0C, name.toByteArray()))))
        val serial = ByteArray(16).also { SecureRandom().nextBytes(it); it[0] = (it[0].toInt() and 0x3F or 0x10).toByte() }
        val fmt = SimpleDateFormat("yyMMddHHmmss'Z'", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        val day = 24L * 3600 * 1000
        val validity = seq(
            tlv(0x17, fmt.format(Date(now.time - day)).toByteArray()),
            tlv(0x17, fmt.format(Date(now.time + 3650 * day)).toByteArray()),
        )
        val tbs = seq(
            tlv(0xA0, tlv(0x02, byteArrayOf(2))), // version 3
            tlv(0x02, BigInteger(1, serial).toByteArray()),
            ecdsaSha256, cn, validity, cn, spki,
        )
        return seq(tbs, ecdsaSha256, tlv(0x03, byteArrayOf(0) + sign(tbs)))
    }

    private fun seq(vararg parts: ByteArray) = tlv(0x30, cat(parts))
    private fun set(vararg parts: ByteArray) = tlv(0x31, cat(parts))
    private fun oid(body: ByteArray) = tlv(0x06, body)
    private fun cat(parts: Array<out ByteArray>) = ByteArrayOutputStream().apply { parts.forEach { write(it) } }.toByteArray()

    private fun tlv(tag: Int, body: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(tag)
        val n = body.size
        when {
            n < 0x80 -> out.write(n)
            n < 0x100 -> { out.write(0x81); out.write(n) }
            else -> { out.write(0x82); out.write(n shr 8); out.write(n and 0xFF) }
        }
        out.write(body)
        return out.toByteArray()
    }
}
