package expo.modules.documentscanner;

import org.opencv.core.Core;
import org.opencv.core.CvType;
import org.opencv.core.Mat;
import org.opencv.core.Scalar;
import org.opencv.core.Size;
import org.opencv.imgproc.CLAHE;
import org.opencv.imgproc.Imgproc;

final class DocumentEnhancement {
  private static final int[] TONE_INPUT = {0, 24, 56, 96, 144, 190, 225, 255};
  private static final int[] DOCUMENT_TONES = {0, 14, 39, 91, 178, 224, 245, 255};
  private static final int[] DETAIL_TONES = {0, 14, 39, 86, 147, 203, 236, 255};
  private static final int[] BRIGHT_TONES = {0, 27, 65, 110, 163, 208, 239, 255};
  private static final int[] PAPER_TONES = {0, 13, 38, 80, 144, 208, 244, 255};

  enum Filter {
    ENHANCED("enhanced"), BRIGHT("bright"), PAPER("paper"), GRAYSCALE("grayscale"), MONOCHROME("monochrome");

    final String id;

    Filter(String id) {
      this.id = id;
    }

    static Filter fromId(String id) {
      for (Filter filter : values()) {
        if (filter.id.equals(id)) return filter;
      }
      throw new IllegalArgumentException("Unsupported document filter");
    }
  }

  private DocumentEnhancement() {}

  static void apply(Mat rgb, Mat result, Filter filter) {
    Mat channels = new Mat();
    Mat luminance = new Mat();
    Mat local = new Mat();
    Mat toneCurve = new Mat();
    Mat softened = new Mat();
    try {
      Imgproc.cvtColor(rgb, channels, Imgproc.COLOR_RGB2YCrCb);
      Core.extractChannel(channels, luminance, 0);
      if (filter == Filter.PAPER || filter == Filter.MONOCHROME) {
        reduceShadows(luminance, local);
      } else {
        // Limited local contrast preserves gradients in glossy cards and portraits.
        double contrast = filter == Filter.BRIGHT ? 0.10 : 0.24;
        CLAHE clahe = Imgproc.createCLAHE(1.6, new Size(8, 8));
        try {
          clahe.apply(luminance, local);
        } finally {
          clahe.collectGarbage();
          clahe.clear();
        }
        Core.addWeighted(luminance, 1 - contrast, local, contrast, 0, local);
      }

      int[] tones = switch (filter) {
        case ENHANCED -> DOCUMENT_TONES;
        case BRIGHT -> BRIGHT_TONES;
        case PAPER, MONOCHROME -> PAPER_TONES;
        default -> DETAIL_TONES;
      };
      toneCurve.create(1, 256, CvType.CV_8UC1);
      toneCurve.put(0, 0, interpolateTones(tones));
      Core.LUT(local, toneCurve, luminance);

      double radius = Math.max(0.65, Math.min(1.2, Math.max(rgb.width(), rgb.height()) / 1700.0));
      double sharpness = filter == Filter.BRIGHT ? 0.28 : 0.65;
      Imgproc.GaussianBlur(luminance, softened, new Size(0, 0), radius);
      Core.addWeighted(luminance, 1 + sharpness, softened, -sharpness, 0, luminance);

      switch (filter) {
        case MONOCHROME -> {
          int blockSize = Math.max(15, Math.min(101, Math.min(rgb.width(), rgb.height()) / 16)) | 1;
          Imgproc.adaptiveThreshold(luminance, result, 255, Imgproc.ADAPTIVE_THRESH_GAUSSIAN_C,
              Imgproc.THRESH_BINARY, blockSize, 13);
        }
        case GRAYSCALE -> luminance.copyTo(result);
        default -> {
          Core.insertChannel(luminance, channels, 0);
          Imgproc.cvtColor(channels, result, Imgproc.COLOR_YCrCb2RGB);
        }
      }
    } finally {
      channels.release();
      luminance.release();
      local.release();
      toneCurve.release();
      softened.release();
    }
  }

  private static void reduceShadows(Mat luminance, Mat result) {
    Mat background = new Mat();
    Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(25, 25));
    try {
      double scale = Math.min(1.0, 288.0 / Math.max(luminance.width(), luminance.height()));
      Size estimateSize = new Size(Math.max(1, Math.round(luminance.width() * scale)),
          Math.max(1, Math.round(luminance.height() * scale)));
      Imgproc.resize(luminance, background, estimateSize, 0, 0, Imgproc.INTER_AREA);
      Imgproc.morphologyEx(background, background, Imgproc.MORPH_CLOSE, kernel);
      Imgproc.GaussianBlur(background, background, new Size(0, 0), 7);
      Imgproc.resize(background, background, luminance.size(), 0, 0, Imgproc.INTER_LINEAR);
      Core.max(background, Scalar.all(140), background);
      Core.divide(luminance, background, result, 247, CvType.CV_8U);
      Core.addWeighted(luminance, 0.42, result, 0.58, 0, result);
    } finally {
      background.release();
      kernel.release();
    }
  }

  private static byte[] interpolateTones(int[] output) {
    byte[] lookup = new byte[256];
    for (int index = 1; index < TONE_INPUT.length; index++) {
      int start = TONE_INPUT[index - 1];
      int end = TONE_INPUT[index];
      for (int value = start; value <= end; value++) {
        double progress = (value - start) / (double) (end - start);
        lookup[value] = (byte) Math.round(output[index - 1] + progress * (output[index] - output[index - 1]));
      }
    }
    return lookup;
  }
}
