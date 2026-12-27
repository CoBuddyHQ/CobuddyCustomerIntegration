package com.cobuddycustomer

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicBoolean

class LocationModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val mainHandler = Handler(Looper.getMainLooper())
  private var watchListener: LocationListener? = null

  override fun getName(): String = "LocationModule"

  override fun getConstants(): Map<String, Any> {
    return mapOf("googleMapsSdkEnabled" to BuildConfig.GOOGLE_MAPS_SDK_ENABLED)
  }

  private fun hasLocationPermission(): Boolean {
    val fine = ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
    val coarse = ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.ACCESS_COARSE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
    return fine || coarse
  }

  private fun getEnabledProviders(lm: LocationManager): List<String> {
    val providers = mutableListOf<String>()
    try {
      if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
        providers.add(LocationManager.GPS_PROVIDER)
      }
    } catch (_: Exception) {}
    try {
      if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
        providers.add(LocationManager.NETWORK_PROVIDER)
      }
    } catch (_: Exception) {}
    return providers
  }

  private fun toIsoUtc(timeMs: Long): String {
    val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    sdf.timeZone = TimeZone.getTimeZone("UTC")
    return sdf.format(Date(if (timeMs > 0) timeMs else System.currentTimeMillis()))
  }

  private fun locationToMap(loc: Location): WritableMap {
    val map = Arguments.createMap()
    map.putDouble("latitude", loc.latitude)
    map.putDouble("longitude", loc.longitude)
    if (loc.hasAccuracy()) {
      map.putDouble("accuracy", loc.accuracy.toDouble())
    }
    map.putString("provider", loc.provider ?: "unknown")
    val ts = if (loc.time > 0) loc.time else System.currentTimeMillis()
    map.putDouble("timestampMs", ts.toDouble())
    map.putString("timestamp", toIsoUtc(ts))
    return map
  }

  private fun emitEvent(eventName: String, payload: WritableMap) {
    if (!reactContext.hasActiveReactInstance()) return
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(eventName, payload)
  }

  @ReactMethod
  fun getCurrentPosition(timeoutMs: Double, promise: Promise) {
    if (!hasLocationPermission()) {
      promise.reject("PERMISSION_DENIED", "Foreground location permission is not granted.")
      return
    }
    val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    if (lm == null) {
      promise.reject("LOCATION_UNAVAILABLE", "Android LocationManager is unavailable.")
      return
    }
    val enabled = getEnabledProviders(lm)
    if (enabled.isEmpty()) {
      promise.reject("LOCATION_DISABLED", "Location services (GPS/Network) are disabled on device.")
      return
    }

    var freshestRecent: Location? = null
    val now = System.currentTimeMillis()
    for (provider in enabled) {
      try {
        val last = lm.getLastKnownLocation(provider)
        if (last != null && now - last.time <= 15_000L) {
          if (freshestRecent == null || last.time > freshestRecent.time) {
            freshestRecent = last
          }
        }
      } catch (_: SecurityException) {
      } catch (_: Exception) {}
    }
    if (freshestRecent != null) {
      promise.resolve(locationToMap(freshestRecent))
      return
    }

    val settled = AtomicBoolean(false)
    val effectiveTimeout = if (timeoutMs > 1000.0) timeoutMs.toLong() else 10_000L
    lateinit var singleListener: LocationListener

    val timeoutRunnable = Runnable {
      if (!settled.compareAndSet(false, true)) return@Runnable
      try {
        lm.removeUpdates(singleListener)
      } catch (_: Exception) {}
      var fallback: Location? = null
      for (provider in enabled) {
        try {
          val last = lm.getLastKnownLocation(provider)
          if (last != null && (fallback == null || last.time > fallback.time)) {
            fallback = last
          }
        } catch (_: Exception) {}
      }
      if (fallback != null && now - fallback.time <= 120_000L) {
        promise.resolve(locationToMap(fallback))
      } else {
        promise.reject("LOCATION_UNAVAILABLE", "Unable to obtain a fresh GPS fix.")
      }
    }

    singleListener = object : LocationListener {
      override fun onLocationChanged(location: Location) {
        if (!settled.compareAndSet(false, true)) return
        mainHandler.removeCallbacks(timeoutRunnable)
        try {
          lm.removeUpdates(this)
        } catch (_: Exception) {}
        promise.resolve(locationToMap(location))
      }

      @Deprecated("Deprecated in Java")
      override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
      override fun onProviderEnabled(provider: String) {}
      override fun onProviderDisabled(provider: String) {}
    }

    mainHandler.post {
      try {
        for (provider in enabled) {
          lm.requestLocationUpdates(provider, 0L, 0f, singleListener, Looper.getMainLooper())
        }
        mainHandler.postDelayed(timeoutRunnable, effectiveTimeout)
      } catch (e: SecurityException) {
        if (settled.compareAndSet(false, true)) {
          promise.reject("PERMISSION_DENIED", e.message ?: "Location permission denied.")
        }
      } catch (e: Exception) {
        if (settled.compareAndSet(false, true)) {
          promise.reject("LOCATION_UNAVAILABLE", e.message ?: "Location request failed.")
        }
      }
    }
  }

  @ReactMethod
  fun startWatch(minTimeMs: Double, minDistanceMeters: Double, promise: Promise) {
    if (!hasLocationPermission()) {
      promise.reject("PERMISSION_DENIED", "Foreground location permission is not granted.")
      return
    }
    val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    if (lm == null) {
      promise.reject("LOCATION_UNAVAILABLE", "Android LocationManager is unavailable.")
      return
    }
    val enabled = getEnabledProviders(lm)
    if (enabled.isEmpty()) {
      promise.reject("LOCATION_DISABLED", "Location services (GPS/Network) are disabled on device.")
      return
    }

    stopWatchInternal(lm)
    val intervalMs = if (minTimeMs >= 1000.0) minTimeMs.toLong() else 5_000L
    val distanceM = if (minDistanceMeters >= 0.0) minDistanceMeters.toFloat() else 0f

    val listener = object : LocationListener {
      override fun onLocationChanged(location: Location) {
        emitEvent("CoBuddyLocationUpdate", locationToMap(location))
      }

      @Deprecated("Deprecated in Java")
      override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
      override fun onProviderEnabled(provider: String) {}
      override fun onProviderDisabled(provider: String) {
        val err = Arguments.createMap()
        err.putString("code", "LOCATION_DISABLED")
        err.putString("message", "Provider $provider disabled.")
        emitEvent("CoBuddyLocationError", err)
      }
    }

    watchListener = listener
    mainHandler.post {
      try {
        for (provider in enabled) {
          lm.requestLocationUpdates(provider, intervalMs, distanceM, listener, Looper.getMainLooper())
          val last = lm.getLastKnownLocation(provider)
          if (last != null && System.currentTimeMillis() - last.time <= 60_000L) {
            emitEvent("CoBuddyLocationUpdate", locationToMap(last))
          }
        }
        promise.resolve(true)
      } catch (e: SecurityException) {
        watchListener = null
        promise.reject("PERMISSION_DENIED", e.message ?: "Location permission denied.")
      } catch (e: Exception) {
        watchListener = null
        promise.reject("LOCATION_UNAVAILABLE", e.message ?: "Unable to start location updates.")
      }
    }
  }

  private fun stopWatchInternal(lm: LocationManager?) {
    val existing = watchListener
    watchListener = null
    if (existing != null && lm != null) {
      try {
        lm.removeUpdates(existing)
      } catch (_: Exception) {}
    }
  }

  @ReactMethod
  fun stopWatch() {
    val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    mainHandler.post { stopWatchInternal(lm) }
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  override fun invalidate() {
    super.invalidate()
    val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    stopWatchInternal(lm)
  }
}
