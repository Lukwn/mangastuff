package com.lukwn.lectormanga.ui.common

import kotlin.properties.ReadWriteProperty
import kotlin.reflect.KMutableProperty1
import kotlin.reflect.KProperty

/** A field of a screen that lives in its view model, so it survives a rotation. */
fun <M, T> kept(model: () -> M, field: KMutableProperty1<M, T>) = object : ReadWriteProperty<Any?, T> {
    override fun getValue(thisRef: Any?, property: KProperty<*>): T = field.get(model())

    override fun setValue(thisRef: Any?, property: KProperty<*>, value: T) = field.set(model(), value)
}
