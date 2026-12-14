package expo.modules.documentscanner

import com.tom_roush.pdfbox.pdmodel.PDPageContentStream
import com.tom_roush.pdfbox.pdmodel.font.PDType0Font
import com.tom_roush.pdfbox.pdmodel.graphics.state.RenderingMode
import com.tom_roush.pdfbox.util.Matrix
import java.text.Normalizer

internal class PdfTextLayer(private val font: PDType0Font) {
  fun write(content: PDPageContentStream, words: List<OcrWord>, left: Float, bottom: Float, width: Float, height: Float) {
    if (words.isEmpty()) return
    val descent = font.fontDescriptor.descent / 1000f
    val fontHeight = (font.fontDescriptor.ascent - font.fontDescriptor.descent) / 1000f
    val top = bottom + height
    content.beginText()
    content.setFont(font, 1f)
    content.setRenderingMode(RenderingMode.NEITHER)
    for (word in words) {
      val text = Normalizer.normalize(word.text, Normalizer.Form.NFC).replace(inlineWhitespace, " ").trim()
      if (text.isEmpty()) continue
      val encodable = withSupportedCharacters(text)
      val advance = font.getStringWidth(encodable) / 1000f
      if (advance <= 0f) continue
      val coordinates = word.corners
      val bottomLeftX = left + coordinates[6].toFloat() * width
      val bottomLeftY = top - coordinates[7].toFloat() * height
      // Convert the OCR word's rightward and upward axes to PDF units and offset the baseline by the descent.
      val rightX = (coordinates[4] - coordinates[6]).toFloat() * width / advance
      val rightY = (coordinates[7] - coordinates[5]).toFloat() * height / advance
      val upX = (coordinates[0] - coordinates[6]).toFloat() * width / fontHeight
      val upY = (coordinates[7] - coordinates[1]).toFloat() * height / fontHeight
      if (rightX * upY - rightY * upX <= 0f) continue
      content.setTextMatrix(Matrix(rightX, rightY, upX, upY, bottomLeftX - descent * upX, bottomLeftY - descent * upY))
      content.showText(encodable)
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
