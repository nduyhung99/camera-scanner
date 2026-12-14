package expo.modules.documentscanner

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import kotlin.math.roundToInt

internal class LiveDocumentOverlay(context: Context, private val localized: Context) : FrameLayout(context) {
  private val outline = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = ContextCompat.getColor(context, R.color.document_scanner_camera_outline)
    style = Paint.Style.STROKE
    strokeWidth = dp(2).toFloat()
  }
  private val outlineBacking = Paint(outline).apply {
    color = ContextCompat.getColor(context, R.color.document_scanner_camera_background)
    strokeWidth = dp(4).toFloat()
  }
  private val tint = Paint().apply { color = Color.argb(47, 0, 0, 0) }
  private val polygon = Path()
  private val outside = Path().apply { fillType = Path.FillType.EVEN_ODD }
  private val handleSize = dp(44)
  private var corners: DoubleArray? = null
  private var editable = false
  private val handles = listOf(
    R.string.live_camera_corner_top_left, R.string.live_camera_corner_top_right,
    R.string.live_camera_corner_bottom_right, R.string.live_camera_corner_bottom_left
  ).mapIndexed { index, label -> createHandle(index, localized.getString(label)) }

  init {
    setWillNotDraw(false)
    clipChildren = false
    clipToPadding = false
    for (handle in handles) addView(handle, LayoutParams(handleSize, handleSize))
  }

  fun showFrame(points: DoubleArray?, editable: Boolean) {
    corners = points?.copyOf()
    this.editable = editable
    positionHandles()
    invalidate()
  }

  fun currentCorners(): DoubleArray? = corners?.copyOf()

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    positionHandles()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val points = corners ?: return
    polygon.reset()
    polygon.moveTo((points[0] * width).toFloat(), (points[1] * height).toFloat())
    for (i in 1..3) {
      polygon.lineTo((points[i * 2] * width).toFloat(), (points[i * 2 + 1] * height).toFloat())
    }
    polygon.close()
    outside.reset()
    outside.addRect(0f, 0f, width.toFloat(), height.toFloat(), Path.Direction.CW)
    outside.addPath(polygon)
    canvas.drawPath(outside, tint)
    canvas.drawPath(polygon, outlineBacking)
    canvas.drawPath(polygon, outline)
  }

  private fun positionHandles() {
    val points = corners
    for ((i, handle) in handles.withIndex()) {
      handle.visibility = if (editable && points != null) VISIBLE else GONE
      if (points != null) {
        handle.translationX = (points[i * 2] * width).toFloat() - handleSize / 2f
        handle.translationY = (points[i * 2 + 1] * height).toFloat() - handleSize / 2f
      }
    }
  }

  @SuppressLint("ClickableViewAccessibility")
  private fun createHandle(index: Int, name: String): View = FrameLayout(context).apply {
    contentDescription = name
    isFocusable = true
    isClickable = true
    addView(View(context).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(ContextCompat.getColor(context, R.color.document_scanner_accent))
        setStroke(dp(2), ContextCompat.getColor(context, R.color.document_scanner_on_accent))
      }
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }, LayoutParams(dp(18), dp(18), Gravity.CENTER))

    var touchX = 0f
    var touchY = 0f
    var startX = 0.0
    var startY = 0.0
    setOnTouchListener { view, event ->
      val points = corners ?: return@setOnTouchListener false
      if (!editable || this@LiveDocumentOverlay.width == 0 || this@LiveDocumentOverlay.height == 0) {
        return@setOnTouchListener false
      }
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          touchX = event.rawX
          touchY = event.rawY
          startX = points[index * 2]
          startY = points[index * 2 + 1]
          true
        }
        MotionEvent.ACTION_MOVE -> {
          moveCorner(index,
            startX + (event.rawX - touchX) / this@LiveDocumentOverlay.width,
            startY + (event.rawY - touchY) / this@LiveDocumentOverlay.height)
          true
        }
        MotionEvent.ACTION_UP -> { view.performClick(); true }
        MotionEvent.ACTION_CANCEL -> true
        else -> false
      }
    }

    for ((label, dx, dy) in listOf(
      Triple(R.string.live_camera_move_left, -0.025, 0.0), Triple(R.string.live_camera_move_right, 0.025, 0.0),
      Triple(R.string.live_camera_move_up, 0.0, -0.025), Triple(R.string.live_camera_move_down, 0.0, 0.025)
    )) {
      ViewCompat.addAccessibilityAction(this, localized.getString(label)) { _, _ ->
        val points = corners
        if (!editable || points == null) false
        else {
          moveCorner(index, points[index * 2] + dx, points[index * 2 + 1] + dy)
          true
        }
      }
    }
  }

  private fun moveCorner(index: Int, x: Double, y: Double) {
    val updated = corners?.copyOf() ?: return
    updated[index * 2] = x.coerceIn(0.025, 0.975)
    updated[index * 2 + 1] = y.coerceIn(0.025, 0.975)
    if (validDocumentCorners(updated.asList())) showFrame(updated, editable = true)
  }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).roundToInt()
}
