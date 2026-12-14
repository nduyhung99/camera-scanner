package expo.modules.documentscanner

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import android.net.Uri
import android.util.Log
import org.opencv.android.OpenCVLoader
import org.opencv.android.Utils
import org.opencv.core.Mat
import org.opencv.imgproc.Imgproc
import java.io.File
import java.io.IOException
import kotlin.math.hypot
import kotlin.math.roundToInt

private const val MAX_PAGE_EDGE = 2600
private const val MAX_DECODE_EDGE = 3000
private const val MAX_DETECTION_DECODE_EDGE = 1440
private const val MAX_FILTER_PREVIEW_EDGE = 440
private const val MIN_CROSS_PRODUCT = 0.002
internal val openCvReady by lazy { OpenCVLoader.initLocal() }

internal fun validDocumentCorners(corners: List<Double>): Boolean {
  if (corners.size != 8 || corners.any { it !in 0.0..1.0 }) return false
  return (0..3).all { i ->
    val a = 2 * i
    val b = 2 * ((i + 1) % 4)
    val c = 2 * ((i + 2) % 4)
    val cross = (corners[b] - corners[a]) * (corners[c + 1] - corners[b + 1]) -
      (corners[b + 1] - corners[a + 1]) * (corners[c] - corners[b])
    cross >= MIN_CROSS_PRODUCT
  }
}

internal fun orientationMatrix(orientation: Int): Matrix = Matrix().apply {
  when (orientation) {
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> setScale(-1f, 1f)
    ExifInterface.ORIENTATION_ROTATE_180 -> setRotate(180f)
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> setScale(1f, -1f)
    ExifInterface.ORIENTATION_TRANSPOSE -> { setRotate(90f); postScale(-1f, 1f) }
    ExifInterface.ORIENTATION_ROTATE_90 -> setRotate(90f)
    ExifInterface.ORIENTATION_TRANSVERSE -> { setRotate(-90f); postScale(-1f, 1f) }
    ExifInterface.ORIENTATION_ROTATE_270 -> setRotate(-90f)
  }
}

internal class DocumentPhotoProcessor(cacheDirectory: File, private val pages: ScannedPageFiles) {
  private val cache = cacheDirectory.canonicalFile

  fun normalize(uri: String, degrees: Int): String {
    require(degrees in listOf(-90, 0, 90)) { "Expected a quarter turn" }
    val upright = DocumentTextRecognition(pages).decodeSource(uri)
    try {
      val rotated = if (degrees == 0) upright else Bitmap.createBitmap(
        upright, 0, 0, upright.width, upright.height, Matrix().apply { setRotate(degrees.toFloat()) }, true
      )
      try {
        if (!rotated.hasAlpha()) return saveJpeg(rotated)
        val opaque = Bitmap.createBitmap(rotated.width, rotated.height, Bitmap.Config.ARGB_8888)
        try {
          Canvas(opaque).apply {
            drawColor(Color.WHITE)
            drawBitmap(rotated, 0f, 0f, null)
          }
          return saveJpeg(opaque)
        } finally {
          opaque.recycle()
        }
      } finally {
        if (rotated !== upright) rotated.recycle()
      }
    } finally {
      upright.recycle()
    }
  }

  fun prepare(uri: String): Map<String, Any> {
    val file = photoFile(uri)
    val bounds = photoBounds(file)
    val orientation = ExifInterface(file.path).getAttributeInt(
      ExifInterface.TAG_ORIENTATION,
      ExifInterface.ORIENTATION_NORMAL
    )
    val rotation = orientationMatrix(orientation)

    // Reuse the camera file if the editor can display it without further normalization.
    if (rotation.isIdentity && maxOf(bounds.outWidth, bounds.outHeight) <= MAX_DECODE_EDGE) {
      return preparedPhoto(uri, bounds.outWidth, bounds.outHeight)
    }

    val source = decodePhoto(file, bounds)
    val photo = try {
      val upright = Bitmap.createBitmap(source, 0, 0, source.width, source.height, rotation, true)
      try {
        Triple(saveJpeg(upright), upright.width, upright.height)
      } finally {
        if (upright !== source) upright.recycle()
      }
    } finally {
      source.recycle()
    }
    return preparedPhoto(photo.first, photo.second, photo.third)
  }

  private fun preparedPhoto(uri: String, width: Int, height: Int): Map<String, Any> {
    val result = mutableMapOf<String, Any>("uri" to uri, "width" to width, "height" to height)
    suggestCorners(photoFile(uri))?.let { crop ->
      result["suggestedCorners"] = crop.outer().toList()
      crop.inner()?.let { result["innerCorners"] = it.toList() }
    }
    return result
  }

  private fun suggestCorners(file: File): DocumentCornerDetector.Crop? = try {
    if (!openCvReady) {
      null
    } else {
      val bitmap = decodePhoto(file, photoBounds(file), MAX_DETECTION_DECODE_EDGE)
      val rgba = Mat()
      val rgb = Mat()
      try {
        Utils.bitmapToMat(bitmap, rgba)
        Imgproc.cvtColor(rgba, rgb, Imgproc.COLOR_RGBA2RGB)
        DocumentCornerDetector.detectCrop(rgb)
      } finally {
        rgba.release()
        rgb.release()
        bitmap.recycle()
      }
    }
  } catch (error: Exception) {
    Log.w("CameraDocumentScanner", "Could not suggest document corners", error)
    null
  } catch (error: LinkageError) {
    Log.w("CameraDocumentScanner", "OpenCV unavailable for corner suggestions", error)
    null
  }

  fun crop(uri: String, corners: List<Double>): String {
    require(validDocumentCorners(corners)) { "Crop corners must form a convex quadrilateral" }
    val file = photoFile(uri)
    val source = decodePhoto(file, photoBounds(file))
    try {
      val points = FloatArray(8) { index ->
        (corners[index] * (if (index % 2 == 0) source.width else source.height)).toFloat()
      }
      val width = maxOf(distance(points, 0, 1), distance(points, 3, 2))
      val height = maxOf(distance(points, 0, 3), distance(points, 1, 2))
      val scale = minOf(1f, MAX_PAGE_EDGE / maxOf(width, height))
      val outputWidth = (width * scale).roundToInt().coerceAtLeast(2)
      val outputHeight = (height * scale).roundToInt().coerceAtLeast(2)
      val destination = floatArrayOf(
        0f, 0f, outputWidth.toFloat(), 0f,
        outputWidth.toFloat(), outputHeight.toFloat(), 0f, outputHeight.toFloat()
      )
      val transform = Matrix()
      require(transform.setPolyToPoly(points, 0, destination, 0, 4)) { "Cannot map the crop corners" }

      val page = Bitmap.createBitmap(outputWidth, outputHeight, Bitmap.Config.ARGB_8888)
      try {
        val canvas = Canvas(page)
        canvas.drawColor(Color.WHITE)
        canvas.drawBitmap(source, transform, Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG))
        return saveJpeg(page)
      } finally {
        page.recycle()
      }
    } finally {
      source.recycle()
    }
  }

  fun enhance(uri: String, mode: String): String {
    val filter = DocumentEnhancement.Filter.fromId(mode)
    check(openCvReady) { "Image filters are unavailable" }
    val file = photoFile(uri)
    val rgb = readRgb(decodePhoto(file, photoBounds(file)))
    try {
      return saveFiltered(rgb, filter)
    } finally {
      rgb.release()
    }
  }

  fun filterPreviews(uri: String): Map<String, String> {
    check(openCvReady) { "Image filters are unavailable" }
    val file = photoFile(uri)
    val source = decodePhoto(file, photoBounds(file), MAX_FILTER_PREVIEW_EDGE)
    val original = try {
      saveJpeg(source)
    } catch (error: Exception) {
      source.recycle()
      throw error
    }
    val rgb = readRgb(source)
    try {
      return buildMap {
        put("original", original)
        for (filter in DocumentEnhancement.Filter.values()) {
          put(filter.id, saveFiltered(rgb, filter))
        }
      }
    } finally {
      rgb.release()
    }
  }

  private fun readRgb(source: Bitmap): Mat {
    val rgba = Mat()
    val rgb = Mat()
    try {
      Utils.bitmapToMat(source, rgba)
      Imgproc.cvtColor(rgba, rgb, Imgproc.COLOR_RGBA2RGB)
      return rgb
    } catch (error: Exception) {
      rgb.release()
      throw error
    } finally {
      rgba.release()
      source.recycle()
    }
  }

  private fun saveFiltered(rgb: Mat, filter: DocumentEnhancement.Filter): String {
    val filtered = Mat()
    try {
      DocumentEnhancement.apply(rgb, filtered, filter)
      val page = Bitmap.createBitmap(filtered.cols(), filtered.rows(), Bitmap.Config.ARGB_8888)
      try {
        Utils.matToBitmap(filtered, page)
        return saveJpeg(page)
      } finally {
        page.recycle()
      }
    } finally {
      filtered.release()
    }
  }

  private fun photoFile(value: String): File = pages.scannedFile(Uri.parse(value))

  private fun photoBounds(file: File): BitmapFactory.Options {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Cannot read camera photo")
    return bounds
  }

  private fun decodePhoto(file: File, bounds: BitmapFactory.Options, maxEdge: Int = MAX_DECODE_EDGE): Bitmap {
    var sampleSize = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sampleSize > maxEdge) {
      sampleSize *= 2
    }
    return BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply {
      inSampleSize = sampleSize
    }) ?: throw IOException("Cannot decode camera photo")
  }

  private fun saveJpeg(bitmap: Bitmap): String {
    val file = File.createTempFile("document-", ".jpg", cache)
    try {
      file.outputStream().use { stream ->
        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 94, stream)) throw IOException("Cannot save JPEG")
      }
      return Uri.fromFile(file).toString()
    } catch (error: Exception) {
      file.delete()
      throw error
    }
  }

  private fun distance(points: FloatArray, a: Int, b: Int): Float =
    hypot(points[2 * a] - points[2 * b], points[2 * a + 1] - points[2 * b + 1])

}
