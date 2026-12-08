package expo.modules.documentscanner;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import org.opencv.core.Core;
import org.opencv.core.CvType;
import org.opencv.core.Mat;
import org.opencv.core.MatOfPoint;
import org.opencv.core.MatOfPoint2f;
import org.opencv.core.Point;
import org.opencv.core.Size;
import org.opencv.imgproc.Imgproc;

final class DocumentCornerDetector {
  private static final int MAX_EDGE = 720;
  private static final double[] POLYGON_TOLERANCES = {0.02, 0.033, 0.045};

  private DocumentCornerDetector() {}

  /** Input is an upright RGB image. Returns clockwise, normalized corners starting at top left. */
  static double[] detect(Mat rgb) {
    double scale = Math.min(1.0, (double) MAX_EDGE / Math.max(rgb.cols(), rgb.rows()));
    Mat image = new Mat();
    Mat gray = new Mat();
    Mat hsv = new Mat();
    Mat saturation = new Mat();
    Mat edges = new Mat();
    Mat colorEdges = new Mat();
    Mat nearbyEdges = new Mat();
    Mat closed = new Mat();
    Mat colorRegions = new Mat();
    Mat hierarchy = new Mat();
    Mat kernel = Imgproc.getStructuringElement(Imgproc.MORPH_RECT, new Size(5, 5));
    List<MatOfPoint> contours = new ArrayList<>();
    List<MatOfPoint> regionContours = new ArrayList<>();
    try {
      Imgproc.resize(rgb, image, new Size(), scale, scale, Imgproc.INTER_AREA);
      int width = image.cols();
      int height = image.rows();
      if (Math.min(width, height) < 32) return null;

      Imgproc.cvtColor(image, gray, Imgproc.COLOR_RGB2GRAY);
      Imgproc.GaussianBlur(gray, gray, new Size(5, 5), 0);
      Imgproc.Canny(gray, edges, 22, 65);

      // Saturation adds boundaries that have similar brightness, such as a blue frame on wood.
      Imgproc.cvtColor(image, hsv, Imgproc.COLOR_RGB2HSV);
      Core.extractChannel(hsv, saturation, 1);
      Imgproc.GaussianBlur(saturation, saturation, new Size(5, 5), 0);
      Imgproc.Canny(saturation, colorEdges, 28, 80);
      Core.max(edges, colorEdges, edges);

      Imgproc.dilate(edges, nearbyEdges, kernel);
      Imgproc.morphologyEx(edges, closed, Imgproc.MORPH_CLOSE, kernel);
      Imgproc.findContours(closed, contours, hierarchy, Imgproc.RETR_LIST, Imgproc.CHAIN_APPROX_NONE);

      // A colored surround can have stronger inner edges than its rounded exterior.
      // Its contiguous saturated region supplies an additional outer contour.
      double saturationThreshold = Imgproc.threshold(
          saturation, colorRegions, 0, 255, Imgproc.THRESH_BINARY | Imgproc.THRESH_OTSU);
      Imgproc.threshold(saturation, colorRegions, Math.max(48, saturationThreshold), 255, Imgproc.THRESH_BINARY);
      Imgproc.morphologyEx(colorRegions, colorRegions, Imgproc.MORPH_CLOSE, kernel);
      Imgproc.findContours(colorRegions, regionContours, hierarchy, Imgproc.RETR_EXTERNAL, Imgproc.CHAIN_APPROX_NONE);

      byte[] edgeMap = new byte[width * height];
      nearbyEdges.get(0, 0, edgeMap);

      double bestScore = 0;
      Point[] best = null;
      List<MatOfPoint> candidates = new ArrayList<>(contours);
      candidates.addAll(regionContours);
      for (MatOfPoint contour : candidates) {
        if (Math.abs(Imgproc.contourArea(contour)) < width * height * 0.07) continue;
        Point[] boundary = contour.toArray();
        MatOfPoint2f curve = new MatOfPoint2f(boundary);
        MatOfPoint2f approximation = new MatOfPoint2f();
        try {
          double perimeter = Imgproc.arcLength(curve, true);
          for (double tolerance : POLYGON_TOLERANCES) {
            Imgproc.approxPolyDP(curve, approximation, perimeter * tolerance, true);
            if (approximation.total() != 4) continue;
            Point[] points = refineCorners(approximation.toArray(), boundary, Math.min(width, height));
            if (points == null) continue;
            double score = score(points, edgeMap, width, height);
            if (score > bestScore) {
              bestScore = score;
              best = points;
            }
          }
        } finally {
          curve.release();
          approximation.release();
        }
      }
      return best == null ? null : normalizedCorners(best, width, height);
    } finally {
      for (MatOfPoint contour : contours) contour.release();
      for (MatOfPoint contour : regionContours) contour.release();
      for (Mat mat : new Mat[]{image, gray, hsv, saturation, edges, colorEdges, nearbyEdges, closed, colorRegions, hierarchy, kernel}) {
        mat.release();
      }
    }
  }

  private static Point[] refineCorners(Point[] corners, Point[] boundary, int imageShortEdge) {
    // Fit the straight sections of each contour, then intersect them to recover rounded corners.
    float[][] lines = new float[4][4];
    MatOfPoint2f samples = new MatOfPoint2f();
    Mat line = new Mat(4, 1, CvType.CV_32F);
    try {
      for (int i = 0; i < 4; i++) {
        Point a = corners[i];
        Point b = corners[(i + 1) % 4];
        double dx = b.x - a.x;
        double dy = b.y - a.y;
        double length = Math.hypot(dx, dy);
        if (length < imageShortEdge * 0.12) return null;
        List<Point> edge = new ArrayList<>();
        for (Point p : boundary) {
          double x = p.x - a.x;
          double y = p.y - a.y;
          double position = (x * dx + y * dy) / (length * length);
          double distance = Math.abs(x * dy - y * dx) / length;
          if (position >= 0.12 && position <= 0.88 && distance < imageShortEdge * 0.035) {
            edge.add(p);
          }
        }
        if (edge.size() < length * 0.25) return null;
        samples.fromList(edge);
        Imgproc.fitLine(samples, line, Imgproc.DIST_WELSCH, 0, 0.01, 0.01);
        line.get(0, 0, lines[i]);
      }
    } finally {
      samples.release();
      line.release();
    }

    Point[] refined = new Point[4];
    for (int i = 0; i < 4; i++) {
      float[] first = lines[(i + 3) % 4];
      float[] second = lines[i];
      double cross = first[0] * second[1] - first[1] * second[0];
      if (Math.abs(cross) < 0.45) return null;
      double offset = ((second[2] - first[2]) * second[1] - (second[3] - first[3]) * second[0]) / cross;
      refined[i] = new Point(first[2] + offset * first[0], first[3] + offset * first[1]);
    }
    return refined;
  }

  private static double score(Point[] points, byte[] edgeMap, int width, int height) {
    double coverage = Math.abs(signedArea(points)) / (width * height);
    if (coverage < 0.08 || coverage > 0.96) return 0;

    double direction = Math.signum(signedArea(points));
    double edgeSupport = 0;
    for (int i = 0; i < 4; i++) {
      Point a = points[i];
      Point b = points[(i + 1) % 4];
      Point c = points[(i + 2) % 4];
      // Avoid proposing crops that follow the image border or contain crossed/acute corners.
      if (a.x <= 2 || a.y <= 2 || a.x >= width - 3 || a.y >= height - 3) return 0;
      double cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (direction * cross / (width * height) < 0.006) return 0;
      double edges = Math.hypot(a.x - b.x, a.y - b.y) * Math.hypot(b.x - c.x, b.y - c.y);
      if (Math.abs(cross / edges) < 0.45) return 0;

      int hits = 0;
      for (int sample = 1; sample <= 24; sample++) {
        double progress = sample / 25.0;
        int x = (int) Math.round(a.x + (b.x - a.x) * progress);
        int y = (int) Math.round(a.y + (b.y - a.y) * progress);
        if (edgeMap[y * width + x] != 0) hits++;
      }
      if (hits < 12) return 0;
      edgeSupport += hits / 24.0;
    }
    double averageSupport = edgeSupport / 4;
    return averageSupport < 0.72 ? 0 : coverage * averageSupport;
  }

  private static double signedArea(Point[] points) {
    double area = 0;
    for (int i = 0; i < points.length; i++) {
      Point a = points[i];
      Point b = points[(i + 1) % points.length];
      area += a.x * b.y - b.x * a.y;
    }
    return area / 2;
  }

  private static double[] normalizedCorners(Point[] points, int width, int height) {
    if (signedArea(points) < 0) Collections.reverse(java.util.Arrays.asList(points));
    int topLeft = 0;
    for (int i = 1; i < 4; i++) {
      if ((points[i].x - points[topLeft].x) / width + (points[i].y - points[topLeft].y) / height < 0) {
        topLeft = i;
      }
    }
    double[] result = new double[8];
    for (int i = 0; i < 4; i++) {
      Point point = points[(topLeft + i) % 4];
      result[2 * i] = point.x / width;
      result[2 * i + 1] = point.y / height;
    }
    return result;
  }
}
