package com.cobuddycustomer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject

object CoBuddyNotificationChannels {
  const val DEFAULT_CHANNEL = "cobuddy_notifications"
  const val EXTRA_NOTIF_DATA = "cb_notif_data"

  private data class ChannelSpec(val id: String, val name: String, val description: String)

  private val CHANNELS = listOf(
    ChannelSpec("cobuddy_bookings", "Bookings & Updates", "Booking acceptances, declines, cancellations and offers"),
    ChannelSpec("cobuddy_chat", "Chat Messages", "Messages from your companion"),
    ChannelSpec("cobuddy_sessions", "Active Sessions", "Session starts, check-in reminders and completions"),
    ChannelSpec("cobuddy_safety", "Safety & SOS Alerts", "Urgent account and safety notifications"),
    ChannelSpec("cobuddy_payments", "Payments & Refunds", "Payment confirmations, wallet updates and refunds"),
    ChannelSpec("cobuddy_kyc", "KYC & Verification", "Identity verification and account status updates"),
    ChannelSpec(DEFAULT_CHANNEL, "General Updates", "CoBuddy platform notifications"),
  )

  fun ensureCreated(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val audioAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    CHANNELS.forEach { spec ->
      if (manager.getNotificationChannel(spec.id) == null) {
        val channel = NotificationChannel(spec.id, spec.name, NotificationManager.IMPORTANCE_HIGH).apply {
          description = spec.description
          enableLights(true)
          lightColor = Color.parseColor("#D4AF37")
          enableVibration(true)
          setShowBadge(true)
          setSound(soundUri, audioAttrs)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
      }
    }
  }
}

class CoBuddyNotificationsModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "CoBuddyNotifications"

  @ReactMethod
  fun areNotificationsEnabled(promise: Promise) {
    try {
      val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      val enabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        manager?.areNotificationsEnabled() ?: false
      } else {
        true
      }
      promise.resolve(enabled)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun openNotificationSettings(promise: Promise) {
    try {
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
          putExtra(Settings.EXTRA_APP_PACKAGE, reactContext.packageName)
        }
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
          data = Uri.parse("package:${reactContext.packageName}")
        }
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SETTINGS_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun showLocalNotification(
    id: Int,
    title: String,
    body: String,
    channelId: String?,
    dataJson: String?,
    promise: Promise,
  ) {
    try {
      CoBuddyNotificationChannels.ensureCreated(reactContext)
      val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      if (manager == null) {
        promise.resolve(false)
        return
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && !manager.areNotificationsEnabled()) {
        promise.resolve(false)
        return
      }

      val resolvedChannel = channelId?.takeIf { it.isNotBlank() } ?: CoBuddyNotificationChannels.DEFAULT_CHANNEL
      val launchIntent = reactContext.packageManager.getLaunchIntentForPackage(reactContext.packageName)
        ?.apply {
          flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
          if (!dataJson.isNullOrBlank()) {
            putExtra(CoBuddyNotificationChannels.EXTRA_NOTIF_DATA, dataJson)
          }
        }
      val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
      val pendingIntent = if (launchIntent != null) {
        PendingIntent.getActivity(reactContext, id, launchIntent, pendingFlags)
      } else {
        null
      }

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(reactContext, resolvedChannel)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(reactContext).setPriority(Notification.PRIORITY_HIGH)
      }

      builder
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(Notification.BigTextStyle().bigText(body))
        .setAutoCancel(true)
        .setColor(Color.parseColor("#D4AF37"))
        .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION))
        .setShowWhen(true)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
        builder.setVisibility(Notification.VISIBILITY_PUBLIC)
      }
      if (pendingIntent != null) {
        builder.setContentIntent(pendingIntent)
      }

      manager.notify(id, builder.build())
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun getInitialNotificationData(promise: Promise) {
    try {
      val intent = reactContext.currentActivity?.intent
      val payload = extractNotificationPayload(intent)
      if (payload != null) {
        intent?.removeExtra(CoBuddyNotificationChannels.EXTRA_NOTIF_DATA)
      }
      promise.resolve(payload)
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun clearAllNotifications(promise: Promise) {
    try {
      val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      manager?.cancelAll()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  companion object {
    fun extractNotificationPayload(intent: Intent?): String? {
      val extras = intent?.extras ?: return null
      val direct = extras.getString(CoBuddyNotificationChannels.EXTRA_NOTIF_DATA)
      if (!direct.isNullOrBlank()) return direct

      val hasFcmKeys = extras.containsKey("google.message_id") || extras.containsKey("route") || extras.containsKey("bookingId") || extras.containsKey("conversationId")
      if (!hasFcmKeys) return null
      val obj = JSONObject()
      for (key in extras.keySet()) {
        if (key.startsWith("google.") || key == "from" || key == "collapse_key") continue
        val v = extras.get(key)
        if (v != null) obj.put(key, v.toString())
      }
      return if (obj.length() > 0) obj.toString() else null
    }

    fun emitTapEvent(context: ReactApplicationContext?, intent: Intent?) {
      val payload = extractNotificationPayload(intent) ?: return
      if (context == null || !context.hasActiveReactInstance()) return
      intent?.removeExtra(CoBuddyNotificationChannels.EXTRA_NOTIF_DATA)
      context
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("CoBuddyNotificationTapped", Arguments.createMap().apply { putString("dataJson", payload) })
    }
  }
}
