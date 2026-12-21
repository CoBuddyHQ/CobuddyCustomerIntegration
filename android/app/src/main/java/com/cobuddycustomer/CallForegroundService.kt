package com.cobuddycustomer

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.os.Build
import android.os.IBinder
import android.util.Log
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.lang.ref.WeakReference

class CallForegroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_HANG_UP -> {
        emitHangUpToJs()
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_STOP -> {
        stopSelf()
        return START_NOT_STICKY
      }
    }

    val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "KoBuddy Voice Call"
    val subtitle = intent?.getStringExtra(EXTRA_SUBTITLE)?.takeIf { it.isNotBlank() } ?: "Call in progress — tap to return"
    val callType = intent?.getStringExtra(EXTRA_CALL_TYPE)?.takeIf { it == "video" } ?: "audio"
    val startedAtMs = intent?.getLongExtra(EXTRA_STARTED_AT_MS, 0L) ?: 0L
    val payloadJson = intent?.getStringExtra(EXTRA_PAYLOAD_JSON)

    try {
      ensureChannel(this)
      val notification = buildNotification(title, subtitle, callType, startedAtMs, payloadJson)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        var fgsType = 0
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
          fgsType = fgsType or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        if (
          Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
          callType == "video" &&
          checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        ) {
          fgsType = fgsType or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        }
        if (fgsType != 0) {
          startForeground(NOTIFICATION_ID, notification, fgsType)
        } else {
          stopSelf()
          return START_NOT_STICKY
        }
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (t: Throwable) {
      Log.w(TAG, "Unable to enter foreground call service", t)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_REMOVE)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(true)
      }
    } catch (_: Throwable) {
    }
    super.onDestroy()
  }

  private fun buildNotification(
    title: String,
    subtitle: String,
    callType: String,
    startedAtMs: Long,
    payloadJson: String?,
  ): Notification {
    val openIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      val notifData = try {
        if (!payloadJson.isNullOrBlank()) JSONObject(payloadJson) else JSONObject()
      } catch (_: Throwable) {
        JSONObject()
      }
      if (!notifData.has("route")) {
        notifData.put("route", "VoiceCallScreen")
      }
      notifData.put("callType", callType)
      notifData.put("category", "call_return")
      putExtra("cb_notif_data", notifData.toString())
      putExtra("route", notifData.optString("route", "VoiceCallScreen"))
    }
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    val contentIntent = if (openIntent != null) {
      PendingIntent.getActivity(this, NOTIFICATION_ID, openIntent, piFlags)
    } else {
      null
    }

    val hangUpIntent = Intent(this, CallForegroundService::class.java).apply {
      action = ACTION_HANG_UP
    }
    val hangUpPi = PendingIntent.getService(this, NOTIFICATION_ID + 1, hangUpIntent, piFlags)

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH)
    }

    builder
      .setSmallIcon(R.mipmap.cobuddy_launcher)
      .setContentTitle(title)
      .setContentText(subtitle)
      .setOngoing(true)
      .setColor(Color.parseColor("#D4AF37"))
      .setCategory(Notification.CATEGORY_CALL)
      .addAction(
        Notification.Action.Builder(null, "Return", contentIntent).build(),
      )
      .addAction(
        Notification.Action.Builder(null, "Hang Up", hangUpPi).build(),
      )
    if (startedAtMs > 0L) {
      builder.setWhen(startedAtMs).setShowWhen(true).setUsesChronometer(true)
    } else {
      builder.setUsesChronometer(false)
    }
    if (contentIntent != null) {
      builder.setContentIntent(contentIntent)
    }
    return builder.build()
  }

  companion object {
    private const val TAG = "CallForegroundService"
    private const val CHANNEL_ID = "cobuddy_calls_ongoing"
    private const val NOTIFICATION_ID = 4201
    private const val ACTION_START = "com.cobuddycustomer.action.CALL_START"
    private const val ACTION_STOP = "com.cobuddycustomer.action.CALL_STOP"
    private const val ACTION_HANG_UP = "com.cobuddycustomer.action.CALL_HANG_UP"
    private const val EXTRA_TITLE = "title"
    private const val EXTRA_SUBTITLE = "subtitle"
    private const val EXTRA_CALL_TYPE = "callType"
    private const val EXTRA_STARTED_AT_MS = "startedAtMs"
    private const val EXTRA_PAYLOAD_JSON = "payloadJson"

    @Volatile
    private var reactContextRef: WeakReference<ReactApplicationContext>? = null

    fun attachContext(ctx: ReactApplicationContext) {
      reactContextRef = WeakReference(ctx)
    }

    private fun emitHangUpToJs() {
      val ctx = reactContextRef?.get() ?: return
      if (!ctx.hasActiveReactInstance()) return
      try {
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("CoBuddyCallHangUp", null)
      } catch (t: Throwable) {
        Log.w(TAG, "Failed emitting hang up event", t)
      }
    }

    private fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(CHANNEL_ID, "Active Voice & Video Calls", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shows while an in-app call is active so you can return quickly"
          setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
      }
    }

    fun start(
      context: Context,
      title: String,
      subtitle: String,
      callType: String = "audio",
      startedAtMs: Long = 0L,
      payloadJson: String? = null,
    ) {
      val intent = Intent(context, CallForegroundService::class.java).apply {
        action = ACTION_START
        putExtra(EXTRA_TITLE, title)
        putExtra(EXTRA_SUBTITLE, subtitle)
        putExtra(EXTRA_CALL_TYPE, callType)
        putExtra(EXTRA_STARTED_AT_MS, startedAtMs)
        if (!payloadJson.isNullOrBlank()) {
          putExtra(EXTRA_PAYLOAD_JSON, payloadJson)
        }
      }
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      } catch (t: Throwable) {
        Log.w(TAG, "startForegroundService failed", t)
      }
    }

    fun stop(context: Context) {
      try {
        context.stopService(Intent(context, CallForegroundService::class.java))
      } catch (t: Throwable) {
        Log.w(TAG, "stopService failed", t)
      }
    }
  }
}
