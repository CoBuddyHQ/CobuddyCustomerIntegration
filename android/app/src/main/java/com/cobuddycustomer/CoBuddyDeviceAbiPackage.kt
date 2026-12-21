package com.cobuddycustomer

import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class CoBuddyDeviceAbiPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(CoBuddyDeviceAbiModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

class CoBuddyDeviceAbiModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "CoBuddyDeviceAbi"

  @ReactMethod
  fun getPrimaryAbi(promise: Promise) {
    // Prefer the OS ABI over any secondary translation layer on an emulator.
    promise.resolve(Build.SUPPORTED_ABIS.firstOrNull())
  }
}
