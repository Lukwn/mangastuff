package com.lukwn.lectormanga.ui.clips

import android.view.ViewGroup
import android.widget.ImageView
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.clips.Clip

/** One whole clipping per page; Coil scales each one down to the screen. */
class ClipPagerAdapter(private val resolveUrl: (String?) -> String?) : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
    var clips: List<Clip> = emptyList()
        private set

    fun submit(newClips: List<Clip>) {
        clips = newClips
        notifyDataSetChanged()
    }

    override fun getItemCount(): Int = clips.size

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): RecyclerView.ViewHolder {
        val image = ImageView(parent.context).apply {
            layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        return object : RecyclerView.ViewHolder(image) {}
    }

    override fun onBindViewHolder(holder: RecyclerView.ViewHolder, position: Int) {
        val clip = clips[position]
        val image = holder.itemView as ImageView
        image.contentDescription =
            image.context.getString(R.string.clips_description, clip.mangaTitle, clip.chapterName, clip.page + 1)
        image.load(clip.pendingFile ?: resolveUrl(clip.imageUrl))
    }
}
