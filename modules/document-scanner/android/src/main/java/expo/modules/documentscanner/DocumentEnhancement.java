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
  private static final int[] BALANCED_TONES = {0, 14, 40, 91, 144, 190, 225, 255};
  private static final int[] LOW_LIGHT_TONES = {0, 14, 43, 105, 193, 231, 247, 255};
  private static final int[] DETAIL_TONES = {0, 14, 39, 86, 147, 203, 236, 255};
  private static final int[] BRIGHT_TONES = {0, 27, 65, 110, 163, 208, 239, 255};
  private static final int[] PAPER_TONES = {0, 13, 38, 80, 144, 208, 244, 255};

  enum Filter {
    ENHANCED("enhanced"), BOOSTED("boosted"), BRIGHT("bright"), PAPER("paper"),
    GRAYSCALE("grayscale"), MONOCHROME("monochrome");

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
      double exposure = 0;
      if (filter == Filter.ENHANCED) {
        exposure = balanceLighting(luminance, channels, local);
      } else if (filter == Filter.BOOSTED || filter == Filter.PAPER || filter == Filter.MONOCHROME) {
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
        case ENHANCED -> BALANCED_TONES;
        case BRIGHT -> BRIGHT_TONES;
        case BOOSTED, PAPER, MONOCHROME -> PAPER_TONES;
        default -> DETAIL_TONES;
      };
      toneCurve.create(1, 256, CvType.CV_8UC1);
      toneCurve.put(0, 0, interpolateTones(tones, exposure));
      Core.LUT(local, toneCurve, luminance);
      if (filter == Filter.BOOSTED) measureDarkStrokes(luminance, local);

      double radius = Math.max(0.65, Math.min(1.2, Math.max(rgb.width(), rgb.height()) / 1700.0));
      double sharpness = filter == Filter.BRIGHT ? 0.28 : 0.65;
      Imgproc.GaussianBlur(luminance, softened, new Size(0, 0), radius);
      Core.addWeighted(luminance, 1 + sharpness, softened, -sharpness, 0, luminance);
      if (filter == Filter.BOOSTED) Core.subtract(luminance, local, luminance);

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

  private static void measureDarkStrokes(Mat luminance, Mat strength) {
    int longEdge = Math.max(luminance.cols(), luminance.rows());
    int size = Math.max(3, Math.min(13, longEdge / 190)) | 1;
    Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_ELLIPSE, new Size(size, size));
    try {
      // Measure narrow, dark marks against their local background. Leave faint grid lines alone.
      Imgproc.morphologyEx(luminance, strength, Imgproc.MORPH_BLACKHAT, kernel);
      Core.subtract(strength, Scalar.all(16), strength);
      strength.convertTo(strength, CvType.CV_8U, 0.62);
      Core.min(strength, Scalar.all(24), strength);
    } finally {
      kernel.release();
    }
  }

  private static double balanceLighting(Mat luminance, Mat channels, Mat result) {
    Mat background = estimateBackground(luminance);
    Mat protection = new Mat();
    Mat chroma = new Mat();
    try {
      int reference = upperBackgroundLevel(background);
      // Raise darker areas toward the lit background, with a bounded gain and a small dead band.
      double target = Math.max(1, reference - 8);
      Imgproc.resize(background, background, luminance.size(), 0, 0, Imgproc.INTER_LINEAR);
      Core.min(background, Scalar.all(target), background);
      Core.max(background, Scalar.all(Math.max(1, target * 0.62)), background);
      Core.divide(luminance, background, result, target, CvType.CV_8U);
      Core.subtract(result, luminance, result);

      // Reduce the correction on saturated objects such as a card holder, or colored ink.
      Core.extractChannel(channels, protection, 1);
      Core.extractChannel(channels, chroma, 2);
      Core.absdiff(protection, Scalar.all(128), protection);
      Core.absdiff(chroma, Scalar.all(128), chroma);
      Core.max(protection, chroma, protection);
      protection.convertTo(protection, CvType.CV_8U, -5.5, 387);
      Core.max(protection, Scalar.all(51), protection);
      Core.multiply(result, protection, result, 0.65 / 255);
      Core.add(luminance, result, result);

      // Only add global exposure when the naturally lit part of the page is dim.
      return Math.max(0, Math.min(1, (226 - reference) / 78.0));
    } finally {
      background.release();
      protection.release();
      chroma.release();
    }
  }

  private static int upperBackgroundLevel(Mat background) {
    byte[] pixels = new byte[background.rows() * background.cols()];
    background.get(0, 0, pixels);
    int[] histogram = new int[256];
    for (byte pixel : pixels) histogram[pixel & 255]++;
    int remaining = (int) Math.ceil(pixels.length * 0.80);
    for (int level = 0; level < histogram.length; level++) {
      remaining -= histogram[level];
      if (remaining <= 0) return level;
    }
    return 255;
  }

  private static void reduceShadows(Mat luminance, Mat result) {
    Mat background = estimateBackground(luminance);
    try {
      Imgproc.resize(background, background, luminance.size(), 0, 0, Imgproc.INTER_LINEAR);
      Core.max(background, Scalar.all(140), background);
      Core.divide(luminance, background, result, 247, CvType.CV_8U);
      Core.addWeighted(luminance, 0.42, result, 0.58, 0, result);
    } finally {
      background.release();
    }
  }

  private static Mat estimateBackground(Mat luminance) {
    Mat background = new Mat();
    Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(25, 25));
    try {
      double scale = Math.min(1.0, 288.0 / Math.max(luminance.width(), luminance.height()));
      Size estimateSize = new Size(Math.max(1, Math.round(luminance.width() * scale)),
          Math.max(1, Math.round(luminance.height() * scale)));
      Imgproc.resize(luminance, background, estimateSize, 0, 0, Imgproc.INTER_AREA);
      Imgproc.morphologyEx(background, background, Imgproc.MORPH_CLOSE, kernel);
      Imgproc.GaussianBlur(background, background, new Size(0, 0), 7);
      return background;
    } catch (RuntimeException error) {
      background.release();
      throw error;
    } finally {
      kernel.release();
    }
  }

  private static byte[] interpolateTones(int[] output, double exposure) {
    byte[] lookup = new byte[256];
    for (int index = 1; index < TONE_INPUT.length; index++) {
      int start = TONE_INPUT[index - 1];
      int end = TONE_INPUT[index];
      for (int value = start; value <= end; value++) {
        double progress = (value - start) / (double) (end - start);
        double base = output[index - 1] + progress * (output[index] - output[index - 1]);
        double lifted = LOW_LIGHT_TONES[index - 1]
            + progress * (LOW_LIGHT_TONES[index] - LOW_LIGHT_TONES[index - 1]);
        lookup[value] = (byte) Math.round(base + exposure * (lifted - base));
      }
    }
    return lookup;
  }
}
