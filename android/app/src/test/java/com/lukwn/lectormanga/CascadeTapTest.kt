package com.lukwn.lectormanga

import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.FragmentActivity
import androidx.recyclerview.widget.RecyclerView
import com.lukwn.lectormanga.ui.reader.CascadeReaderView
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = LectorMangaApp::class)
class CascadeTapTest {
    /** Regression: page images block interception, and tapping them did not show the controls. */
    @Test
    fun tappingAPageThatBlocksInterceptionTogglesTheControls() {
        val activity = Robolectric.buildActivity(FragmentActivity::class.java).setup().get()
        val reader = CascadeReaderView(activity)
        var toggles = 0
        reader.onToggleHud = { toggles++ }
        val list = reader.getChildAt(0) as RecyclerView
        list.adapter = object : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
            override fun getItemCount() = 1
            override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) = Unit
            override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
                val page = View(parent.context)
                page.layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1000)
                page.setOnTouchListener { view, _ ->
                    view.parent.requestDisallowInterceptTouchEvent(true)
                    true
                }
                return object : RecyclerView.ViewHolder(page) {}
            }
        }
        reader.measure(
            View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(1000, View.MeasureSpec.EXACTLY),
        )
        reader.layout(0, 0, 600, 1000)

        reader.dispatchTouchEvent(MotionEvent.obtain(0, 0, MotionEvent.ACTION_DOWN, 300f, 500f, 0))
        reader.dispatchTouchEvent(MotionEvent.obtain(0, 40, MotionEvent.ACTION_UP, 300f, 500f, 0))
        assertEquals(1, toggles)
    }
}
