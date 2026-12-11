# PDFBox's optional JPEG 2000 codec is unused when exporting scanner JPEGs.
-dontwarn com.gemalto.jp2.**

# ML Kit discovers these registrars by name from manifest metadata and calls their constructors via reflection.
-keep class com.google.mlkit.** implements com.google.firebase.components.ComponentRegistrar {
    public <init>();
}

# Tesseract and Leptonica look up Java members by name through JNI.
-keep class com.googlecode.tesseract.android.** { *; }
-keep class com.googlecode.leptonica.android.** { *; }
