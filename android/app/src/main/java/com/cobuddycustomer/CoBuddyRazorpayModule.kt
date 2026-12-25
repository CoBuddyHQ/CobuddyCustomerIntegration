package com.cobuddycustomer

import android.app.Activity
import android.content.Intent
import android.util.Log
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.razorpay.Checkout
import com.razorpay.CheckoutActivity
import com.razorpay.ExternalWalletListener
import com.razorpay.PaymentData
import com.razorpay.PaymentResultWithDataListener
import org.json.JSONArray
import org.json.JSONObject

/**
 * In-app Razorpay Checkout native module (com.razorpay:checkout:1.6.41).
 * Keeps checkout inside the CoBuddy Customer app (no external Chrome redirect)
 * while supporting native UPI app intents (PhonePe, Paytm, GPay, BHIM) with automatic return.
 *
 * Security & Lifecycle:
 * - Never stores or accepts Razorpay key secrets; only public keyId + server-created orderId.
 * - Guards duplicate onActivityResult / SDK callbacks with synchronized single-settlement promise.
 * - Logs sanitized error codes only (no signatures, keys, phone numbers, or emails).
 */
class CoBuddyRazorpayModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext),
  ActivityEventListener,
  LifecycleEventListener,
  PaymentResultWithDataListener,
  ExternalWalletListener {

  private val lock = Any()
  private var pendingPromise: Promise? = null
  private var lastOrderId: String? = null
  private var pendingStartedAtMs: Long = 0L
  private var handledResultForCurrentCheckout = false

  init {
    reactContext.addActivityEventListener(this)
    reactContext.addLifecycleEventListener(this)
    try {
      Checkout.preload(reactContext.applicationContext)
    } catch (_: Throwable) {
      // Preload is a latency optimization only; failures must not crash startup.
    }
  }

  override fun getName(): String = "CoBuddyRazorpay"

  @ReactMethod
  fun isAvailable(promise: Promise) {
    promise.resolve(true)
  }

  /**
   * Releases a dangling native promise only after JS timeout has elapsed so a dropped
   * Android activity callback cannot permanently lock Checkout with E_CHECKOUT_BUSY.
   */
  @ReactMethod
  fun resetStaleCheckout(maxAgeMs: Double, promise: Promise) {
    val threshold = if (maxAgeMs.isFinite() && maxAgeMs > 0) maxAgeMs.toLong() else 180_000L
    val cleared = synchronized(lock) {
      val current = pendingPromise
      val elapsed = System.currentTimeMillis() - pendingStartedAtMs
      if (current != null && pendingStartedAtMs > 0L && elapsed >= threshold) {
        pendingPromise = null
        lastOrderId = null
        pendingStartedAtMs = 0L
        handledResultForCurrentCheckout = false
        current.reject(
          "E_CHECKOUT_TIMEOUT",
          "Checkout timed out waiting for result. Check payment status before retrying.",
        )
        true
      } else {
        false
      }
    }
    if (cleared) {
      Log.w(TAG, "Cleared stale pending checkout promise after timeout threshold=$threshold")
    }
    promise.resolve(cleared)
  }

  @ReactMethod
  fun openCheckout(options: ReadableMap, promise: Promise) {
    synchronized(lock) {
      if (pendingPromise != null) {
        promise.reject("E_CHECKOUT_BUSY", "A Razorpay checkout session is already open.")
        return
      }
    }

    val activity = reactContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      promise.reject("E_NO_ACTIVITY", "App screen is not ready to open checkout. Please retry.")
      return
    }

    val optionsJson: JSONObject = try {
      readableMapToJson(options)
    } catch (e: Exception) {
      promise.reject("E_INVALID_OPTIONS", e.message ?: "Invalid checkout options.")
      return
    }

    val keyId = optionsJson.optString("key")
    val orderId = optionsJson.optString("order_id")
    if (keyId.isBlank()) {
      promise.reject("E_MISSING_KEY", "Payment key is missing from server order response.")
      return
    }
    if (orderId.isBlank()) {
      promise.reject("E_MISSING_ORDER", "Payment order ID is missing.")
      return
    }

    synchronized(lock) {
      pendingPromise = promise
      lastOrderId = orderId
      pendingStartedAtMs = System.currentTimeMillis()
      handledResultForCurrentCheckout = false
    }

    val isTestKey = keyId.startsWith("rzp_test_")
    val hasPrefill = optionsJson.has("prefill")
    val hasMethodMap = optionsJson.opt("method") is JSONObject
    Log.i(
      TAG,
      "Opening Checkout (isTest=$isTestKey, hasPrefill=$hasPrefill, hasMethodMap=$hasMethodMap, amount=${optionsJson.optLong("amount")}, orderPrefix=${orderId.take(10)})",
    )

    activity.runOnUiThread {
      try {
        val intent = Intent(activity, CheckoutActivity::class.java).apply {
          putExtra("OPTIONS", optionsJson.toString())
          putExtra("FRAMEWORK", "react_native")
          putExtra("DISABLE_FULL_SCREEN", false)
        }
        activity.startActivityForResult(intent, Checkout.RZP_REQUEST_CODE)
      } catch (e: Exception) {
        Log.w(TAG, "Checkout launch failed: ${e.javaClass.simpleName}")
        consumePromise()?.reject("E_LAUNCH_FAILED", e.message ?: "Unable to launch in-app Razorpay Checkout.")
      }
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != Checkout.RZP_REQUEST_CODE) return

    synchronized(lock) {
      if (pendingPromise == null || handledResultForCurrentCheckout) {
        // Ignore duplicate/stray activity results so Checkout.handleActivityResult never re-fires SDK dialogs.
        return
      }
      handledResultForCurrentCheckout = true
    }

    if (resultCode == Activity.RESULT_OK && data == null) {
      Log.w(TAG, "Checkout returned RESULT_OK with null intent data")
      consumePromise()?.reject(
        "E_INCOMPLETE_RESULT",
        "Payment status is pending verification. Do not pay again.",
      )
      return
    }

    val targetActivity = if (!activity.isDestroyed) activity else reactContext.currentActivity
    if (targetActivity == null) {
      consumePromise()?.reject(
        "E_NO_ACTIVITY",
        "Payment status is pending verification. Check status before retrying.",
      )
      return
    }

    try {
      @Suppress("DEPRECATION")
      Checkout.handleActivityResult(targetActivity, requestCode, resultCode, data, this, this)
    } catch (e: Exception) {
      Log.w(TAG, "handleActivityResult threw ${e.javaClass.simpleName} (resultCode=$resultCode)")
      consumePromise()?.reject(
        "E_RESULT_ERROR",
        "Payment status could not be read locally. Check payment status before retrying.",
      )
    }
  }

  override fun onNewIntent(intent: Intent) {
    // Deep links handled by MainActivity / JS Linking
  }

  override fun onHostResume() {}

  override fun onHostPause() {}

  override fun onHostDestroy() {
    // Ensure a destroyed host never leaves a JS promise permanently dangling.
    consumePromise()?.reject(
      "E_HOST_DESTROYED",
      "Payment screen closed. Reopen booking to verify payment status before retrying.",
    )
  }

  override fun onPaymentSuccess(razorpayPaymentId: String?, paymentData: PaymentData?) {
    val expectedOrder: String?
    val p: Promise
    synchronized(lock) {
      expectedOrder = lastOrderId
      p = pendingPromise ?: return
      pendingPromise = null
      lastOrderId = null
    }

    val raw = paymentData?.data
    val paymentId = raw?.optString("razorpay_payment_id")?.takeIf { it.isNotBlank() }
      ?: razorpayPaymentId
      ?: ""
    val orderId = raw?.optString("razorpay_order_id")?.takeIf { it.isNotBlank() }
      ?: paymentData?.orderId
      ?: expectedOrder
      ?: ""
    val signature = raw?.optString("razorpay_signature")?.takeIf { it.isNotBlank() }
      ?: paymentData?.signature
      ?: ""

    if (paymentId.isBlank() || orderId.isBlank() || signature.isBlank()) {
      Log.w(TAG, "onPaymentSuccess missing fields (hasPay=${paymentId.isNotBlank()}, hasOrder=${orderId.isNotBlank()}, hasSig=${signature.isNotBlank()})")
      p.reject(
        "E_INCOMPLETE_SIGNATURE",
        "Razorpay returned an incomplete payment response. Check payment status before retrying.",
      )
      return
    }

    if (!expectedOrder.isNullOrBlank() && orderId != expectedOrder) {
      Log.w(TAG, "onPaymentSuccess order mismatch detected")
      p.reject(
        "E_ORDER_MISMATCH",
        "Returned order ID did not match the initiated order. Do not pay again — check status.",
      )
      return
    }

    val map = Arguments.createMap().apply {
      putString("razorpay_payment_id", paymentId)
      putString("razorpay_order_id", orderId)
      putString("razorpay_signature", signature)
    }
    p.resolve(map)
  }

  override fun onPaymentError(code: Int, description: String?, paymentData: PaymentData?) {
    val p = consumePromise() ?: return
    val rawDesc = description?.trim().orEmpty()
    val safeDesc = if (rawDesc.startsWith("{")) {
      try {
        val obj = JSONObject(rawDesc)
        val err = obj.optJSONObject("error")
        err?.optString("description")?.takeIf { it.isNotBlank() }
          ?: obj.optString("description").takeIf { it.isNotBlank() }
          ?: rawDesc
      } catch (_: Exception) {
        rawDesc
      }
    } else {
      rawDesc
    }

    Log.w(TAG, "onPaymentError code=$code canceled=${code == Checkout.PAYMENT_CANCELED}")
    if (code == Checkout.PAYMENT_CANCELED) {
      p.reject(
        "E_RAZORPAY_CANCELLED",
        safeDesc.ifBlank { "Checkout closed before payment completed." },
      )
    } else {
      p.reject(
        "E_RAZORPAY_ERROR",
        safeDesc.ifBlank { "Payment failed (code $code). Please try again or use another method." },
      )
    }
  }

  override fun onExternalWalletSelected(walletName: String?, paymentData: PaymentData?) {
    val p = consumePromise() ?: return
    val map = Arguments.createMap().apply {
      putString("external_wallet", walletName ?: "external_wallet")
    }
    p.resolve(map)
  }

  private fun consumePromise(): Promise? {
    synchronized(lock) {
      val current = pendingPromise
      pendingPromise = null
      lastOrderId = null
      pendingStartedAtMs = 0L
      return current
    }
  }

  private fun readableMapToJson(readableMap: ReadableMap): JSONObject {
    val json = JSONObject()
    val iterator = readableMap.keySetIterator()
    while (iterator.hasNextKey()) {
      val key = iterator.nextKey()
      when (readableMap.getType(key)) {
        ReadableType.Null -> json.put(key, JSONObject.NULL)
        ReadableType.Boolean -> json.put(key, readableMap.getBoolean(key))
        ReadableType.Number -> {
          val value = readableMap.getDouble(key)
          if (value.isFinite() && value == kotlin.math.floor(value) && kotlin.math.abs(value) < 9e15) {
            json.put(key, value.toLong())
          } else {
            json.put(key, value)
          }
        }
        ReadableType.String -> json.put(key, readableMap.getString(key))
        ReadableType.Map -> readableMap.getMap(key)?.let { json.put(key, readableMapToJson(it)) }
        ReadableType.Array -> readableMap.getArray(key)?.let { json.put(key, readableArrayToJson(it)) }
      }
    }
    return json
  }

  private fun readableArrayToJson(readableArray: ReadableArray): JSONArray {
    val array = JSONArray()
    for (i in 0 until readableArray.size()) {
      when (readableArray.getType(i)) {
        ReadableType.Null -> array.put(JSONObject.NULL)
        ReadableType.Boolean -> array.put(readableArray.getBoolean(i))
        ReadableType.Number -> {
          val value = readableArray.getDouble(i)
          if (value.isFinite() && value == kotlin.math.floor(value) && kotlin.math.abs(value) < 9e15) {
            array.put(value.toLong())
          } else {
            array.put(value)
          }
        }
        ReadableType.String -> array.put(readableArray.getString(i))
        ReadableType.Map -> readableArray.getMap(i)?.let { array.put(readableMapToJson(it)) }
        ReadableType.Array -> readableArray.getArray(i)?.let { array.put(readableArrayToJson(it)) }
      }
    }
    return array
  }

  companion object {
    private const val TAG = "CoBuddyRazorpay"
  }
}
