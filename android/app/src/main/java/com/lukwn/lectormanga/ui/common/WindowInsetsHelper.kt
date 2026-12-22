package com.lukwn.lectormanga.ui.common

import android.app.Activity
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

object WindowInsetsHelper {

    fun setupDarkSystemBars(activity: Activity, root: View) {
        val controller = WindowInsetsControllerCompat(activity.window, root)
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
    }

    fun applyEdgeToEdge(
        activity: Activity,
        root: View,
        topView: View? = null,
        bottomView: View? = null,
        includeIme: Boolean = false,
    ) {
        setupDarkSystemBars(activity, root)

        val rootBaseL = root.paddingLeft
        val rootBaseT = root.paddingTop
        val rootBaseR = root.paddingRight
        val rootBaseB = root.paddingBottom

        val topBaseL = topView?.paddingLeft ?: 0
        val topBaseT = topView?.paddingTop ?: 0
        val topBaseR = topView?.paddingRight ?: 0
        val topBaseB = topView?.paddingBottom ?: 0

        val botBaseL = bottomView?.paddingLeft ?: 0
        val botBaseT = bottomView?.paddingTop ?: 0
        val botBaseR = bottomView?.paddingRight ?: 0
        val botBaseB = bottomView?.paddingBottom ?: 0

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val mask = WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or
                if (includeIme) WindowInsetsCompat.Type.ime() else 0
            val bars = insets.getInsets(mask)

            if (topView != null && topView !== root) {
                topView.setPadding(topBaseL, topBaseT + bars.top, topBaseR, topBaseB)
            }
            if (bottomView != null && bottomView !== root) {
                bottomView.setPadding(botBaseL, botBaseT, botBaseR, botBaseB + bars.bottom)
            }

            root.setPadding(
                rootBaseL + bars.left,
                if (topView == null || topView === root) rootBaseT + bars.top else rootBaseT,
                rootBaseR + bars.right,
                if (bottomView == null || bottomView === root) rootBaseB + bars.bottom else rootBaseB,
            )
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(root)
    }
}
