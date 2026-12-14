package expo.modules.documentscanner

import android.graphics.Point
import android.graphics.Rect
import org.json.JSONArray

// Coordinates are clockwise from the top left, normalized against the upright OCR bitmap.
internal data class OcrWord(val text: String, val corners: List<Double>) {
  companion object {
    fun fromImage(text: String, points: Array<Point>?, bounds: Rect?, width: Int, height: Int): OcrWord? {
      if (text.isBlank()) return null
      val pixels = points?.takeIf { it.size == 4 }?.toList() ?: bounds?.takeUnless { it.isEmpty }?.let {
        listOf(Point(it.left, it.top), Point(it.right, it.top), Point(it.right, it.bottom), Point(it.left, it.bottom))
      } ?: return null
      return OcrWord(text, pixels.flatMap { point ->
        listOf((point.x.toDouble() / width).coerceIn(0.0, 1.0), (point.y.toDouble() / height).coerceIn(0.0, 1.0))
      })
    }

    fun encode(words: List<OcrWord>): String {
      if (words.isEmpty()) return ""
      return JSONArray().apply {
        for (word in words) {
          put(JSONArray().apply {
            put(word.text)
            word.corners.forEach { put(it) }
          })
        }
      }.toString()
    }

    fun decode(layout: String): List<OcrWord> {
      if (layout.isEmpty()) return emptyList()
      val words = JSONArray(layout)
      return List(words.length()) { index ->
        val word = words.getJSONArray(index)
        require(word.length() == 9) { "Expected four OCR corners" }
        val corners = List(8) { word.getDouble(it + 1) }
        require(corners.all { it in 0.0..1.0 }) { "Invalid OCR coordinates" }
        OcrWord(word.getString(0), corners)
      }
    }
  }
}
