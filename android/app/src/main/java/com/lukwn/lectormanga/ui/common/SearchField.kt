package com.lukwn.lectormanga.ui.common

import android.view.KeyEvent
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText

/** Search from the on-screen keyboard or with Enter on a real one. Puts the keyboard away. */
fun EditText.onSearch(search: (String) -> Unit) {
    setOnEditorActionListener { _, action, event ->
        val enter = event?.keyCode == KeyEvent.KEYCODE_ENTER
        if (action != EditorInfo.IME_ACTION_SEARCH && !enter) return@setOnEditorActionListener false
        if (!enter || event?.action == KeyEvent.ACTION_DOWN) {
            context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0)
            clearFocus()
            search(text.toString().trim())
        }
        true
    }
}
