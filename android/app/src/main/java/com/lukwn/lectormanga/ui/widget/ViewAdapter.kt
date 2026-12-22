package com.lukwn.lectormanga.ui.widget

import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.RecyclerView

/**
 * One fixed view as a row, so that what goes above a list scrolls with it. The alternative,
 * a list inside a ScrollView, creates every row at once.
 */
class ViewAdapter(private val view: View) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
    override fun getItemCount(): Int = 1

    override fun getItemViewType(position: Int): Int = view.id

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        (view.parent as? ViewGroup)?.removeView(view)
        return object : RecyclerView.ViewHolder(view) {}.apply { setIsRecyclable(false) }
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) = Unit
}
