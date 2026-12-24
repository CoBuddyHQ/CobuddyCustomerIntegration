package com.cobuddycustomer

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.lang.ref.WeakReference

class CoBuddyLivenessCameraModule(
  reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    @Volatile
    private var activeViewRef: WeakReference<CoBuddyLivenessCameraView>? = null

    fun registerActiveView(view: CoBuddyLivenessCameraView) {
      activeViewRef = WeakReference(view)
    }

    fun unregisterActiveView(view: CoBuddyLivenessCameraView) {
      if (activeViewRef?.get() === view) {
        activeViewRef = null
      }
    }
  }

  override fun getName(): String = "CoBuddyLivenessCamera"

  @ReactMethod
  fun checkFrontCameraAvailability(promise: Promise) {
    try {
      val cm = reactApplicationContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager
      var hasFrontCamera = false
      if (cm != null) {
        for (id in cm.cameraIdList) {
          val chars = cm.getCameraCharacteristics(id)
          if (chars.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_FRONT) {
            hasFrontCamera = true
            break
          }
        }
      }
      val hasPermission = ContextCompat.checkSelfPermission(
        reactApplicationContext,
        Manifest.permission.CAMERA,
      ) == PackageManager.PERMISSION_GRANTED
      promise.resolve(
        Arguments.createMap().apply {
          putBoolean("hasFrontCamera", hasFrontCamera)
          putBoolean("hasCameraPermission", hasPermission)
        },
      )
    } catch (e: Throwable) {
      promise.reject("CHECK_FAILED", e.message ?: "Failed to inspect front camera availability.")
    }
  }

  @ReactMethod
  fun captureSelfie(promise: Promise) {
    val view = activeViewRef?.get()
    if (view == null) {
      promise.reject("NO_ACTIVE_CAMERA", "In-app front camera is not mounted.")
      return
    }
    view.captureStill(promise)
  }

  @ReactMethod
  fun releaseCamera(promise: Promise) {
    val view = activeViewRef?.get()
    view?.post { view.release() }
    promise.resolve(true)
  }

  @ReactMethod
  fun deleteTempFile(fileUri: String, promise: Promise) {
    try {
      val parsed = Uri.parse(fileUri)
      val path = parsed.path ?: return promise.resolve(false)
      val file = File(path).canonicalFile
      val cacheDir = reactApplicationContext.cacheDir.canonicalFile
      if (file.parentFile == cacheDir && file.name.startsWith("cobuddy_selfie_") && file.name.endsWith(".jpg")) {
        promise.resolve(file.delete())
      } else {
        promise.resolve(false)
      }
    } catch (_: Throwable) {
      promise.resolve(false)
    }
  }
}
