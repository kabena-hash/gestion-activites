import java.util.Properties
plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
val ks = Properties().apply { val f = rootProject.file("signature/signature.properties"); if (f.exists()) f.inputStream().use { load(it) } }
android {
    namespace = "ci.yamoussoukro.calculatricepro"
    compileSdk = 35
    defaultConfig {
        applicationId = "ci.yamoussoukro.calculatricepro"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }
    signingConfigs {
        create("release") {
            storeFile = rootProject.file("signature/" + ks.getProperty("storeFile", "calculatrice-pro.jks"))
            storePassword = ks.getProperty("storePassword")
            keyAlias = ks.getProperty("keyAlias")
            keyPassword = ks.getProperty("keyPassword")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    lint { abortOnError = true; disable += setOf("SetJavaScriptEnabled", "OldTargetApi", "GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable") }
}
