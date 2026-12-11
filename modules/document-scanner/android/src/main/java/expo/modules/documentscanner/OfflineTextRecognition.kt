package expo.modules.documentscanner

import android.content.Context
import android.graphics.Bitmap
import android.util.Log
import com.googlecode.tesseract.android.TessBaseAPI
import expo.modules.kotlin.exception.CodedException
import java.io.File
import java.io.IOException

internal class OfflineTextRecognition(private val context: Context) {
  fun recognize(bitmap: Bitmap): String {
    try {
      val dataDirectory = prepareLanguageData()
      val engine = TessBaseAPI()
      try {
        if (!engine.init(dataDirectory.path, "vie+eng", TessBaseAPI.OEM_LSTM_ONLY)) {
          throw IOException("Could not initialize the offline OCR models")
        }
        val text = read(engine, bitmap, TessBaseAPI.PageSegMode.PSM_AUTO)
        return text.ifBlank { read(engine, bitmap, TessBaseAPI.PageSegMode.PSM_SPARSE_TEXT) }
      } finally {
        engine.recycle()
      }
    } catch (error: LinkageError) {
      throw failure("ERR_OCR_FALLBACK_LINKAGE", error)
    } catch (error: Exception) {
      throw failure("ERR_OCR_FALLBACK", error)
    }
  }

  private fun read(engine: TessBaseAPI, bitmap: Bitmap, mode: Int): String {
    engine.pageSegMode = mode
    engine.setImage(bitmap)
    return engine.getUTF8Text().orEmpty().trim()
  }

  private fun prepareLanguageData(): File = synchronized(languageDataLock) {
    val directory = File(context.noBackupFilesDir, "camera-ocr-v1")
    val tessdata = File(directory, "tessdata")
    if (!tessdata.isDirectory && !tessdata.mkdirs()) throw IOException("Could not create the OCR data directory")

    for (name in listOf("vie.traineddata", "eng.traineddata")) {
      val output = File(tessdata, name)
      if (output.isFile && output.length() > 0) continue
      val staging = File.createTempFile("ocr-", ".tmp", tessdata)
      try {
        context.assets.open("camera_ocr/$name").use { input ->
          staging.outputStream().use { if (input.copyTo(it) == 0L) throw IOException("OCR model is empty") }
        }
        if (!staging.renameTo(output)) throw IOException("Could not install the OCR model")
      } finally {
        staging.delete()
      }
    }
    directory
  }

  private fun failure(code: String, cause: Throwable): CodedException {
    Log.w("CameraDocumentOCR", code, cause)
    return CodedException(code, "Offline text recognition failed.", cause)
  }

  private companion object {
    val languageDataLock = Any()
  }
}
