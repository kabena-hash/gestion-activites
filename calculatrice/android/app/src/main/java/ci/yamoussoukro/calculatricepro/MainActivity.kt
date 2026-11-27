package ci.yamoussoukro.calculatricepro

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var cadre: FrameLayout

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        cadre = FrameLayout(this)
        web = WebView(this)
        cadre.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(cadre)

        cadre.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val b = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                v.setPadding(b.left, b.top, b.right, b.bottom)
            } else {
                @Suppress("DEPRECATION")
                v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            insets
        }

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            textZoom = 100
        }
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.addJavascriptInterface(Pont(this), "AndroidApp")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                if (u.scheme == "mailto" || u.scheme == "https") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) }
                    return true
                }
                return false
            }
        }
        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("file:///android_asset/index.html")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Gestion classique du bouton Retour")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    fun appliquerTheme(sombre: Boolean) {
        val fond = if (sombre) Color.parseColor("#0B1118") else Color.parseColor("#F3F4F7")
        cadre.setBackgroundColor(fond)
        @Suppress("DEPRECATION")
        run { window.statusBarColor = fond; window.navigationBarColor = fond }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(if (sombre) 0 else m, m)
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = if (sombre) 0 else
                (View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0))
        }
    }

    fun vibrer() {
        val vib: Vibrator? = if (Build.VERSION.SDK_INT >= 31)
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        else @Suppress("DEPRECATION") (getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)
        vib ?: return
        if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createOneShot(8, 60))
        else @Suppress("DEPRECATION") vib.vibrate(8)
    }

    fun copier(texte: String) {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("Calculatrice Pro", texte))
        if (Build.VERSION.SDK_INT < 33) Toast.makeText(this, "Copié : $texte", Toast.LENGTH_SHORT).show()
    }

}

class Pont(private val a: MainActivity) {
    @JavascriptInterface fun vibrate() = a.runOnUiThread { a.vibrer() }
    @JavascriptInterface fun copy(t: String) = a.runOnUiThread { a.copier(t.take(200)) }
    @JavascriptInterface fun setDark(d: Boolean) = a.runOnUiThread { a.appliquerTheme(d) }
}
