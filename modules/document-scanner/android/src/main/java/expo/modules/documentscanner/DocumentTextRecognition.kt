package expo.modules.documentscanner

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.ExifInterface
import android.net.Uri
import android.util.Log
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import java.io.IOException

internal class DocumentTextRecognition(private val pages: ScannedPageFiles) {
  fun recognize(source: String, promise: Promise, includeLayout: Boolean = false) {
    val bitmap = try {
      decodeSource(source)
    } catch (error: CodedException) {
      promise.reject(error)
      return
    }

    val recognizer = try {
      TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    } catch (error: LinkageError) {
      bitmap.recycle()
      promise.reject(mlKitFailure("INIT", error))
      return
    } catch (error: Exception) {
      bitmap.recycle()
      promise.reject(mlKitFailure("INIT", error))
      return
    }

    try {
      // Keep the bitmap alive until Google's task finishes.
      recognizer.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener { task ->
        try {
          if (!task.isSuccessful) throw task.exception ?: IOException("ML Kit text recognition was canceled")
          val result = task.result
          val output = if (includeLayout) {
            val words = result.textBlocks.flatMap { it.lines }.flatMap { it.elements }.mapNotNull { element ->
              OcrWord.fromImage(element.text, element.cornerPoints, element.boundingBox, bitmap.width, bitmap.height)
            }
            OcrWord.encode(words)
          } else result.text
          promise.resolve(output)
        } catch (error: LinkageError) {
          promise.reject(mlKitFailure("PROCESS", error))
        } catch (error: Exception) {
          promise.reject(mlKitFailure("PROCESS", error))
        } finally {
          release(recognizer, bitmap)
        }
      }
    } catch (error: LinkageError) {
      release(recognizer, bitmap)
      promise.reject(mlKitFailure("PROCESS", error))
    } catch (error: Exception) {
      release(recognizer, bitmap)
      promise.reject(mlKitFailure("PROCESS", error))
    }
  }

  private fun release(recognizer: TextRecognizer, bitmap: Bitmap) {
    try {
      recognizer.close()
    } catch (error: LinkageError) {
      Log.w(TAG, "ML Kit recognizer cleanup failed", error)
    } catch (error: Exception) {
      Log.w(TAG, "ML Kit recognizer cleanup failed", error)
    } finally {
      bitmap.recycle()
    }
  }

  private fun mlKitFailure(stage: String, error: Throwable): CodedException {
    val code = when (error) {
      is LinkageError -> "ERR_OCR_MLKIT_${stage}_LINKAGE"
      is MlKitException -> "ERR_OCR_MLKIT_${stage}_${error.errorCode}"
      else -> "ERR_OCR_MLKIT_$stage"
    }
    return failure(code, error)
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
