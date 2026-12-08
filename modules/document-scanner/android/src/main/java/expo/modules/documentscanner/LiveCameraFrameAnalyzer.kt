package expo.modules.documentscanner

import androidx.camera.core.ImageProxy
import org.opencv.core.Core
import org.opencv.core.CvType
import org.opencv.core.Mat
import org.opencv.imgproc.Imgproc

internal fun detectCameraFrame(image: ImageProxy): DoubleArray? {
  if (!openCvReady) return null
  val plane = image.planes.firstOrNull() ?: return null
  val buffer = plane.buffer.slice()
  if (!buffer.isDirect || plane.pixelStride != 4 ||
    buffer.remaining().toLong() < (image.height - 1L) * plane.rowStride + image.width * 4L
  ) return null

  val crop = image.cropRect
  if (crop.isEmpty || crop.left < 0 || crop.top < 0 ||
    crop.right > image.width || crop.bottom > image.height
  ) return null
  val rgba = Mat(image.height, image.width, CvType.CV_8UC4, buffer, plane.rowStride.toLong())
  val region = rgba.submat(crop.top, crop.bottom, crop.left, crop.right)
  val rgb = Mat()
  val upright = Mat()
  try {
    Imgproc.cvtColor(region, rgb, Imgproc.COLOR_RGBA2RGB)
    // CameraX uses the same viewport for analysis, preview and the saved photo.
    val rotation = when (image.imageInfo.rotationDegrees) {
      90 -> Core.ROTATE_90_CLOCKWISE
      180 -> Core.ROTATE_180
      270 -> Core.ROTATE_90_COUNTERCLOCKWISE
      else -> -1
    }
    val corners = if (rotation == -1) {
      DocumentCornerDetector.detect(rgb)
    } else {
      Core.rotate(rgb, upright, rotation)
      DocumentCornerDetector.detect(upright)
    }
    return corners?.takeIf { validDocumentCorners(it.asList()) }
  } finally {
    upright.release()
    rgb.release()
    region.release()
    rgba.release()
  }
}
