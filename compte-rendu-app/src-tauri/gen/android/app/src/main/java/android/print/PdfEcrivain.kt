package android.print

import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import java.io.File

/** Écrit directement en PDF le document d'une vue web (pagination A4 du moteur d'impression). */
class PdfEcrivain(private val attributs: PrintAttributes) {
  fun ecrire(adapter: PrintDocumentAdapter, fichier: File, fin: (Boolean) -> Unit) {
    adapter.onStart()
    adapter.onLayout(null, attributs, null, object : PrintDocumentAdapter.LayoutResultCallback() {
      override fun onLayoutFinished(info: PrintDocumentInfo, changed: Boolean) {
        val pfd = ParcelFileDescriptor.open(fichier, ParcelFileDescriptor.MODE_CREATE or ParcelFileDescriptor.MODE_TRUNCATE or ParcelFileDescriptor.MODE_READ_WRITE)
        adapter.onWrite(arrayOf(PageRange.ALL_PAGES), pfd, CancellationSignal(), object : PrintDocumentAdapter.WriteResultCallback() {
          override fun onWriteFinished(pages: Array<PageRange>) { pfd.close(); adapter.onFinish(); fin(true) }
          override fun onWriteFailed(error: CharSequence?) { pfd.close(); adapter.onFinish(); fin(false) }
          override fun onWriteCancelled() { pfd.close(); adapter.onFinish(); fin(false) }
        })
      }
      override fun onLayoutFailed(error: CharSequence?) { fin(false) }
      override fun onLayoutCancelled() { fin(false) }
    }, null)
  }
}
