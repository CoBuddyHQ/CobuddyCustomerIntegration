package com.cobuddycustomer

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.Build
import android.os.PowerManager
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class CallAudioModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val lock = Any()
  private val audioManager =
    reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private val powerManager =
    reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager

  private var previousMode: Int = AudioManager.MODE_NORMAL
  private var previousSpeaker: Boolean = false
  private var previousCommunicationDevice: AudioDeviceInfo? = null
  private var focusRequest: AudioFocusRequest? = null
  private var ringtone: Ringtone? = null
  private var toneGenerator: ToneGenerator? = null
  private var audioSessionActive: Boolean = false
  private var currentSpeakerOn: Boolean = false
  private var disableProximity: Boolean = false
  private var proximityWakeLock: PowerManager.WakeLock? = null

  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    val state = when (change) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> "lost"
      AudioManager.AUDIOFOCUS_GAIN -> "gain"
      else -> return@OnAudioFocusChangeListener
    }
    emitAudioFocusEvent(state)
  }

  init {
    CallForegroundService.attachContext(reactContext)
  }

  override fun getName(): String = "CallAudioModule"

  @ReactMethod
  fun addListener(_eventName: String) {}

  @ReactMethod
  fun removeListeners(_count: Int) {}

  @ReactMethod
  fun startForegroundCallService(title: String, subtitle: String) {
    CallForegroundService.attachContext(reactApplicationContext)
    CallForegroundService.start(reactApplicationContext, title, subtitle)
  }

  @ReactMethod
  fun startForegroundCallServiceEx(
    title: String,
    subtitle: String,
    callType: String,
    startedAtMs: Double,
    payloadJson: String?,
  ) {
    CallForegroundService.attachContext(reactApplicationContext)
    CallForegroundService.start(
      reactApplicationContext,
      title,
      subtitle,
      callType,
      startedAtMs.toLong(),
      payloadJson,
    )
  }

  @ReactMethod
  fun stopForegroundCallService() {
    CallForegroundService.stop(reactApplicationContext)
  }

  @ReactMethod
  fun setProximityDisabled(disabled: Boolean) {
    synchronized(lock) {
      disableProximity = disabled
      val am = audioManager ?: return
      updateProximityLockLocked(am, audioSessionActive && !currentSpeakerOn && !disableProximity)
    }
  }

  @ReactMethod
  fun startCallAudio(speakerOn: Boolean) {
    synchronized(lock) {
      stopTonesLocked()
      val am = audioManager ?: return
      try {
        if (!audioSessionActive) {
          previousMode = am.mode
          @Suppress("DEPRECATION")
          previousSpeaker = am.isSpeakerphoneOn
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            previousCommunicationDevice = am.communicationDevice
          }
          audioSessionActive = true
        }
        abandonFocusLocked(am)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
          val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .setOnAudioFocusChangeListener(focusListener)
            .build()
          focusRequest = req
          am.requestAudioFocus(req)
        } else {
          @Suppress("DEPRECATION")
          am.requestAudioFocus(
            focusListener,
            AudioManager.STREAM_VOICE_CALL,
            AudioManager.AUDIOFOCUS_GAIN_TRANSIENT,
          )
        }
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        currentSpeakerOn = speakerOn
        applySpeakerStateLocked(am, speakerOn)
        updateProximityLockLocked(am, !speakerOn && !disableProximity)
      } catch (t: Throwable) {
        Log.w(TAG, "startCallAudio failed", t)
      }
    }
  }

  @ReactMethod
  fun setSpeakerphoneOn(enabled: Boolean) {
    synchronized(lock) {
      val am = audioManager ?: return
      try {
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        currentSpeakerOn = enabled
        applySpeakerStateLocked(am, enabled)
        updateProximityLockLocked(am, audioSessionActive && !enabled && !disableProximity)
      } catch (t: Throwable) {
        Log.w(TAG, "setSpeakerphoneOn failed", t)
      }
    }
  }

  @ReactMethod
  fun startRingtone() {
    synchronized(lock) {
      stopTonesLocked()
      try {
        val am = audioManager
        if (am != null && am.ringerMode != AudioManager.RINGER_MODE_NORMAL) {
          return
        }
        val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        val rt = RingtoneManager.getRingtone(reactApplicationContext, uri)
        if (rt != null) {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            rt.audioAttributes = AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build()
          }
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            rt.isLooping = true
          }
          ringtone = rt
          rt.play()
        }
      } catch (t: Throwable) {
        Log.w(TAG, "startRingtone failed", t)
      }
    }
  }

  @ReactMethod
  fun startRingback() {
    synchronized(lock) {
      stopTonesLocked()
      val am = audioManager
      var tg: ToneGenerator? = null
      try {
        if (am != null) {
          am.mode = AudioManager.MODE_IN_COMMUNICATION
          applySpeakerStateLocked(am, currentSpeakerOn)
        }
        tg = ToneGenerator(AudioManager.STREAM_VOICE_CALL, 45)
        tg.startTone(ToneGenerator.TONE_SUP_RINGTONE)
        toneGenerator = tg
      } catch (t: Throwable) {
        Log.w(TAG, "startRingback failed", t)
        try {
          tg?.release()
        } catch (_: Throwable) {
        }
        toneGenerator = null
      }
    }
  }

  @ReactMethod
  fun stopTones() {
    synchronized(lock) {
      stopTonesLocked()
    }
  }

  @ReactMethod
  fun stopCallAudio() {
    CallForegroundService.stop(reactApplicationContext)
    synchronized(lock) {
      stopTonesLocked()
      releaseProximityLockLocked()
      val am = audioManager ?: run {
        audioSessionActive = false
        return
      }
      if (!audioSessionActive) {
        return
      }
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val prevDev = previousCommunicationDevice
          if (prevDev != null) {
            val restored = am.setCommunicationDevice(prevDev)
            if (!restored) am.clearCommunicationDevice()
          } else {
            am.clearCommunicationDevice()
          }
        } else {
          @Suppress("DEPRECATION")
          am.isSpeakerphoneOn = previousSpeaker
        }
        am.mode = previousMode
        abandonFocusLocked(am)
      } catch (t: Throwable) {
        Log.w(TAG, "stopCallAudio failed", t)
      } finally {
        previousCommunicationDevice = null
        audioSessionActive = false
        currentSpeakerOn = false
        disableProximity = false
      }
    }
  }

  override fun invalidate() {
    stopCallAudio()
    super.invalidate()
  }

  private fun stopTonesLocked() {
    try {
      ringtone?.stop()
    } catch (t: Throwable) {
      Log.w(TAG, "ringtone stop failed", t)
    }
    ringtone = null

    try {
      toneGenerator?.stopTone()
      toneGenerator?.release()
    } catch (t: Throwable) {
      Log.w(TAG, "toneGenerator stop failed", t)
    }
    toneGenerator = null
  }

  private fun abandonFocusLocked(am: AudioManager) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        focusRequest?.let { am.abandonAudioFocusRequest(it) }
      } else {
        @Suppress("DEPRECATION")
        am.abandonAudioFocus(focusListener)
      }
    } catch (t: Throwable) {
      Log.w(TAG, "abandonAudioFocus failed", t)
    } finally {
      focusRequest = null
    }
  }

  private fun applySpeakerStateLocked(am: AudioManager, enabled: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val devices = am.availableCommunicationDevices
      val target = if (enabled) {
        devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
      } else {
        // Prefer connected headsets (Bluetooth BLE/SCO or wired/USB) over built-in earpiece.
        val priority = listOf(
          AudioDeviceInfo.TYPE_BLE_HEADSET,
          AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
          AudioDeviceInfo.TYPE_WIRED_HEADSET,
          AudioDeviceInfo.TYPE_USB_HEADSET,
          AudioDeviceInfo.TYPE_BUILTIN_EARPIECE,
        )
        priority.firstNotNullOfOrNull { type -> devices.firstOrNull { it.type == type } }
      }
      if (target != null) {
        val ok = am.setCommunicationDevice(target)
        if (!ok) {
          Log.w(TAG, "setCommunicationDevice returned false for type=${target.type}")
        }
      }
      return
    }
    @Suppress("DEPRECATION")
    am.isSpeakerphoneOn = enabled
  }

  private fun hasHeadsetConnected(am: AudioManager): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      return am.availableCommunicationDevices.any {
        it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
          it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
          it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
          it.type == AudioDeviceInfo.TYPE_USB_HEADSET
      }
    }
    return false
  }

  private fun updateProximityLockLocked(am: AudioManager, wantEarpieceLock: Boolean) {
    if (!wantEarpieceLock || hasHeadsetConnected(am)) {
      releaseProximityLockLocked()
      return
    }
    val pm = powerManager ?: return
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return
    if (!pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) return
    try {
      if (proximityWakeLock == null) {
        proximityWakeLock = pm.newWakeLock(
          PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK,
          "${reactApplicationContext.packageName}:call_proximity",
        )
      }
      if (proximityWakeLock?.isHeld == false) {
        proximityWakeLock?.acquire(2 * 60 * 60 * 1000L)
      }
    } catch (t: Throwable) {
      Log.w(TAG, "acquire proximity wake lock failed", t)
    }
  }

  private fun releaseProximityLockLocked() {
    try {
      if (proximityWakeLock?.isHeld == true) {
        proximityWakeLock?.release()
      }
    } catch (t: Throwable) {
      Log.w(TAG, "release proximity wake lock failed", t)
    }
    proximityWakeLock = null
  }

  private fun emitAudioFocusEvent(state: String) {
    try {
      if (!reactApplicationContext.hasActiveReactInstance()) return
      reactApplicationContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("CoBuddyAudioFocusChanged", Arguments.createMap().apply { putString("state", state) })
    } catch (t: Throwable) {
      Log.w(TAG, "emitAudioFocusEvent failed", t)
    }
  }

  companion object {
    private const val TAG = "CallAudioModule"
  }
}
