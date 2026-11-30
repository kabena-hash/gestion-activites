package ci.yamoussoukro.comptesrendus

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  // Le bouton Retour est confié à l'interface : fenêtre ouverte, onglet, écran précédent.
  override val handleBackNavigation: Boolean = false
  private var web: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val sombre = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    val contenu = findViewById<View>(android.R.id.content)
    contenu.setBackgroundColor(if (sombre) Color.parseColor("#0b1020") else Color.parseColor("#e9effc"))
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = !sombre
      isAppearanceLightNavigationBars = !sombre
    }
    ViewCompat.setOnApplyWindowInsetsListener(contenu) { v, insets ->
      val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      v.setPadding(b.left, b.top, b.right, b.bottom)
      WindowInsetsCompat.CONSUMED
    }
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val w = web
        if (w == null) { finish(); return }
        w.evaluateJavascript("(window.CRBack&&CRBack())?'1':'0'") { r ->
          if (r == null || !r.contains("1")) {
            isEnabled = false
            onBackPressedDispatcher.onBackPressed()
            isEnabled = true
          }
        }
      }
    })
  }

  override fun onWebViewCreate(webView: WebView) {
    web = webView
    webView.addJavascriptInterface(CRBridge(this, webView), "AndroidCR")
  }
}
