package com.lukwn.lectormanga.data.clips

import kotlinx.serialization.Serializable

/** A rectangle in fractions (0..1) of a page. */
@Serializable
data class Area(val x: Float, val y: Float, val width: Float, val height: Float)
