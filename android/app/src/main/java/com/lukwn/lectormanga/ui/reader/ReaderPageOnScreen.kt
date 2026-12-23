package com.lukwn.lectormanga.ui.reader

import com.lukwn.lectormanga.data.clips.Area
import com.lukwn.lectormanga.ui.reader.clipping.ScreenRect
import com.lukwn.lectormanga.ui.reader.clipping.Size
import com.lukwn.lectormanga.ui.reader.clipping.SourcePage
import com.lukwn.lectormanga.ui.reader.clipping.WHOLE_PAGE
import java.io.File

/** A loaded page as a reading view is showing it, in pixels of the reader. */
class ReaderPageOnScreen(
    val index: Int,
    val file: File,
    override val rect: ScreenRect,
    override val natural: Size,
    override val cascade: Boolean,
    override val trim: Area = WHOLE_PAGE,
) : SourcePage
