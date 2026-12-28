package hub.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.net.wifi.WifiManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import hub.server.HubServer
import hub.server.Tls
import java.io.File
import java.io.FileNotFoundException

/**
 * The whole app: starts the hub's server inside the TV, then shows the hub's
 * TV page full screen. Phones on the same Wi-Fi scan the QR code and connect
 * to this TV directly, so no computer is needed.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var server: HubServer? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private val main = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        web = makeWebView()
        setContentView(web)
        hideSystemBars()
        startServer()
    }

    private fun startServer() {
        // Keep Wi-Fi fully awake while the app is open, so phones get answers without delay.
        @Suppress("DEPRECATION")
        wifiLock = (applicationContext.getSystemService(WIFI_SERVICE) as WifiManager)
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "hub")
            .apply { setReferenceCounted(false); acquire() }

        val assets = assets
        val s = HubServer(
            files = { path ->
                try { assets.open(path).use { it.readBytes() } } catch (_: FileNotFoundException) { null }
            },
            log = { Log.i(TAG, it) },
            // HTTPS for games that read phone motion sensors. Made once per TV, kept in app storage.
            tls = try { Tls.context(File(filesDir, "hub-tls.p12")) } catch (e: Exception) { Log.w(TAG, "No HTTPS", e); null },
        )
        server = s
        // Opening a socket isn't allowed on the main thread.
        Thread {
            try {
                val port = s.start()
                main.post { web.loadUrl("http://127.0.0.1:$port/") }
            } catch (e: Exception) {
                Log.e(TAG, "Server failed", e)
                main.post { showError("Could not start the game server: ${e.message}") }
            }
        }.start()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun makeWebView(): WebView {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        return WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isFocusable = true
            isFocusableInTouchMode = true
            with(settings) {
                javaScriptEnabled = true
                domStorageEnabled = true
                // Game sounds play without first pressing a key.
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_NO_CACHE
                setSupportZoom(false)
                useWideViewPort = true
                loadWithOverviewMode = true
            }
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                // If the page's renderer dies (low memory on cheap TVs), rebuild instead of crashing.
                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    Log.w(TAG, "WebView renderer gone, restarting")
                    recreate()
                    return true
                }
            }
            requestFocus()
        }
    }

    /**
     * Back on the remote: the page decides (in a game, twice returns to the menu).
     * In the menu, Back closes the app.
     */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK || event.keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (event.action == KeyEvent.ACTION_UP) {
                web.evaluateJavascript("window.hubBack ? hubBack() : false") { handled ->
                    if (handled != "true") finish()
                }
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        web.resumeTimers()
    }

    override fun onPause() {
        // Leaving the app (Home button) pauses the game; phones stay connected.
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        server?.stop()
        wifiLock?.release()
        web.destroy()
        super.onDestroy()
    }

    private fun showError(text: String) {
        val html = "<body style='background:#05070f;color:#e8ecff;font:24px sans-serif;display:flex;" +
            "align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'>" +
            android.text.Html.escapeHtml(text) + "</body>"
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    companion object {
        private const val TAG = "Huddlebox"
    }
}
