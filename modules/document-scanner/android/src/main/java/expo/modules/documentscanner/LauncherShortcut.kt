package expo.modules.documentscanner

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.drawable.Icon
import android.os.Build
import androidx.annotation.RequiresApi

internal object LauncherShortcut {
  private const val ID = "camera-scanner-custom-color"
  private val hexColor = Regex("#[0-9A-Fa-f]{6}")

  fun canPin(context: Context): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
      context.getSystemService(ShortcutManager::class.java)?.isRequestPinShortcutSupported == true

  fun pinOrUpdate(context: Context, hex: String): String {
    require(hexColor.matches(hex)) { "Expected a six-digit HEX color" }
    check(Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && canPin(context)) {
      "This launcher does not support pinned shortcuts"
    }

    val manager = checkNotNull(context.getSystemService(ShortcutManager::class.java))
    val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      .setClassName(context.packageName, "${context.packageName}.MainActivity")
    val shortcut = ShortcutInfo.Builder(context, ID)
      .setShortLabel(context.applicationInfo.loadLabel(context.packageManager))
      .setIntent(intent)
      .setIcon(drawIcon(context, Color.parseColor(hex)))
      .build()

    if (manager.pinnedShortcuts.any { it.id == ID }) {
      check(manager.updateShortcuts(listOf(shortcut))) { "Unable to update the pinned shortcut" }
      return "updated"
    }
    check(manager.requestPinShortcut(shortcut, null)) { "Unable to request a pinned shortcut" }
    return "requested"
  }

  @RequiresApi(Build.VERSION_CODES.O)
  private fun drawIcon(context: Context, background: Int): Icon {
    val resources = context.resources
    val drawable = resources.getIdentifier("camera_scanner_mark", "drawable", context.packageName)
    val mark = checkNotNull(BitmapFactory.decodeResource(resources, drawable))
    val bitmap = Bitmap.createBitmap(mark.width, mark.height, Bitmap.Config.ARGB_8888)
    val ink = if (Color.luminance(background) > 0.17913f) Color.BLACK else Color.WHITE
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
      colorFilter = PorterDuffColorFilter(ink, PorterDuff.Mode.SRC_IN)
    }
    Canvas(bitmap).apply {
      drawColor(background)
      drawBitmap(mark, 0f, 0f, paint)
    }
    return Icon.createWithAdaptiveBitmap(bitmap)
  }
}
