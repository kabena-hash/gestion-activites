package ci.yamoussoukro.comptesrendus

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.print.PdfEcrivain
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File

/**
 * Pont entre l'interface et Android : PDF natif, partage (WhatsApp, Gmail, Drive),
 * enregistrement dans Téléchargements, impression, presse-papiers.
 */
class CRBridge(private val act: MainActivity, private val web: WebView) {
  private val main = Handler(Looper.getMainLooper())
  private var rendu: WebView? = null

  private fun nomSur(n: String) = n.replace(Regex("[\\\\/:*?\"<>|]"), "-").take(120)

  private fun toast(msg: String, mauvais: Boolean = false) = main.post {
    web.evaluateJavascript("window.CRToast&&CRToast(${JSONObject.quote(msg)}${if (mauvais) ",'bad'" else ""})", null)
  }

  /** Dossier Téléchargements › Comptes rendus, sans permission sur Android 10 et plus. */
  private fun versTelechargements(nom: String, octets: ByteArray, mime: String): String {
    val n = nomSur(nom)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val cv = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, n)
        put(MediaStore.Downloads.MIME_TYPE, mime)
        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Comptes rendus")
      }
      val uri = act.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv) ?: throw Exception("dossier inaccessible")
      act.contentResolver.openOutputStream(uri)?.use { it.write(octets) } ?: throw Exception("écriture impossible")
      return "Téléchargements › Comptes rendus › $n"
    }
    val dir = File(act.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS), "Comptes rendus").apply { mkdirs() }
    File(dir, n).writeBytes(octets)
    return "Documents de l'application › Comptes rendus › $n"
  }

  private fun fichierPartage(nom: String): File {
    val dir = File(act.cacheDir, "partage").apply { mkdirs() }
    dir.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 86_400_000) it.delete() }
    return File(dir, nomSur(nom))
  }

  private fun partager(f: File, mime: String, titre: String) = main.post {
    val uri = FileProvider.getUriForFile(act, act.packageName + ".fileprovider", f)
    val i = Intent(Intent.ACTION_SEND).apply {
      type = mime
      putExtra(Intent.EXTRA_STREAM, uri)
      putExtra(Intent.EXTRA_SUBJECT, f.nameWithoutExtension)
      clipData = ClipData.newRawUri(f.name, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    act.startActivity(Intent.createChooser(i, titre))
  }

  private fun attributsA4(): PrintAttributes = PrintAttributes.Builder()
    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
    .setResolution(PrintAttributes.Resolution("pdf", "pdf", 600, 600))
    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
    .build()

  /** Charge le document dans une vue hors écran, puis appelle suite(vue). */
  private fun charger(html: String, suite: (WebView) -> Unit) = main.post {
    val w = WebView(act)
    rendu = w
    w.settings.javaScriptEnabled = false
    w.webViewClient = object : WebViewClient() {
      private var fait = false
      override fun onPageFinished(view: WebView, url: String?) {
        if (fait) return
        fait = true
        main.postDelayed({ suite(view) }, 250)
      }
    }
    w.loadDataWithBaseURL("https://compte-rendu.local/", html, "text/html", "utf-8", null)
  }

  private fun fairePdf(nom: String, html: String, suite: (File?) -> Unit) = charger(html) { w ->
    val f = fichierPartage(nom)
    try {
      PdfEcrivain(attributsA4()).ecrire(w.createPrintDocumentAdapter(nom), f) { ok -> main.post { suite(if (ok && f.length() > 0) f else null) } }
    } catch (e: Throwable) {
      suite(null)
    }
  }

  @JavascriptInterface
  fun saveFile(nom: String, b64: String, mime: String): String = try {
    versTelechargements(nom, Base64.decode(b64, Base64.DEFAULT), mime)
  } catch (e: Exception) { "" }

  @JavascriptInterface
  fun shareFile(nom: String, b64: String, mime: String) {
    try {
      val f = fichierPartage(nom)
      f.writeBytes(Base64.decode(b64, Base64.DEFAULT))
      partager(f, mime, "Envoyer le fichier")
    } catch (e: Exception) { toast("Partage impossible : ${e.message}", true) }
  }

  @JavascriptInterface
  fun shareText(sujet: String, texte: String) = main.post {
    val i = Intent(Intent.ACTION_SEND).apply {
      type = "text/plain"
      putExtra(Intent.EXTRA_SUBJECT, sujet)
      putExtra(Intent.EXTRA_TEXT, texte)
    }
    act.startActivity(Intent.createChooser(i, "Partager le compte rendu"))
  }

  @JavascriptInterface
  fun copyText(texte: String) = main.post {
    val cm = act.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cm.setPrimaryClip(ClipData.newPlainText("Compte rendu", texte))
  }

  @JavascriptInterface
  fun openUrl(url: String) = main.post {
    if (url.startsWith("https://") || url.startsWith("mailto:")) {
      try { act.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: Exception) { toast("Aucune application pour ouvrir ce lien.", true) }
    }
  }

  @JavascriptInterface
  fun printHtml(nom: String, html: String) = charger(html) { w ->
    val pm = act.getSystemService(Context.PRINT_SERVICE) as PrintManager
    pm.print(nom, w.createPrintDocumentAdapter(nom), attributsA4())
  }

  @JavascriptInterface
  fun sharePdf(nom: String, html: String) = fairePdf(nom, html) { f ->
    if (f != null) partager(f, "application/pdf", "Envoyer le compte rendu")
    else { toast("PDF direct indisponible : choisissez « Enregistrer au format PDF ».") ; printHtml(nom, html) }
  }

  @JavascriptInterface
  fun savePdf(nom: String, html: String) = fairePdf(nom, html) { f ->
    if (f != null) {
      try { toast("PDF enregistré : " + versTelechargements(nom, f.readBytes(), "application/pdf")) }
      catch (e: Exception) { toast("Enregistrement impossible : ${e.message}", true) }
    } else { printHtml(nom, html) }
  }
}
