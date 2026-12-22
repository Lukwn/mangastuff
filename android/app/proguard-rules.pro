# OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**

# Room looks the generated class up by name. WorkManager stores the names of the workers in its
# database, so they must not change between versions.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.CoroutineWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
