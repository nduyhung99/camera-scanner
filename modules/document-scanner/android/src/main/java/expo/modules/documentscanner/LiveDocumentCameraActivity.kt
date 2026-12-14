package expo.modules.documentscanner

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.doOnLayout
import androidx.lifecycle.Lifecycle
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.roundToInt

internal class LiveDocumentCameraActivity : ComponentActivity() {
  private lateinit var localized: Context
  private lateinit var preview: PreviewView
  private lateinit var overlay: LiveDocumentOverlay
  private lateinit var hint: TextView
  private lateinit var editButton: Button
  private lateinit var shutter: Button
  private lateinit var closeButton: Button
  private val analyzer = Executors.newSingleThreadExecutor()
  private val autoCapture = DocumentAutoCapture()
  private var analysis: ImageAnalysis? = null
  private var capture: ImageCapture? = null

  @Volatile private var autoDetect = true
  private var autoCaptureEnabled = false
  private var capturing = false
  private var lastAnalyzed = -ANALYSIS_INTERVAL_MS
  private var lastDetected = 0L
  @Volatile private var frameGeneration = 0
  @Volatile private var detectorFailed = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    autoCaptureEnabled = intent.getBooleanExtra(EXTRA_AUTO_CAPTURE, false)
    val locale = Locale.forLanguageTag(if (intent.getStringExtra(EXTRA_LANGUAGE) == "en") "en" else "vi")
    localized = createConfigurationContext(Configuration(resources.configuration).apply { setLocale(locale) })
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      cameraUnavailable()
      return
    }
    WindowCompat.setDecorFitsSystemWindows(window, false)
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = false
      isAppearanceLightNavigationBars = false
    }
    setContentView(createScreen())
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (!capturing) finish()
      }
    })
    preview.doOnLayout { startCamera() }
  }

  private fun createScreen(): LinearLayout {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(ContextCompat.getColor(context, R.color.document_scanner_camera_background))
    }
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      insets
    }

    val header = LinearLayout(this).apply {
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(16), dp(12), dp(16), dp(12))
    }
    closeButton = button(localized.getString(R.string.live_camera_cancel)) { if (!capturing) finish() }
    header.addView(closeButton)
    header.addView(TextView(this).apply {
      text = localized.getString(R.string.live_camera_title)
      textSize = 24f
      setTypeface(typeface, android.graphics.Typeface.BOLD)
      setTextColor(ContextCompat.getColor(context, R.color.document_scanner_on_accent))
      setPadding(dp(12), 0, 0, 0)
    })
    root.addView(header, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

    val cameraArea = FrameLayout(this)
    preview = PreviewView(this).apply {
      implementationMode = PreviewView.ImplementationMode.COMPATIBLE
      scaleType = PreviewView.ScaleType.FILL_CENTER
      setBackgroundColor(Color.BLACK)
      importantForAccessibility = android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    overlay = LiveDocumentOverlay(this, localized)
    cameraArea.addView(preview, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    cameraArea.addView(overlay, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    root.addView(cameraArea, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))

    hint = TextView(this).apply {
      text = localized.getString(R.string.live_camera_opening)
      textSize = 15f
      gravity = Gravity.CENTER
      setLines(2)
      setTextColor(ContextCompat.getColor(context, R.color.document_scanner_on_accent))
      setPadding(dp(16), dp(10), dp(16), dp(4))
    }
    root.addView(hint, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    val controls = LinearLayout(this).apply {
      gravity = Gravity.CENTER
      setPadding(dp(16), dp(6), dp(16), dp(10))
    }
    editButton = button(localized.getString(R.string.live_camera_adjust), action = ::toggleEdit).apply { isEnabled = false }
    shutter = button(localized.getString(R.string.live_camera_shutter), primary = true, action = ::takePhoto).apply { isEnabled = false }
    controls.addView(editButton, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginEnd = dp(8) })
    controls.addView(shutter, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    root.addView(controls, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
    return root
  }

  private fun startCamera() {
    val future = ProcessCameraProvider.getInstance(this)
    future.addListener({
      if (isFinishing || isDestroyed) return@addListener
      try {
        val cameraProvider = future.get()
        val rotation = preview.display.rotation
        val cameraPreview = Preview.Builder().setTargetRotation(rotation).build().also {
          it.setSurfaceProvider(preview.surfaceProvider)
        }
        val still = ImageCapture.Builder()
          .setTargetRotation(rotation)
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .build()
        val frames = ImageAnalysis.Builder()
          .setTargetRotation(rotation)
          .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(
            ResolutionStrategy(Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)
          ).build())
          .build()
        frames.setAnalyzer(analyzer, ::analyze)
        val useCases = UseCaseGroup.Builder()
          .setViewPort(requireNotNull(preview.viewPort))
          .addUseCase(cameraPreview)
          .addUseCase(still)
          .addUseCase(frames)
          .build()
        analysis = frames
        capture = still
        cameraProvider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, useCases)
        preview.previewStreamState.observe(this) { stream ->
          val ready = stream == PreviewView.StreamState.STREAMING && !capturing
          if (!ready) autoCapture.reset()
          shutter.isEnabled = ready
          editButton.isEnabled = ready
          if (ready && autoDetect) hint.text = cameraHint()
        }
      } catch (error: Exception) {
        Log.w("CameraDocumentScanner", "Could not open the document camera", error)
        cameraUnavailable()
      }
    }, ContextCompat.getMainExecutor(this))
  }

  private fun analyze(image: ImageProxy) {
    try {
      val now = SystemClock.elapsedRealtime()
      if (!autoDetect || detectorFailed || now - lastAnalyzed < ANALYSIS_INTERVAL_MS) return
      val generation = frameGeneration
      lastAnalyzed = now
      val detected = try {
        detectCameraFrame(image)
      } catch (error: Exception) {
        disableDetection(error)
        return
      } catch (error: LinkageError) {
        disableDetection(error)
        return
      }
      runOnUiThread {
        if (isFinishing || isDestroyed || !autoDetect || generation != frameGeneration ||
          !lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
        ) return@runOnUiThread

        if (detected != null) {
          lastDetected = now
          val previous = overlay.currentCorners()
          // Smooth small movements without dragging the outline behind a newly framed page.
          val frame = if (previous != null && previous.indices.all { abs(previous[it] - detected[it]) < 0.055 }) {
            DoubleArray(detected.size) { i -> previous[i] * 0.4 + detected[i] * 0.6 }
              .takeIf { validDocumentCorners(it.asList()) } ?: detected
          } else detected
          overlay.showFrame(frame, editable = false)
          hint.text = if (autoCaptureEnabled) localized.getString(R.string.live_camera_hold)
            else localized.getString(R.string.live_camera_detected)
        } else if (now - lastDetected > STALE_FRAME_MS) {
          overlay.showFrame(null, editable = false)
          hint.text = cameraHint()
        }
        if (autoCaptureEnabled && shutter.isEnabled && SystemClock.elapsedRealtime() - now <= STALE_FRAME_MS &&
          autoCapture.shouldCapture(detected, now)
        ) {
          takePhoto()
        }
      }
    } finally {
      image.close()
    }
  }

  private fun disableDetection(error: Throwable) {
    if (detectorFailed) return
    detectorFailed = true
    Log.w("CameraDocumentScanner", "Could not detect a live outline", error)
    runOnUiThread {
      if (isFinishing || isDestroyed || !autoDetect) return@runOnUiThread
      autoCapture.reset()
      hint.text = cameraHint()
    }
  }

  private fun cameraHint() = when {
    detectorFailed -> localized.getString(R.string.live_camera_use_shutter)
    autoCaptureEnabled -> localized.getString(R.string.live_camera_place_auto)
    else -> localized.getString(R.string.live_camera_place)
  }

  private fun toggleEdit() {
    if (capturing) return
    frameGeneration++
    autoCapture.reset()
    if (autoDetect) {
      autoDetect = false
      val frame = overlay.currentCorners() ?: doubleArrayOf(.08, .08, .92, .08, .92, .92, .08, .92)
      overlay.showFrame(frame, editable = true)
      editButton.text = localized.getString(R.string.live_camera_detect)
      hint.text = localized.getString(R.string.live_camera_drag)
    } else {
      overlay.showFrame(null, editable = false)
      autoDetect = true
      editButton.text = localized.getString(R.string.live_camera_adjust)
      hint.text = cameraHint()
    }
  }

  private fun takePhoto() {
    val camera = capture ?: return
    if (capturing) return
    val wasAutomatic = autoDetect
    val points = if (wasAutomatic) null else overlay.currentCorners()
    frameGeneration++
    autoCapture.reset()
    autoDetect = false
    capturing = true
    editButton.isEnabled = false
    shutter.isEnabled = false
    closeButton.isEnabled = false
    overlay.showFrame(overlay.currentCorners(), editable = false)
    hint.text = localized.getString(R.string.live_camera_capturing)

    val file = try {
      File.createTempFile("live-document-", ".jpg", cacheDir)
    } catch (error: Exception) {
      captureFailed(wasAutomatic, points, error)
      return
    }
    camera.takePicture(
      ImageCapture.OutputFileOptions.Builder(file).build(),
      ContextCompat.getMainExecutor(this),
      object : ImageCapture.OnImageSavedCallback {
        override fun onImageSaved(result: ImageCapture.OutputFileResults) {
          if (isDestroyed || isFinishing) {
            file.delete()
            return
          }
          val resultIntent = Intent().putExtra(EXTRA_PHOTO_URI, Uri.fromFile(file).toString())
          if (points != null) resultIntent.putExtra(EXTRA_MANUAL_CORNERS, points)
          setResult(RESULT_OK, resultIntent)
          finish()
        }

        override fun onError(error: ImageCaptureException) {
          file.delete()
          if (!isDestroyed && !isFinishing) captureFailed(wasAutomatic, points, error)
        }
      }
    )
  }

  private fun captureFailed(wasAutomatic: Boolean, points: DoubleArray?, error: Exception) {
    Log.w("CameraDocumentScanner", "Could not save the camera photo", error)
    capturing = false
    autoCaptureEnabled = false
    autoDetect = wasAutomatic
    overlay.showFrame(points, editable = !wasAutomatic)
    hint.text = localized.getString(R.string.live_camera_failure)
    shutter.isEnabled = true
    editButton.isEnabled = true
    closeButton.isEnabled = true
  }

  private fun cameraUnavailable() {
    setResult(RESULT_FIRST_USER)
    finish()
  }

  override fun onPause() {
    frameGeneration++
    autoCapture.reset()
    super.onPause()
  }

  override fun onDestroy() {
    autoDetect = false
    analysis?.clearAnalyzer()
    analyzer.shutdown()
    super.onDestroy()
  }

  private fun button(label: String, primary: Boolean = false, action: () -> Unit) = Button(this).apply {
    text = label
    isAllCaps = false
    minHeight = dp(48)
    textSize = 15f
    val enabledBackground = if (primary) R.color.document_scanner_accent else R.color.document_scanner_camera_button
    backgroundTintList = buttonColors(enabledBackground, R.color.document_scanner_camera_button_disabled)
    setTextColor(buttonColors(R.color.document_scanner_on_accent, R.color.document_scanner_camera_text_disabled))
    setOnClickListener { action() }
  }

  private fun buttonColors(enabled: Int, disabled: Int) = ColorStateList(
    arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
    intArrayOf(ContextCompat.getColor(this, disabled), ContextCompat.getColor(this, enabled))
  )

  private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()

  companion object {
    const val EXTRA_PHOTO_URI = "camera-scanner.photo-uri"
    const val EXTRA_MANUAL_CORNERS = "camera-scanner.manual-corners"
    const val EXTRA_LANGUAGE = "camera-scanner.language"
    const val EXTRA_AUTO_CAPTURE = "camera-scanner.auto-capture"
    private const val ANALYSIS_INTERVAL_MS = 240L
    private const val STALE_FRAME_MS = 750L
  }
}
