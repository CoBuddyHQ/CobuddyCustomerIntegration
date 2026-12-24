package com.cobuddycustomer

import android.graphics.Color
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class CoBuddySystemUiModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "CoBuddySystemUi"

  @ReactMethod
  fun setSystemBars(isDark: Boolean, navColorHex: String) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      val window = activity.window ?: return@runOnUiThread
      try {
        window.navigationBarColor = Color.parseColor(navColorHex)
        window.statusBarColor = Color.parseColor(navColorHex)
      } catch (_: Throwable) {}
      try {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.isAppearanceLightStatusBars = !isDark
        controller.isAppearanceLightNavigationBars = !isDark
      } catch (_: Throwable) {}
    }
  }
}
