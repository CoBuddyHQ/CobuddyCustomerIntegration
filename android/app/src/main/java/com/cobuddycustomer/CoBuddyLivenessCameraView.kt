package com.cobuddycustomer

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.view.Choreographer
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.Event
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetector
import com.google.mlkit.vision.face.FaceDetectorOptions
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * In-app front-camera selfie view powered by CameraX + Google ML Kit Face Detection.
 *
 * Security & privacy invariants:
 * - Strictly binds CameraSelector.DEFAULT_FRONT_CAMERA. NEVER falls back to rear camera.
 * - Releases camera & ML Kit detector immediately on pause, destroy, unmount, or release().
 * - Emits only geometric/pose/quality metrics to JS (no images, no embeddings, no logs).
 * - Saves at most one upright JPEG into app cacheDir (never public gallery/MediaStore).
 */
class CoBuddyLivenessCameraView(
  private val themedContext: ThemedReactContext,
) : FrameLayout(themedContext), LifecycleEventListener {

  private val previewView = PreviewView(themedContext).apply {
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
  }

  private val overlayView = FaceOvalOverlayView(themedContext).apply {
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }

  private var cameraProvider: ProcessCameraProvider? = null
  private var imageCapture: ImageCapture? = null
  private var analysisExecutor: ExecutorService? = null
  private var faceDetector: FaceDetector? = null
  private var isBound = false
  private var isActive = true
  private var lastAnalysisMs = 0L
  private val isAnalyzing = AtomicBoolean(false)
  private val isReleased = AtomicBoolean(false)
  private val frameCallback = Choreographer.FrameCallback { manuallyLayoutChildren() }

  init {
    addView(previewView)
    addView(overlayView)
    themedContext.addLifecycleEventListener(this)
    CoBuddyLivenessCameraModule.registerActiveView(this)
    Choreographer.getInstance().postFrameCallback(frameCallback)
  }

  override fun requestLayout() {
    super.requestLayout()
    post { manuallyLayoutChildren() }
  }

  private fun manuallyLayoutChildren() {
    if (width <= 0 || height <= 0) return
    val wSpec = MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY)
    val hSpec = MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    previewView.measure(wSpec, hSpec)
    previewView.layout(0, 0, width, height)
    overlayView.measure(wSpec, hSpec)
    overlayView.layout(0, 0, width, height)
  }

  fun setActive(active: Boolean) {
    if (isActive == active) return
    isActive = active
    if (active) {
      isReleased.set(false)
      startCamera()
    } else {
      stopCamera()
    }
  }

  fun setActiveChallenge(challenge: String?) {
    overlayView.setActiveChallenge(challenge)
  }

  fun setProgress(progress: Float) {
    overlayView.setProgress(progress)
  }

  fun setRingColor(hex: String?) {
    overlayView.setRingColor(hex)
  }

  fun setScrimColor(hex: String?) {
    overlayView.setScrimColor(hex)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    CoBuddyLivenessCameraModule.registerActiveView(this)
    if (isActive) {
      startCamera()
    }
  }

  private fun ensureDetector(): FaceDetector {
    faceDetector?.let { return it }
    val options = FaceDetectorOptions.Builder()
      .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
      .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
      .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
      .setMinFaceSize(0.20f)
      .enableTracking()
      .build()
    return FaceDetection.getClient(options).also { faceDetector = it }
  }

  private fun ensureExecutor(): ExecutorService {
    val existing = analysisExecutor
    if (existing != null && !existing.isShutdown) return existing
    return Executors.newSingleThreadExecutor().also { analysisExecutor = it }
  }

  fun startCamera() {
    if (isBound || isReleased.get() || !isActive) return

    val hasPerm = ContextCompat.checkSelfPermission(
      themedContext,
      Manifest.permission.CAMERA,
    ) == PackageManager.PERMISSION_GRANTED
    if (!hasPerm) {
      emitError(
        "PERMISSION_DENIED",
        "Camera permission is required for live front-camera selfie verification.",
      )
      return
    }

    val lifecycleOwner = themedContext.currentActivity as? LifecycleOwner
    if (lifecycleOwner == null) {
      emitError(
        "ACTIVITY_NOT_READY",
        "Screen is not ready to initialize the front camera. Please retry.",
      )
      return
    }

    val future = ProcessCameraProvider.getInstance(themedContext)
    future.addListener({
      if (isReleased.get() || !isActive || !isAttachedToWindow) return@addListener
      try {
        val provider = future.get()
        cameraProvider = provider

        // STRICT FRONT CAMERA ONLY — never fall back to rear camera!
        val hasFront = try {
          provider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)
        } catch (_: Throwable) {
          false
        }
        if (!hasFront) {
          emitError(
            "FRONT_CAMERA_UNAVAILABLE",
            "Front-facing camera is unavailable on this device. Rear camera fallback is disabled for selfie verification.",
          )
          return@addListener
        }

        val preview = Preview.Builder().build().also {
          it.surfaceProvider = previewView.surfaceProvider
        }

        val capture = ImageCapture.Builder()
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .build()
        imageCapture = capture

        val analysis = ImageAnalysis.Builder()
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .build()

        val exec = ensureExecutor()
        val detector = ensureDetector()
        analysis.setAnalyzer(exec) { imageProxy ->
          processFrame(imageProxy, detector)
        }

        provider.unbindAll()
        provider.bindToLifecycle(
          lifecycleOwner,
          CameraSelector.DEFAULT_FRONT_CAMERA,
          preview,
          capture,
          analysis,
        )
        isBound = true
        emitReady()
      } catch (_: Throwable) {
        isBound = false
        emitError(
          "CAMERA_INIT_FAILED",
          "Could not start the front-facing camera. Please close other camera apps and retry.",
        )
      }
    }, ContextCompat.getMainExecutor(themedContext))
  }

  @OptIn(ExperimentalGetImage::class)
  private fun processFrame(imageProxy: ImageProxy, detector: FaceDetector) {
    val now = System.currentTimeMillis()
    if (isReleased.get() || now - lastAnalysisMs < 110L || !isAnalyzing.compareAndSet(false, true)) {
      imageProxy.close()
      return
    }
    lastAnalysisMs = now

    val mediaImage = imageProxy.image
    if (mediaImage == null) {
      isAnalyzing.set(false)
      imageProxy.close()
      return
    }

    val rotationDegrees = imageProxy.imageInfo.rotationDegrees
    val (brightness, sharpness) = computeYPlaneMetrics(
      imageProxy.planes[0].buffer,
      imageProxy.width,
      imageProxy.height,
      imageProxy.planes[0].rowStride,
      imageProxy.planes[0].pixelStride,
    )

    val uprightW = if (rotationDegrees == 90 || rotationDegrees == 270) imageProxy.height else imageProxy.width
    val uprightH = if (rotationDegrees == 90 || rotationDegrees == 270) imageProxy.width else imageProxy.height
    val inputImage = InputImage.fromMediaImage(mediaImage, rotationDegrees)

    detector.process(inputImage)
      .addOnSuccessListener { faces ->
        if (isReleased.get()) return@addOnSuccessListener
        val payload = Arguments.createMap().apply {
          putInt("faceCount", faces.size)
          putDouble("brightness", brightness.toDouble())
          putDouble("sharpness", sharpness.toDouble())
          putInt("rotationDegrees", rotationDegrees)
          putInt("frameWidth", uprightW)
          putInt("frameHeight", uprightH)
          putDouble("timestampMs", System.currentTimeMillis().toDouble())

          if (faces.size == 1) {
            val f = faces[0]
            val box = f.boundingBox
            val faceRatio = box.height().toFloat() / uprightH.coerceAtLeast(1).toFloat()
            val rawCenterX = box.centerX().toFloat() / uprightW.coerceAtLeast(1).toFloat()
            // Mirror X to match front-camera PreviewView coordinate space
            val mirroredCenterX = (1f - rawCenterX).coerceIn(0f, 1f)
            val centerY = (box.centerY().toFloat() / uprightH.coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)

            putDouble("faceRatio", faceRatio.toDouble())
            putDouble("centerX", mirroredCenterX.toDouble())
            putDouble("centerY", centerY.toDouble())
            putDouble("yaw", f.headEulerAngleY.toDouble())
            putDouble("pitch", f.headEulerAngleX.toDouble())
            putDouble("roll", f.headEulerAngleZ.toDouble())
            f.leftEyeOpenProbability?.let { putDouble("leftEyeOpen", it.toDouble()) }
            f.rightEyeOpenProbability?.let { putDouble("rightEyeOpen", it.toDouble()) }
          } else {
            putDouble("faceRatio", 0.0)
            putDouble("centerX", 0.5)
            putDouble("centerY", 0.5)
            putDouble("yaw", 0.0)
            putDouble("pitch", 0.0)
            putDouble("roll", 0.0)
          }
        }
        emitFaceFrame(payload)
      }
      .addOnCompleteListener {
        isAnalyzing.set(false)
        imageProxy.close()
      }
  }

  /**
   * Computes mean luminance (0..255) and normalized edge-gradient sharpness proxy (0..1)
   * directly on the central 60% of the Y plane without allocating Bitmaps.
   */
  private fun computeYPlaneMetrics(
    buffer: ByteBuffer,
    width: Int,
    height: Int,
    rowStride: Int,
    pixelStride: Int,
  ): Pair<Float, Float> {
    if (width <= 16 || height <= 16) return Pair(128f, 0.5f)
    val startX = (width * 0.2f).toInt()
    val endX = (width * 0.8f).toInt()
    val startY = (height * 0.2f).toInt()
    val endY = (height * 0.8f).toInt()
    val step = 8
    val dup = buffer.duplicate()
    val limit = dup.limit()

    var sumLuma = 0.0
    var sumGrad = 0.0
    var count = 0
    var gradCount = 0

    var y = startY
    while (y < endY - step) {
      val rowOffset = y * rowStride
      val nextRowOffset = (y + step) * rowStride
      var x = startX
      while (x < endX - step) {
        val idx = rowOffset + x * pixelStride
        val idxRight = rowOffset + (x + step) * pixelStride
        val idxDown = nextRowOffset + x * pixelStride
        if (idx >= 0 && idx < limit) {
          val p = dup.get(idx).toInt() and 0xFF
          sumLuma += p
          count++
          if (idxRight < limit && idxDown < limit) {
            val pr = dup.get(idxRight).toInt() and 0xFF
            val pd = dup.get(idxDown).toInt() and 0xFF
            sumGrad += abs(p - pr) + abs(p - pd)
            gradCount++
          }
        }
        x += step
      }
      y += step
    }

    val brightness = if (count > 0) (sumLuma / count).toFloat() else 128f
    val meanGrad = if (gradCount > 0) (sumGrad / (gradCount * 2.0)).toFloat() else 0f
    val sharpness = (meanGrad / 18f).coerceIn(0f, 1f)
    return Pair(brightness, sharpness)
  }

  @SuppressLint("RestrictedApi")
  fun captureStill(promise: Promise) {
    val capture = imageCapture
    if (!isBound || capture == null || isReleased.get()) {
      promise.reject("CAMERA_NOT_READY", "Front camera is not ready for capture.")
      return
    }
    val exec = ensureExecutor()
    capture.takePicture(
      exec,
      object : ImageCapture.OnImageCapturedCallback() {
        override fun onCaptureSuccess(image: ImageProxy) {
          try {
            val buffer = image.planes[0].buffer
            val bytes = ByteArray(buffer.remaining())
            buffer.get(bytes)
            val rot = image.imageInfo.rotationDegrees
            image.close()

            val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
              ?: throw IllegalStateException("Failed to decode captured front-camera image.")
            val rotated = if (rot != 0) {
              val m = Matrix().apply { postRotate(rot.toFloat()) }
              Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true).also {
                if (it !== decoded) decoded.recycle()
              }
            } else {
              decoded
            }

            val maxDim = 1280
            val curMax = max(rotated.width, rotated.height)
            val finalBmp = if (curMax > maxDim) {
              val scale = maxDim.toFloat() / curMax.toFloat()
              val tw = max(1, (rotated.width * scale).toInt())
              val th = max(1, (rotated.height * scale).toInt())
              Bitmap.createScaledBitmap(rotated, tw, th, true).also {
                if (it !== rotated) rotated.recycle()
              }
            } else {
              rotated
            }

            val outFile = File(themedContext.cacheDir, "cobuddy_selfie_${UUID.randomUUID()}.jpg")
            FileOutputStream(outFile).use { fos ->
              finalBmp.compress(Bitmap.CompressFormat.JPEG, 90, fos)
            }
            val outW = finalBmp.width
            val outH = finalBmp.height
            finalBmp.recycle()

            val map = Arguments.createMap().apply {
              putString("uri", "file://${outFile.absolutePath}")
              putString("fileName", outFile.name)
              putString("type", "image/jpeg")
              putInt("width", outW)
              putInt("height", outH)
              putDouble("fileSize", outFile.length().toDouble())
              putString("cameraFacing", "front")
            }
            promise.resolve(map)
          } catch (e: Throwable) {
            try { image.close() } catch (_: Throwable) {}
            promise.reject("CAPTURE_FAILED", e.message ?: "Failed to process captured selfie.")
          }
        }

        override fun onError(exception: ImageCaptureException) {
          promise.reject("CAPTURE_FAILED", exception.message ?: "Failed to capture selfie image.")
        }
      },
    )
  }

  fun stopCamera() {
    isBound = false
    imageCapture = null
    try {
      cameraProvider?.unbindAll()
    } catch (_: Throwable) {}
    try {
      faceDetector?.close()
    } catch (_: Throwable) {}
    faceDetector = null
  }

  fun release() {
    if (!isReleased.compareAndSet(false, true)) return
    stopCamera()
    try {
      analysisExecutor?.shutdownNow()
    } catch (_: Throwable) {}
    analysisExecutor = null
  }

  override fun onHostResume() {
    if (isActive && !isReleased.get() && isAttachedToWindow) {
      startCamera()
    }
  }

  override fun onHostPause() {
    stopCamera()
  }

  override fun onHostDestroy() {
    release()
    themedContext.removeLifecycleEventListener(this)
  }

  override fun onDetachedFromWindow() {
    Choreographer.getInstance().removeFrameCallback(frameCallback)
    release()
    themedContext.removeLifecycleEventListener(this)
    CoBuddyLivenessCameraModule.unregisterActiveView(this)
    super.onDetachedFromWindow()
  }

  private fun dispatch(eventName: String, payload: WritableMap) {
    post {
      if (id <= 0) return@post
      val surfaceId = UIManagerHelper.getSurfaceId(this)
      val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(themedContext, id)
      dispatcher?.dispatchEvent(SimpleEvent(surfaceId, id, eventName, payload))
    }
  }

  private fun emitReady() {
    val map = Arguments.createMap().apply {
      putString("cameraFacing", "front")
      putBoolean("ready", true)
    }
    dispatch("onCameraReady", map)
  }

  private fun emitError(code: String, message: String) {
    val map = Arguments.createMap().apply {
      putString("code", code)
      putString("message", message)
    }
    dispatch("onCameraError", map)
  }

  private fun emitFaceFrame(payload: WritableMap) {
    dispatch("onFaceFrame", payload)
  }

  private class SimpleEvent(
    surfaceId: Int,
    viewTag: Int,
    private val name: String,
    private val payload: WritableMap,
  ) : Event<SimpleEvent>(surfaceId, viewTag) {
    override fun getEventName(): String = name
    override fun getEventData(): WritableMap = payload
  }
}
