package expo.modules.documentscanner

import android.content.Context
import android.media.ExifInterface
import android.net.Uri
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPage
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle
import com.tom_roush.pdfbox.pdmodel.font.PDType0Font
import com.tom_roush.pdfbox.pdmodel.graphics.image.JPEGFactory
import com.tom_roush.pdfbox.util.Matrix
import java.io.File
import java.io.IOException
import java.util.UUID

internal class DocumentPdf(cacheDirectory: File, private val context: Context) {
  private val cache = cacheDirectory.canonicalFile
  private val resolver = context.contentResolver
  private val pages = ScannedPageFiles(cache, resolver, File(context.filesDir, "scanned-documents"))

  fun create(images: List<String>, fileName: String, layouts: List<String>? = null): String {
    require(images.isNotEmpty()) { "Select at least one page" }
    require(layouts == null || layouts.size == images.size) { "Expected OCR layout for each page" }
    require(fileName.isNotBlank() && fileName.length <= 100 && fileName.endsWith(".pdf") &&
      fileName.none { it == '/' || it == '\\' || it.isISOControl() }) { "Invalid PDF file name" }
    if (!PDFBoxResourceLoader.isReady()) PDFBoxResourceLoader.init(context.applicationContext)

    val folder = File(cache, "scan-pdf-${UUID.randomUUID()}")
    if (!folder.mkdir()) throw IOException("Cannot create PDF export directory")
    val file = File(folder, fileName)
    try {
      // Embed the scanner's JPEG files directly and keep multi-page PDF streams on disk.
      PDDocument(MemoryUsageSetting.setupTempFileOnly().setTempDir(folder)).use { document ->
        val textLayer = if (layouts?.any { it.isNotBlank() } == true) {
          context.assets.open("camera_pdf/NotoSans-Regular.ttf").use { PdfTextLayer(PDType0Font.load(document, it)) }
        } else null
        images.forEachIndexed { index, source ->
          addPage(document, Uri.parse(source), textLayer, layouts?.get(index))
        }
        document.save(file)
      }
      return Uri.fromFile(file).toString()
    } catch (error: Exception) {
      folder.deleteRecursively()
      throw error
    }
  }

  fun save(source: String, destination: Uri) {
    val file = pages.cachedFile(Uri.parse(source))
    require(file.parentFile?.name?.startsWith("scan-pdf-") == true && file.extension == "pdf") {
      "Expected an exported PDF"
    }
    file.inputStream().use { input ->
      val output = resolver.openOutputStream(destination, "w") ?: throw IOException("Cannot open PDF destination")
      output.use { input.copyTo(it) }
    }
  }

  private fun addPage(document: PDDocument, uri: Uri, textLayer: PdfTextLayer?, layout: String?) {
    val image = pages.open(uri).use { JPEGFactory.createFromStream(document, it) }
    val orientation = pages.open(uri).use {
      try {
        ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
      } catch (_: IOException) {
        ExifInterface.ORIENTATION_NORMAL
      }
    }

    val swapAxes = orientation in ExifInterface.ORIENTATION_TRANSPOSE..ExifInterface.ORIENTATION_ROTATE_270
    val imageWidth = if (swapAxes) image.height else image.width
    val imageHeight = if (swapAxes) image.width else image.height
    val a4 = PDRectangle.A4
    val paper = if (imageWidth > imageHeight) PDRectangle(a4.height, a4.width) else a4
    val page = PDPage(paper)
    document.addPage(page)

    val margin = 18f
    val scale = minOf((paper.width - margin * 2) / imageWidth, (paper.height - margin * 2) / imageHeight)
    val width = imageWidth * scale
    val height = imageHeight * scale
    val left = (paper.width - width) / 2
    val bottom = (paper.height - height) / 2
    PDPageContentStream(document, page).use { content ->
      content.drawImage(image, orientedPlacement(orientation, width, height, left, bottom))
      if (textLayer != null && !layout.isNullOrEmpty()) {
        textLayer.write(content, OcrWord.decode(layout), left, bottom, width, height)
      }
    }
  }
}

// JPEG orientation is defined from the top left. PDF placement starts at the bottom left.
internal fun orientedPlacement(orientation: Int, w: Float, h: Float, x: Float, y: Float): Matrix =
  when (orientation) {
    ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> Matrix(-w, 0f, 0f, h, x + w, y)
    ExifInterface.ORIENTATION_ROTATE_180 -> Matrix(-w, 0f, 0f, -h, x + w, y + h)
    ExifInterface.ORIENTATION_FLIP_VERTICAL -> Matrix(w, 0f, 0f, -h, x, y + h)
    ExifInterface.ORIENTATION_TRANSPOSE -> Matrix(0f, -h, -w, 0f, x + w, y + h)
    ExifInterface.ORIENTATION_ROTATE_90 -> Matrix(0f, -h, w, 0f, x, y + h)
    ExifInterface.ORIENTATION_TRANSVERSE -> Matrix(0f, h, w, 0f, x, y)
    ExifInterface.ORIENTATION_ROTATE_270 -> Matrix(0f, h, -w, 0f, x + w, y)
    else -> Matrix(w, 0f, 0f, h, x, y)
  }
