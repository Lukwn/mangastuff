import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

android {
    namespace = "com.lukwn.lectormanga"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.lukwn.lectormanga"
        minSdk = 26
        targetSdk = 35
        versionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull()
            ?: System.getenv("APP_VERSION_CODE")?.toIntOrNull()
            ?: 25
        versionName = (project.findProperty("versionName") as String?)
            ?: System.getenv("APP_VERSION_NAME")?.takeIf { it.isNotBlank() }
            ?: "1.15.0"

        // The libraries bring their texts in 80 languages and the app is only in Spanish.
        resourceConfigurations += "es"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        val localPropsFile = rootProject.file("keystore.properties")
        val localProps = Properties().apply {
            if (localPropsFile.exists()) localPropsFile.inputStream().use(::load)
        }
        val keystorePath = System.getenv("KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
            ?: localProps.getProperty("storeFile")?.takeIf { it.isNotBlank() }
        if (!keystorePath.isNullOrBlank() && file(keystorePath).exists()) {
            create("release") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("KEYSTORE_PASSWORD") ?: localProps.getProperty("storePassword")
                keyAlias = System.getenv("KEY_ALIAS") ?: localProps.getProperty("keyAlias")
                keyPassword = System.getenv("KEY_PASSWORD") ?: localProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            // Development servers (http://10.0.2.2:4567) have no certificate.
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            manifestPlaceholders["usesCleartextTraffic"] = "false"
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        viewBinding = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += setOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/*.version",
                "META-INF/androidx/**",
                "DebugProbesKt.bin",
                // Only read by kotlin-reflect, which is not used.
                "kotlin/**",
                // Only read to check cookies, and the app does not use them.
                "okhttp3/internal/publicsuffix/**",
            )
        }
    }

    dependenciesInfo {
        // An encrypted block that only Google Play can read.
        includeInApk = false
        includeInBundle = false
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
    }
}

dependencies {
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.fragment.ktx)
    implementation(libs.androidx.recyclerview)
    implementation(libs.androidx.viewpager2)
    implementation(libs.androidx.swiperefreshlayout)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.documentfile)

    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    implementation(libs.androidx.work.runtime.ktx)

    implementation(libs.okhttp)
    implementation(libs.coil)
    implementation(libs.ssiv)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.androidx.work.testing)
    testImplementation(libs.okhttp.mockwebserver)
}
