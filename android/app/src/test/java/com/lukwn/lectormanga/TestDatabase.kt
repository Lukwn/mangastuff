package com.lukwn.lectormanga

import com.lukwn.lectormanga.data.db.AppDatabase

/**
 * Closes the database at the end of a test. The app asks it for things in the background as soon
 * as it starts, and Room deadlocks if it is closed while another thread opens it for the first
 * time: opening it here waits for that to finish. The app itself never closes it.
 */
fun AppDatabase.closeOnceOpen() {
    openHelper.writableDatabase
    close()
}
