package expo.modules.documentscanner

import com.tom_roush.pdfbox.pdmodel.PDPageContentStream
import com.tom_roush.pdfbox.pdmodel.font.PDType0Font
import com.tom_roush.pdfbox.pdmodel.graphics.state.RenderingMode
import com.tom_roush.pdfbox.util.Matrix
import java.text.Normalizer

internal class PdfTextLayer(private val font: PDType0Font) {
  fun write(content: PDPageContentStream, text: String, left: Float, bottom: Float, width: Float, height: Float) {
    val lines = Normalizer.normalize(text, Normalizer.Form.NFC).lineSequence()
      .map { it.replace(inlineWhitespace, " ").trim() }
      .filter(String::isNotEmpty)
      .toList()
    if (lines.isEmpty()) return

    // Stored OCR provides reading order and line breaks. Position the text within the image area.
    val linePitch = minOf(22f, height / (lines.size + 1))
    val fontSize = minOf(14f, linePitch * 0.8f)
    content.beginText()
    content.setFont(font, fontSize)
    content.setRenderingMode(RenderingMode.NEITHER)
    lines.forEachIndexed { index, line ->
      val encodable = withSupportedCharacters(line)
      val lineWidth = font.getStringWidth(encodable) * fontSize / 1000f
      if (lineWidth > 0f) {
        content.setHorizontalScaling(minOf(100f, 100f * width / lineWidth))
        content.setTextMatrix(Matrix.getTranslateInstance(left, bottom + height - (index + 1) * linePitch))
        content.showText(encodable)
      }
    }
    content.endText()
  }

  private fun withSupportedCharacters(line: String): String {
    try {
      font.encode(line)
      return line
    } catch (_: IllegalArgumentException) {
      // Some OCR punctuation or scripts are outside the embedded font's coverage.
    }
    return buildString {
      var index = 0
      while (index < line.length) {
        val codePoint = line.codePointAt(index)
        val character = String(Character.toChars(codePoint))
        try {
          font.encode(character)
          append(character)
        } catch (_: IllegalArgumentException) {
          append('?')
        }
        index += Character.charCount(codePoint)
      }
    }
  }

  private companion object {
    val inlineWhitespace = Regex("[\\p{Cc}\\p{Cf}\\p{Zs}]+")
  }
}
