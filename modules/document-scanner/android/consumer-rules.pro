# PDFBox's optional JPEG 2000 codec is unused when exporting scanner JPEGs.
-dontwarn com.gemalto.jp2.**

# Tesseract and Leptonica look up Java members by name through JNI.
-keep class com.googlecode.tesseract.android.** { *; }
-keep class com.googlecode.leptonica.android.** { *; }
