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
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class CallAudioModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val audioManager =
    reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private var previousMode: Int = AudioManager.MODE_NORMAL
  private var previousSpeaker: Boolean = false
  private var focusRequest: AudioFocusRequest? = null
  private var ringtone: Ringtone? = null
  private var toneGenerator: ToneGenerator? = null
  private var audioSessionActive: Boolean = false

  override fun getName(): String = "CallAudioModule"

  @ReactMethod
  fun startCallAudio(speakerOn: Boolean) {
    stopTones()
    val am = audioManager ?: return
    try {
      if (!audioSessionActive) {
        previousMode = am.mode
        previousSpeaker = am.isSpeakerphoneOn
        audioSessionActive = true
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val attrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(attrs)
          .build()
        focusRequest = req
        am.requestAudioFocus(req)
      } else {
        @Suppress("DEPRECATION")
        am.requestAudioFocus(
          null,
          AudioManager.STREAM_VOICE_CALL,
          AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
        )
      }
      am.mode = AudioManager.MODE_IN_COMMUNICATION
      applySpeakerState(am, speakerOn)
    } catch (_: Throwable) {
    }
  }

  @ReactMethod
  fun setSpeakerphoneOn(enabled: Boolean) {
    val am = audioManager ?: return
    try {
      am.mode = AudioManager.MODE_IN_COMMUNICATION
      applySpeakerState(am, enabled)
    } catch (_: Throwable) {
    }
  }

  @ReactMethod
  fun startRingtone() {
    stopTones()
    try {
      val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      val rt = RingtoneManager.getRingtone(reactApplicationContext, uri)
      ringtone = rt
      rt?.play()
    } catch (_: Throwable) {
    }
  }

  @ReactMethod
  fun startRingback() {
    stopTones()
    try {
      val tg = ToneGenerator(AudioManager.STREAM_VOICE_CALL, 45)
      toneGenerator = tg
      tg.startTone(ToneGenerator.TONE_SUP_RINGTONE)
    } catch (_: Throwable) {
    }
  }

  @ReactMethod
  fun stopTones() {
    try {
      ringtone?.stop()
    } catch (_: Throwable) {
    }
    ringtone = null

    try {
      toneGenerator?.stopTone()
      toneGenerator?.release()
    } catch (_: Throwable) {
    }
    toneGenerator = null
  }

  @ReactMethod
  fun stopCallAudio() {
    stopTones()
    val am = audioManager ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        am.clearCommunicationDevice()
      }
      @Suppress("DEPRECATION")
      am.isSpeakerphoneOn = previousSpeaker
      if (audioSessionActive) {
        am.mode = previousMode
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        focusRequest?.let { am.abandonAudioFocusRequest(it) }
      } else {
        @Suppress("DEPRECATION")
        am.abandonAudioFocus(null)
      }
    } catch (_: Throwable) {
    } finally {
      focusRequest = null
      audioSessionActive = false
    }
  }

  private fun applySpeakerState(am: AudioManager, enabled: Boolean) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val targetType = if (enabled) {
        AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
      } else {
        AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
      }
      val device = am.availableCommunicationDevices.firstOrNull { it.type == targetType }
      if (device != null) {
        am.setCommunicationDevice(device)
      }
    }
    @Suppress("DEPRECATION")
    am.isSpeakerphoneOn = enabled
  }
}
