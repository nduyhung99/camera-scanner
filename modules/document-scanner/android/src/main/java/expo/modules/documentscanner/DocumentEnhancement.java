package expo.modules.documentscanner;

import org.opencv.core.Core;
import org.opencv.core.CvType;
import org.opencv.core.Mat;
import org.opencv.core.Scalar;
import org.opencv.core.Size;
import org.opencv.imgproc.Imgproc;

final class DocumentEnhancement {
  private DocumentEnhancement() {}

  static void apply(Mat rgb, Mat result, boolean monochrome) {
    Mat channels = new Mat();
    Mat luminance = new Mat();
    Mat background = new Mat();
    Mat normalized = new Mat();
    Mat softened = new Mat();
    Mat detail = new Mat();
    Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(25, 25));
    try {
      Imgproc.cvtColor(rgb, channels, Imgproc.COLOR_RGB2YCrCb);
      Core.extractChannel(channels, luminance, 0);

      // Estimate slowly varying illumination at a smaller scale so letters do not become shadows.
      double scale = Math.min(1.0, 288.0 / Math.max(rgb.width(), rgb.height()));
      Imgproc.resize(luminance, background, new Size(), scale, scale, Imgproc.INTER_AREA);
      Imgproc.morphologyEx(background, background, Imgproc.MORPH_CLOSE, kernel);
      Imgproc.GaussianBlur(background, background, new Size(0, 0), 7);
      Imgproc.resize(background, background, luminance.size(), 0, 0, Imgproc.INTER_LINEAR);
      Core.max(background, Scalar.all(70), background);
      Core.divide(luminance, background, normalized, 244, CvType.CV_8U);

      Imgproc.GaussianBlur(normalized, softened, new Size(0, 0), 0.75);
      Core.addWeighted(normalized, 1.16, softened, -0.16, 0, detail);

      if (monochrome) {
        int blockSize = Math.max(15, Math.min(101, Math.min(rgb.width(), rgb.height()) / 22)) | 1;
        Imgproc.adaptiveThreshold(detail, result, 255, Imgproc.ADAPTIVE_THRESH_GAUSSIAN_C,
            Imgproc.THRESH_BINARY, blockSize, 13);
      } else {
        Core.insertChannel(detail, channels, 0);
        Imgproc.cvtColor(channels, result, Imgproc.COLOR_YCrCb2RGB);
      }
    } finally {
      for (Mat mat : new Mat[]{channels, luminance, background, normalized, softened, detail, kernel}) {
        mat.release();
      }
    }
  }
}
