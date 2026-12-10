package expo.modules.documentscanner

import android.content.ContentValues
import android.content.Context
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.IOException

internal class DocumentGallery(private val context: Context, private val pages: ScannedPageFiles) {
  private val resolver = context.contentResolver

  fun save(source: String, name: String) {
    require(name.endsWith(".jpg") && name.toByteArray(Charsets.UTF_8).size <= 240 &&
      name.none { it in "<>:\"/\\|?*" || it.isISOControl() }) { "Invalid image filename" }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      saveToMediaStore(Uri.parse(source), name)
    } else {
      saveToLegacyGallery(Uri.parse(source), name)
    }
  }

  @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
  private fun saveToMediaStore(source: Uri, name: String) {
    val collection = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(MediaStore.MediaColumns.MIME_TYPE, MIME_TYPE)
      put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DCIM}/$ALBUM/")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val destination = resolver.insert(collection, values) ?: throw IOException("Cannot create gallery image")
    try {
      pages.open(source).use { input ->
        val output = resolver.openOutputStream(destination) ?: throw IOException("Cannot open gallery image")
        output.use { if (input.copyTo(it) == 0L) throw IOException("Scanned image is empty") }
      }
      val published = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
      if (resolver.update(destination, published, null, null) != 1) throw IOException("Cannot publish gallery image")
    } catch (error: Exception) {
      runCatching { resolver.delete(destination, null, null) }
      throw error
    }
  }

  @Suppress("DEPRECATION")
  private fun saveToLegacyGallery(source: Uri, name: String) {
    val folder = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), ALBUM)
    if (!folder.isDirectory && !folder.mkdirs()) throw IOException("Cannot open the camera album")
    val base = name.removeSuffix(".jpg")
    var destination = File(folder, name)
    var suffix = 2
    while (!destination.createNewFile()) {
      destination = File(folder, "$base (${suffix++}).jpg")
    }
    try {
      pages.open(source).use { input ->
        destination.outputStream().use { if (input.copyTo(it) == 0L) throw IOException("Scanned image is empty") }
      }
    } catch (error: Exception) {
      destination.delete()
      throw error
    }
    MediaScannerConnection.scanFile(context, arrayOf(destination.path), arrayOf(MIME_TYPE), null)
  }

  private companion object {
    const val ALBUM = "Camera Scanner"
    const val MIME_TYPE = "image/jpeg"
  }
}
