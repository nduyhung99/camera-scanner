package expo.modules.documentscanner

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.ExifInterface
import android.net.Uri
import android.util.Log
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import kotlinx.coroutines.CancellationException
import java.io.IOException
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine

internal class DocumentTextRecognition(private val pages: ScannedPageFiles) {
  suspend fun recognize(source: String): String {
    val bitmap = decodeSource(source)

    try {
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        // ML Kit keeps using the bitmap until its task finishes, even if the screen goes away.
        return suspendCoroutine { continuation ->
          recognizer.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener { task ->
            if (task.isSuccessful) continuation.resume(task.result.text)
            else continuation.resumeWithException(task.exception ?: IOException("OCR task was canceled"))
          }
        }
      } finally {
        recognizer.close()
      }
    } catch (error: CancellationException) {
      throw error
    } catch (error: MlKitException) {
      throw failure("ERR_OCR_ENGINE_${error.errorCode}", error)
    } catch (error: LinkageError) {
      throw failure("ERR_OCR_ENGINE_LINKAGE", error)
    } catch (error: Exception) {
      throw failure("ERR_OCR_ENGINE", error)
    } finally {
      bitmap.recycle()
    }
  }

  fun decodeSource(source: String): Bitmap = try {
    decodePage(Uri.parse(source))
  } catch (error: Exception) {
    throw failure("ERR_OCR_IMAGE", error)
  }

  private fun decodePage(uri: Uri): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    pages.open(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Cannot decode scanned image")

    val orientation = try {
      pages.open(uri).use {
        ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
      }
    } catch (_: IOException) {
      ExifInterface.ORIENTATION_NORMAL
    }
    var sampleSize = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sampleSize > MAX_IMAGE_EDGE) sampleSize *= 2
    val bitmap = pages.open(uri).use {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply {
        inPreferredConfig = Bitmap.Config.ARGB_8888
        inSampleSize = sampleSize
      })
    } ?: throw IOException("Cannot open scanned image")

    val rotation = orientationMatrix(orientation)
    if (rotation.isIdentity) return bitmap
    return try {
      Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, rotation, true).also {
        if (it !== bitmap) bitmap.recycle()
      }
    } catch (error: Exception) {
      bitmap.recycle()
      throw error
    }
  }

  private fun failure(code: String, cause: Throwable): CodedException {
    Log.w(TAG, code, cause)
    return CodedException(code, "Document text recognition failed.", cause)
  }

  private companion object {
    const val TAG = "CameraDocumentOCR"
    const val MAX_IMAGE_EDGE = 3200
  }
}
