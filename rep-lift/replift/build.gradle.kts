plugins {
    id("com.android.application")
}

dependencies {
    val cameraVersion = "1.5.3"
    implementation("androidx.activity:activity:1.11.0")
    implementation("androidx.camera:camera-camera2:$cameraVersion")
    implementation("androidx.camera:camera-lifecycle:$cameraVersion")
    implementation("androidx.camera:camera-view:$cameraVersion")
    implementation("com.google.mlkit:pose-detection:18.0.0-beta5")
}

android {
    namespace = "jp.replift.training"
    compileSdk = 36

    defaultConfig {
        applicationId = "jp.replift.training"
        minSdk = 29
        targetSdk = 36
        versionCode = 38
        versionName = "3.21.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
}
