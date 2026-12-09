plugins {
    id("com.android.application")
}

android {
    namespace = "com.messenger.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.messenger.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.29"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity:1.9.2")
    implementation(platform("org.jetbrains.kotlin:kotlin-bom:1.8.22"))
}
