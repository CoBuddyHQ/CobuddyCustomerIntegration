package com.cobuddycustomer

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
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
 * In-app Razorpay Checkout native module (com.razorpay:checkout).
 * Keeps checkout inside the CoBuddy Customer app (no external Chrome redirect)
 * while supporting native UPI app intents (PhonePe, Paytm, GPay, BHIM) with automatic return.
 *
 * Security: Never stores or accepts Razorpay key secrets; only public keyId + server-created orderId.
 */
class CoBuddyRazorpayModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext),
  ActivityEventListener,
  PaymentResultWithDataListener,
  ExternalWalletListener {

  private var pendingPromise: Promise? = null
  private var lastOrderId: String? = null

  init {
    reactContext.addActivityEventListener(this)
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

  @ReactMethod
  fun openCheckout(options: ReadableMap, promise: Promise) {
    if (pendingPromise != null) {
      promise.reject("E_CHECKOUT_BUSY", "A Razorpay checkout session is already open.")
      return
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

    if (!optionsJson.has("key") || optionsJson.optString("key").isBlank()) {
      promise.reject("E_MISSING_KEY", "Payment key is missing from server order response.")
      return
    }
    if (!optionsJson.has("order_id") || optionsJson.optString("order_id").isBlank()) {
      promise.reject("E_MISSING_ORDER", "Payment order ID is missing.")
      return
    }

    pendingPromise = promise
    lastOrderId = optionsJson.optString("order_id").takeIf { it.isNotBlank() }

    activity.runOnUiThread {
      try {
        val intent = Intent(activity, CheckoutActivity::class.java).apply {
          putExtra("OPTIONS", optionsJson.toString())
          putExtra("FRAMEWORK", "react_native")
        }
        activity.startActivityForResult(intent, Checkout.RZP_REQUEST_CODE)
      } catch (e: Exception) {
        val p = consumePromise()
        p?.reject("E_LAUNCH_FAILED", e.message ?: "Unable to launch in-app Razorpay Checkout.")
      }
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != Checkout.RZP_REQUEST_CODE) return
    val targetActivity = reactContext.currentActivity ?: activity
    try {
      Checkout.handleActivityResult(targetActivity, requestCode, resultCode, data, this, this)
    } catch (e: Exception) {
      val p = consumePromise()
      p?.reject("E_RESULT_ERROR", e.message ?: "Failed to process Razorpay checkout result.")
    }
  }

  override fun onNewIntent(intent: Intent) {
    // Deep links handled by MainActivity / JS Linking
  }

  override fun onPaymentSuccess(razorpayPaymentId: String?, paymentData: PaymentData?) {
    val p = consumePromise() ?: return
    val raw = paymentData?.data
    val paymentId = raw?.optString("razorpay_payment_id")?.takeIf { it.isNotBlank() }
      ?: razorpayPaymentId
      ?: ""
    val orderId = raw?.optString("razorpay_order_id")?.takeIf { it.isNotBlank() }
      ?: paymentData?.orderId
      ?: lastOrderId
      ?: ""
    val signature = raw?.optString("razorpay_signature")?.takeIf { it.isNotBlank() }
      ?: paymentData?.signature
      ?: ""

    if (paymentId.isBlank() || orderId.isBlank() || signature.isBlank()) {
      p.reject(
        "E_INCOMPLETE_SIGNATURE",
        "Razorpay returned an incomplete payment response. Check payment status before retrying.",
      )
      return
    }

    val map = Arguments.createMap().apply {
      putString("razorpay_payment_id", paymentId)
      putString("razorpay_order_id", orderId)
      putString("razorpay_signature", signature)
    }
    lastOrderId = null
    p.resolve(map)
  }

  override fun onPaymentError(code: Int, description: String?, paymentData: PaymentData?) {
    val p = consumePromise() ?: return
    lastOrderId = null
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
    lastOrderId = null
    val map = Arguments.createMap().apply {
      putString("external_wallet", walletName ?: "external_wallet")
    }
    p.resolve(map)
  }

  private fun consumePromise(): Promise? {
    val current = pendingPromise
    pendingPromise = null
    return current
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
}
