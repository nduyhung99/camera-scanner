package expo.modules.documentscanner

import kotlin.math.abs

internal class DocumentAutoCapture {
  private var anchor: DoubleArray? = null
  private var stableSince = 0L
  private var lastFrame = 0L
  private var frameCount = 0

  fun reset() {
    anchor = null
    frameCount = 0
  }

  // The camera detector supplies normalized corners in clockwise order.
  fun shouldCapture(corners: DoubleArray?, frameTime: Long): Boolean {
    if (corners == null || !fullyInFrame(corners)) {
      reset()
      return false
    }

    val reference = anchor
    if (reference == null || frameTime - lastFrame !in 1L..MAX_FRAME_GAP_MS ||
      reference.indices.any { abs(reference[it] - corners[it]) > MAX_CORNER_MOVEMENT }
    ) {
      anchor = corners
      stableSince = frameTime
      frameCount = 0
    }
    lastFrame = frameTime
    frameCount++
    return frameCount >= MIN_STABLE_FRAMES && frameTime - stableSince >= STABLE_DURATION_MS
  }

  private fun fullyInFrame(corners: DoubleArray): Boolean {
    if (corners.any { it !in FRAME_MARGIN..(1.0 - FRAME_MARGIN) }) return false
    val doubleArea = (0 until 4).sumOf { point ->
      val index = point * 2
      val next = (index + 2) % 8
      corners[index] * corners[next + 1] - corners[next] * corners[index + 1]
    }
    return doubleArea >= MIN_DOCUMENT_AREA * 2
  }

  private companion object {
    const val MAX_FRAME_GAP_MS = 650L
    const val STABLE_DURATION_MS = 1000L
    const val MIN_STABLE_FRAMES = 5
    const val FRAME_MARGIN = 0.025
    const val MAX_CORNER_MOVEMENT = 0.025
    const val MIN_DOCUMENT_AREA = 0.15
  }
}
