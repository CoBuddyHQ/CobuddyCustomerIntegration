package com.cobuddycustomer

import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

class CoBuddyBiometricModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "CoBuddyBiometric"

  // BIOMETRIC_WEAK | DEVICE_CREDENTIAL works on API 24-29 as well as API 30+
  // (combining BIOMETRIC_STRONG | DEVICE_CREDENTIAL throws on API < 30 in biometric 1.1.0).
  private val authenticators =
    BiometricManager.Authenticators.BIOMETRIC_WEAK or
      BiometricManager.Authenticators.DEVICE_CREDENTIAL

  @ReactMethod
  fun isAvailable(promise: Promise) {
    val manager = BiometricManager.from(reactContext)
    val biometricOnly =
      manager.canAuthenticate(
        BiometricManager.Authenticators.BIOMETRIC_STRONG or
          BiometricManager.Authenticators.BIOMETRIC_WEAK,
      )
    val combined = manager.canAuthenticate(authenticators)

    val result = Arguments.createMap()
    val status =
      when (biometricOnly) {
        BiometricManager.BIOMETRIC_SUCCESS -> "BIOMETRIC_READY"
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "NONE_ENROLLED"
        BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "NO_HARDWARE"
        BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "HW_UNAVAILABLE"
        BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> "SECURITY_UPDATE_REQUIRED"
        else -> "UNAVAILABLE"
      }

    result.putBoolean("available", combined == BiometricManager.BIOMETRIC_SUCCESS)
    result.putBoolean("biometricReady", biometricOnly == BiometricManager.BIOMETRIC_SUCCESS)
    result.putBoolean("canUseDeviceCredential", combined == BiometricManager.BIOMETRIC_SUCCESS)
    result.putString("status", status)
    promise.resolve(result)
  }

  @ReactMethod
  fun authenticate(title: String, subtitle: String, promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity !is FragmentActivity || activity.isFinishing || activity.isDestroyed) {
      val result = Arguments.createMap()
      result.putBoolean("success", false)
      result.putString("code", "NO_ACTIVITY")
      result.putString("error", "Biometric prompt requires an active app screen.")
      promise.resolve(result)
      return
    }
    if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
      val result = Arguments.createMap()
      result.putBoolean("success", false)
      result.putString("code", "ACTIVITY_NOT_READY")
      result.putString("error", "App screen is still opening. Tap Unlock to try again.")
      promise.resolve(result)
      return
    }

    val combined = BiometricManager.from(reactContext).canAuthenticate(authenticators)
    if (combined != BiometricManager.BIOMETRIC_SUCCESS) {
      val result = Arguments.createMap()
      result.putBoolean("success", false)
      result.putString(
        "code",
        if (combined == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) "NOT_ENROLLED" else "UNAVAILABLE",
      )
      result.putString(
        "error",
        if (combined == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED)
          "No fingerprint, face lock, or screen lock is set up on this phone."
        else
          "Biometric unlock is unavailable on this device.",
      )
      promise.resolve(result)
      return
    }

    UiThreadUtil.runOnUiThread {
      var settled = false
      val executor = ContextCompat.getMainExecutor(activity)
      val callback =
        object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(authResult: BiometricPrompt.AuthenticationResult) {
            if (settled) return
            settled = true
            val map = Arguments.createMap()
            map.putBoolean("success", true)
            promise.resolve(map)
          }

          override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
            if (settled) return
            settled = true
            val map = Arguments.createMap()
            map.putBoolean("success", false)
            map.putString(
              "code",
              if (errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                errorCode == BiometricPrompt.ERROR_CANCELED
              ) {
                "CANCELLED"
              } else {
                "AUTH_ERROR"
              },
            )
            map.putString("error", errString.toString())
            promise.resolve(map)
          }

          override fun onAuthenticationFailed() {
            // Keep prompt open so user can retry fingerprint.
          }
        }

      try {
        val prompt = BiometricPrompt(activity, executor, callback)
        val promptInfo =
          BiometricPrompt.PromptInfo.Builder()
            .setTitle(title.ifBlank { "Unlock KoBuddy" })
            .setSubtitle(subtitle.ifBlank { "Verify using fingerprint, face, or screen lock" })
            .setAllowedAuthenticators(authenticators)
            .build()
        prompt.authenticate(promptInfo)
      } catch (t: Throwable) {
        if (!settled) {
          settled = true
          val map = Arguments.createMap()
          map.putBoolean("success", false)
          map.putString("code", "PROMPT_FAILED")
          map.putString("error", t.message ?: "Unable to start biometric prompt.")
          promise.resolve(map)
        }
      }
    }
  }

  @ReactMethod
  fun setSecureScreen(_enabled: Boolean, promise: Promise) {
    // Screenshot blocking (FLAG_SECURE) is intentionally disabled in KoBuddy so users can capture screenshots freely.
    val activity = reactContext.currentActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }
    UiThreadUtil.runOnUiThread {
      try {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        promise.resolve(true)
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }
}
