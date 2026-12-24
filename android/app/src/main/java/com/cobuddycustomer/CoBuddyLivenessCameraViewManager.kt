package com.cobuddycustomer

import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class CoBuddyLivenessCameraViewManager : SimpleViewManager<CoBuddyLivenessCameraView>() {

  override fun getName(): String = "CoBuddyLivenessCameraView"

  override fun createViewInstance(reactContext: ThemedReactContext): CoBuddyLivenessCameraView =
    CoBuddyLivenessCameraView(reactContext)

  override fun onDropViewInstance(view: CoBuddyLivenessCameraView) {
    view.release()
    super.onDropViewInstance(view)
  }

  @ReactProp(name = "active", defaultBoolean = true)
  fun setActive(view: CoBuddyLivenessCameraView, active: Boolean) {
    view.setActive(active)
  }

  @ReactProp(name = "activeChallenge")
  fun setActiveChallenge(view: CoBuddyLivenessCameraView, challenge: String?) {
    view.setActiveChallenge(challenge)
  }

  @ReactProp(name = "progress", defaultFloat = 0f)
  fun setProgress(view: CoBuddyLivenessCameraView, progress: Float) {
    view.setProgress(progress)
  }

  @ReactProp(name = "ringColor")
  fun setRingColor(view: CoBuddyLivenessCameraView, hex: String?) {
    view.setRingColor(hex)
  }

  @ReactProp(name = "scrimColor")
  fun setScrimColor(view: CoBuddyLivenessCameraView, hex: String?) {
    view.setScrimColor(hex)
  }

  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    mutableMapOf(
      "onCameraReady" to mapOf("registrationName" to "onCameraReady"),
      "onCameraError" to mapOf("registrationName" to "onCameraError"),
      "onFaceFrame" to mapOf("registrationName" to "onFaceFrame"),
    )
}
