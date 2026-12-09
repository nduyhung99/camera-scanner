package expo.modules.documentscanner

import android.content.ContentResolver
import android.net.Uri
import java.io.File
import java.io.IOException
import java.io.InputStream

internal class ScannedPageFiles(
  cacheDirectory: File,
  private val resolver: ContentResolver,
  libraryDirectory: File? = null
) {
  private val cache = cacheDirectory.canonicalFile
  private val library = libraryDirectory?.canonicalFile

  fun localJpeg(source: String): String {
    val uri = Uri.parse(source)
    if (uri.scheme == "file") {
      val page = scannedFile(uri)
      if (!page.isFile) throw IOException("Cannot open scanned page")
      if (page.extension.lowercase() in listOf("jpg", "jpeg")) return Uri.fromFile(page).toString()
    }
    // ML Kit returns content URIs. MediaLibrary and the share sheet need a local JPEG path.
    val page = File.createTempFile("scan-page-", ".jpg", cache)
    try {
      open(uri).use { input -> page.outputStream().use { input.copyTo(it) } }
      return Uri.fromFile(page).toString()
    } catch (error: Exception) {
      page.delete()
      throw error
    }
  }

  fun open(uri: Uri): InputStream = when (uri.scheme) {
    "file" -> scannedFile(uri).inputStream()
    "content" -> resolver.openInputStream(uri) ?: throw IOException("Cannot open scanned page")
    else -> throw IOException("Unsupported scanned page")
  }

  fun cachedFile(uri: Uri): File {
    val file = scanPath(uri)
    require(file.isInside(cache)) { "Expected an app cache file" }
    return file
  }

  private fun scannedFile(uri: Uri): File {
    val file = scanPath(uri)
    require(file.isInside(cache) || library?.let { file.isInside(it) } == true) { "Expected an app scan file" }
    return file
  }

  private fun scanPath(uri: Uri): File {
    require(uri.scheme == "file" && uri.authority.isNullOrEmpty()) { "Expected a local file" }
    return File(requireNotNull(uri.path)).canonicalFile
  }

  private fun File.isInside(directory: File) = path.startsWith(directory.path + File.separator)
}
