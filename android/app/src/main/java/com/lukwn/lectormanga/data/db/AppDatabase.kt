package com.lukwn.lectormanga.data.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        LocalMangaEntity::class,
        LocalChapterEntity::class,
        DownloadTaskEntity::class,
        PendingProgressEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun localLibraryDao(): LocalLibraryDao
    abstract fun downloadDao(): DownloadDao
    abstract fun pendingProgressDao(): PendingProgressDao

    companion object {
        fun build(context: Context): AppDatabase = Room.databaseBuilder(
            context.applicationContext,
            AppDatabase::class.java,
            "lector_manga.db",
        ).build()
    }
}
