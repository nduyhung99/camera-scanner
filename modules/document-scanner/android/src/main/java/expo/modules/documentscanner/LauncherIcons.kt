package expo.modules.documentscanner

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

internal object LauncherIcons {
  private val ids = listOf("Blue", "Teal", "Violet", "Rose", "Sky", "Forest", "Coral", "Lime")

  fun current(context: Context): String? {
    val components = resolve(context) ?: return null
    return components.entries.firstOrNull { (id, component) ->
      when (context.packageManager.getComponentEnabledSetting(component)) {
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
        PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> id == ids.first()
        else -> false
      }
    }?.key
  }

  fun set(context: Context, id: String) {
    val components = checkNotNull(resolve(context)) { "Launcher icons are unavailable" }
    val selected = requireNotNull(components[id])
    val manager = context.packageManager
    val flags = PackageManager.DONT_KILL_APP

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      manager.setComponentEnabledSettings(components.values.map { component ->
        val state = if (component == selected) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
          else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
        PackageManager.ComponentEnabledSetting(component, state, flags)
      })
    } else {
      // Enable the new entry first so an interrupted change always leaves a launcher entry.
      manager.setComponentEnabledSetting(selected, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, flags)
      components.values.filter { it != selected }.forEach { component ->
        manager.setComponentEnabledSetting(component, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, flags)
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun resolve(context: Context): Map<String, ComponentName>? {
    val components = ids.associateWith { ComponentName(context.packageName, "${context.packageName}.CameraScannerIcon$it") }
    return try {
      components.values.forEach { context.packageManager.getActivityInfo(it, PackageManager.MATCH_DISABLED_COMPONENTS) }
      components
    } catch (_: PackageManager.NameNotFoundException) {
      null
    }
  }
}
