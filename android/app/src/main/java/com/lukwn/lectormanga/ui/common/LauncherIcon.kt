package com.lukwn.lectormanga.ui.common

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/** The icon of the launcher follows the accent: one `activity-alias` per colour, only one enabled. */
object LauncherIcon {
    fun component(context: Context, accent: Accent) =
        // The package of the code, not the applicationId: debug builds have a suffix.
        ComponentName(context.packageName, "com.lukwn.lectormanga.ui.${accent.alias}")

    /** Changes only what differs from the current state, enabling before disabling. */
    fun sync(context: Context, accent: Accent) {
        set(context, accent, enabled = true)
        Accent.entries.filter { it != accent }.forEach { set(context, it, enabled = false) }
    }

    fun isEnabled(context: Context, accent: Accent): Boolean =
        when (context.packageManager.getComponentEnabledSetting(component(context, accent))) {
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
            // As the manifest says.
            PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> accent == Accent.YELLOW
            else -> false
        }

    private fun set(context: Context, accent: Accent, enabled: Boolean) {
        if (isEnabled(context, accent) == enabled) return
        context.packageManager.setComponentEnabledSetting(
            component(context, accent),
            if (enabled) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            } else {
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED
            },
            PackageManager.DONT_KILL_APP,
        )
    }
}
