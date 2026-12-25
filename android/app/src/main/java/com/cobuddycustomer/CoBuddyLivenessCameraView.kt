package com.cobuddycustomer

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
import android.util.Size
import android.view.Choreographer
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.Observer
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
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.abs
import kotlin.math.max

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
    // COMPATIBLE uses TextureView so FaceOvalOverlayView composites cleanly inside RN Modals/Dialogs
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
    setBackgroundColor(Color.BLACK)
  }

  private val overlayView = FaceOvalOverlayView(themedContext).apply {
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }

  private var cameraProvider: ProcessCameraProvider? = null
  private var activeCamera: Camera? = null
  private var imageCapture: ImageCapture? = null
  private var imageAnalysis: ImageAnalysis? = null
  private var analysisExecutor: ExecutorService? = null
  private var faceDetector: FaceDetector? = null
  private var streamStateObserver: Observer<PreviewView.StreamState>? = null
  private var cameraStateObserver: Observer<CameraState>? = null
  private var boundOwner: LifecycleOwner? = null

  private var isBound = false
  private var isActive = true
  private var readyEmitted = false
  private var lastAnalysisMs = 0L
  private var useFallbackYuvCapture = false
  private var fallbackAttempted = false
  @Volatile private var pendingYuvCapturePromise: Promise? = null
  private val isStarting = AtomicBoolean(false)
  private val isAnalyzing = AtomicBoolean(false)
  private val isReleased = AtomicBoolean(false)
  private val consecutiveMlFailures = AtomicInteger(0)
  private val emittedFrames = AtomicInteger(0)

  private val startRunnable = Runnable {
    if (!isReleased.get() && isActive && isAttachedToWindow && width > 0 && height > 0) {
      startCamera()
    }
  }

  private val frameCallback = Choreographer.FrameCallback {
    manuallyLayoutChildren()
  }

  init {
    setBackgroundColor(Color.BLACK)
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

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    manuallyLayoutChildren()
    if (w > 0 && h > 0 && isActive && !isBound && !isReleased.get()) {
      removeCallbacks(startRunnable)
      postDelayed(startRunnable, 120L)
    }
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    manuallyLayoutChildren()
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
      removeCallbacks(startRunnable)
      postDelayed(startRunnable, 120L)
    } else {
      removeCallbacks(startRunnable)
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
      removeCallbacks(startRunnable)
      // Give RN Modal / Dialog window a frame to attach TextureView surface before binding CameraX
      postDelayed(startRunnable, 150L)
    }
  }

  private fun ensureDetector(): FaceDetector {
    faceDetector?.let { return it }
    val options = FaceDetectorOptions.Builder()
      .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
      .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
      .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
      .setMinFaceSize(0.18f)
      .enableTracking()
      .build()
    return FaceDetection.getClient(options).also { faceDetector = it }
  }

  private fun ensureExecutor(): ExecutorService {
    val existing = analysisExecutor
    if (existing != null && !existing.isShutdown) return existing
    return Executors.newSingleThreadExecutor().also { analysisExecutor = it }
  }

  private fun clearObservers() {
    val owner = boundOwner
    streamStateObserver?.let { obs ->
      try {
        if (owner != null) previewView.previewStreamState.removeObserver(obs)
        else previewView.previewStreamState.removeObserver(obs)
      } catch (_: Throwable) {}
    }
    streamStateObserver = null

    cameraStateObserver?.let { obs ->
      try {
        activeCamera?.cameraInfo?.cameraState?.removeObserver(obs)
      } catch (_: Throwable) {}
    }
    cameraStateObserver = null
    activeCamera = null
    boundOwner = null
  }

  fun startCamera() {
    if (isBound || isReleased.get() || !isActive || !isStarting.compareAndSet(false, true)) return

    val hasPerm = ContextCompat.checkSelfPermission(
      themedContext,
      Manifest.permission.CAMERA,
    ) == PackageManager.PERMISSION_GRANTED
    if (!hasPerm) {
      isStarting.set(false)
      emitError(
        "PERMISSION_DENIED",
        "Camera permission is required for live front-camera selfie verification.",
      )
      return
    }

    val lifecycleOwner = themedContext.currentActivity as? LifecycleOwner
    if (lifecycleOwner == null) {
      isStarting.set(false)
      emitError(
        "ACTIVITY_NOT_READY",
        "Screen is not ready to initialize the front camera. Please retry.",
      )
      return
    }

    // Ensure PreviewView has valid measured bounds before acquiring SurfaceTexture
    manuallyLayoutChildren()

    val future = ProcessCameraProvider.getInstance(themedContext)
    future.addListener({
      if (isReleased.get() || !isActive || !isAttachedToWindow) {
        isStarting.set(false)
        return@addListener
      }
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
          isStarting.set(false)
          emitError(
            "FRONT_CAMERA_UNAVAILABLE",
            "Front-facing camera is unavailable on this device. Rear camera fallback is disabled for selfie verification.",
          )
          return@addListener
        }

        readyEmitted = false
        consecutiveMlFailures.set(0)
        emittedFrames.set(0)
        useFallbackYuvCapture = false
        fallbackAttempted = false
        bindCameraStream(provider, lifecycleOwner, includeImageCapture = true)
      } catch (t: Throwable) {
        isBound = false
        isStarting.set(false)
        clearObservers()
        emitError(
          "CAMERA_INIT_FAILED",
          "Could not start the front-facing camera. Please close other camera apps and retry.",
        )
      }
    }, ContextCompat.getMainExecutor(themedContext))
  }

  /**
   * Attempts standard 3-use-case bind (Preview + ImageCapture + ImageAnalysis).
   * On MediaTek/Vivo LIMITED/LEGACY HALs (e.g. Vivo Y56 ERROR_STREAM_CONFIG code 4),
   * automatically unbinds cleanly and falls back to 2-use-case Preview + ImageAnalysis
   * capturing upright JPEG directly from the live front-facing YUV frame.
   * NEVER falls back to rear camera or bypasses liveness.
   */
  private fun bindCameraStream(
    provider: ProcessCameraProvider,
    lifecycleOwner: LifecycleOwner,
    includeImageCapture: Boolean,
  ) {
    try {
      clearObservers()
      try { imageAnalysis?.clearAnalyzer() } catch (_: Throwable) {}
      imageAnalysis = null
      imageCapture = null
      try { provider.unbindAll() } catch (_: Throwable) {}

      val previewSelector = ResolutionSelector.Builder()
        .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
        .build()

      val preview = Preview.Builder()
        .setResolutionSelector(previewSelector)
        .build()
        .also {
          it.surfaceProvider = previewView.surfaceProvider
        }

      // Explicit 640x480 analysis stream guarantees wide compatibility on Xiaomi/Vivo/MediaTek HALs
      val analysisSelector = ResolutionSelector.Builder()
        .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
        .setResolutionStrategy(
          ResolutionStrategy(
            Size(640, 480),
            ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER,
          ),
        )
        .build()

      val analysis = ImageAnalysis.Builder()
        .setResolutionSelector(analysisSelector)
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .build()
      imageAnalysis = analysis

      val exec = ensureExecutor()
      val detector = ensureDetector()
      analysis.setAnalyzer(exec) { imageProxy ->
        processFrame(imageProxy, detector)
      }

      val camera = if (includeImageCapture) {
        val captureSelector = ResolutionSelector.Builder()
          .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
          .setResolutionStrategy(
            ResolutionStrategy(
              Size(1280, 960),
              ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
            ),
          )
          .build()
        val capture = ImageCapture.Builder()
          .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
          .setResolutionSelector(captureSelector)
          .build()
        imageCapture = capture
        useFallbackYuvCapture = false
        provider.bindToLifecycle(
          lifecycleOwner,
          CameraSelector.DEFAULT_FRONT_CAMERA,
          preview,
          capture,
          analysis,
        )
      } else {
        useFallbackYuvCapture = true
        provider.bindToLifecycle(
          lifecycleOwner,
          CameraSelector.DEFAULT_FRONT_CAMERA,
          preview,
          analysis,
        )
      }

      activeCamera = camera
      boundOwner = lifecycleOwner
      isBound = true
      isStarting.set(false)

      // Observe real PreviewView stream state so UI only switches out of "Starting..." when pixels stream
      val sObs = Observer<PreviewView.StreamState> { state ->
        if (state == PreviewView.StreamState.STREAMING && !readyEmitted && !isReleased.get()) {
          readyEmitted = true
          emitReady(if (useFallbackYuvCapture) "STREAMING_YUV_FALLBACK" else "STREAMING")
        }
      }
      streamStateObserver = sObs
      previewView.previewStreamState.observe(lifecycleOwner, sObs)

      // Surface real CameraX hardware/HAL errors immediately and trigger 2-use-case fallback on ERROR_STREAM_CONFIG (4)
      val cObs = Observer<CameraState> { state ->
        val err = state.error ?: return@Observer
        if (err.code == CameraState.ERROR_STREAM_CONFIG && includeImageCapture && !fallbackAttempted && !isReleased.get()) {
          fallbackAttempted = true
          post {
            if (!isReleased.get() && isActive) {
              bindCameraStream(provider, lifecycleOwner, includeImageCapture = false)
            }
          }
          return@Observer
        }
        val msg = when (err.code) {
          CameraState.ERROR_CAMERA_IN_USE -> "Camera is currently in use by another app. Close it and tap Retry."
          CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Too many camera sessions open. Close other apps and tap Retry."
          CameraState.ERROR_CAMERA_DISABLED -> "Camera is disabled by device policy."
          CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "Disable Do Not Disturb mode to open the camera."
          CameraState.ERROR_STREAM_CONFIG -> "Front camera stream configuration is unsupported on this device. Tap Retry."
          else -> "Front camera stream interrupted (code ${err.code}). Tap Retry."
        }
        emitError("CAMERA_STATE_${err.code}", msg)
      }
      cameraStateObserver = cObs
      camera.cameraInfo.cameraState.observe(lifecycleOwner, cObs)

      if (previewView.previewStreamState.value == PreviewView.StreamState.STREAMING && !readyEmitted) {
        readyEmitted = true
        emitReady(if (useFallbackYuvCapture) "STREAMING_YUV_FALLBACK" else "STREAMING")
      }
    } catch (_: Throwable) {
      if (includeImageCapture && !fallbackAttempted && !isReleased.get()) {
        fallbackAttempted = true
        bindCameraStream(provider, lifecycleOwner, includeImageCapture = false)
        return
      }
      isBound = false
      isStarting.set(false)
      clearObservers()
      emitError(
        "CAMERA_INIT_FAILED",
        "Could not start the front-facing camera. Please close other camera apps and retry.",
      )
    }
  }

  @OptIn(ExperimentalGetImage::class)
  private fun processFrame(imageProxy: ImageProxy, detector: FaceDetector) {
    // Fulfill YUV-fallback capture immediately if requested (e.g. Vivo Y56 2-use-case mode)
    val yuvPromise = pendingYuvCapturePromise
    if (yuvPromise != null && !isReleased.get()) {
      pendingYuvCapturePromise = null
      saveYuvFrameAsJpeg(imageProxy, yuvPromise)
      return
    }

    val now = System.currentTimeMillis()
    if (isReleased.get() || now - lastAnalysisMs < 110L || !isAnalyzing.compareAndSet(false, true)) {
      imageProxy.close()
      return
    }
    lastAnalysisMs = now

    try {
      val mediaImage = imageProxy.image
      if (mediaImage == null || imageProxy.planes.isEmpty()) {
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
          consecutiveMlFailures.set(0)
          val frameNum = emittedFrames.incrementAndGet()
          if (!readyEmitted) {
            readyEmitted = true
            emitReady("FRAME_ACTIVE")
          }
          val payload = Arguments.createMap().apply {
            putInt("faceCount", faces.size)
            putInt("frameIndex", frameNum)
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
        .addOnFailureListener {
          if (isReleased.get()) return@addOnFailureListener
          val failCount = consecutiveMlFailures.incrementAndGet()
          if (failCount == 5) {
            emitError(
              "MLKIT_ANALYSIS_FAILED",
              "Face detection failed on camera frames. Please retry with good lighting.",
            )
          }
        }
        .addOnCompleteListener {
          isAnalyzing.set(false)
          imageProxy.close()
        }
    } catch (_: Throwable) {
      isAnalyzing.set(false)
      try { imageProxy.close() } catch (_: Throwable) {}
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

  private fun saveYuvFrameAsJpeg(imageProxy: ImageProxy, promise: Promise) {
    try {
      val width = imageProxy.width
      val height = imageProxy.height
      val nv21 = yuv420ToNv21(imageProxy)
      val rot = imageProxy.imageInfo.rotationDegrees
      imageProxy.close()

      val yuv = YuvImage(nv21, ImageFormat.NV21, width, height, null)
      val baos = ByteArrayOutputStream()
      yuv.compressToJpeg(Rect(0, 0, width, height), 92, baos)
      val jpegBytes = baos.toByteArray()

      val decoded = BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.size)
        ?: throw IllegalStateException("Failed to decode fallback front-camera frame.")
      val rotated = if (rot != 0) {
        val m = Matrix().apply { postRotate(rot.toFloat()) }
        Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true).also {
          if (it !== decoded) decoded.recycle()
        }
      } else {
        decoded
      }

      val outFile = File(themedContext.cacheDir, "cobuddy_selfie_${UUID.randomUUID()}.jpg")
      FileOutputStream(outFile).use { fos ->
        rotated.compress(Bitmap.CompressFormat.JPEG, 92, fos)
      }
      val outW = rotated.width
      val outH = rotated.height
      rotated.recycle()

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
      try { imageProxy.close() } catch (_: Throwable) {}
      promise.reject("CAPTURE_FAILED", e.message ?: "Failed to save fallback front-camera frame.")
    }
  }

  private fun yuv420ToNv21(image: ImageProxy): ByteArray {
    val width = image.width
    val height = image.height
    val yPlane = image.planes[0]
    val uPlane = image.planes[1]
    val vPlane = image.planes[2]
    val yBuffer = yPlane.buffer.duplicate()
    val uBuffer = uPlane.buffer.duplicate()
    val vBuffer = vPlane.buffer.duplicate()
    val nv21 = ByteArray(width * height + (width * height) / 2)

    var pos = 0
    val yRowStride = yPlane.rowStride
    val yPixelStride = yPlane.pixelStride
    for (row in 0 until height) {
      val rowStart = row * yRowStride
      if (yPixelStride == 1) {
        yBuffer.position(rowStart)
        yBuffer.get(nv21, pos, width)
        pos += width
      } else {
        for (col in 0 until width) {
          nv21[pos++] = yBuffer.get(rowStart + col * yPixelStride)
        }
      }
    }

    val chromaHeight = height / 2
    val chromaWidth = width / 2
    val uRowStride = uPlane.rowStride
    val vRowStride = vPlane.rowStride
    val uPixelStride = uPlane.pixelStride
    val vPixelStride = vPlane.pixelStride
    for (row in 0 until chromaHeight) {
      val uRow = row * uRowStride
      val vRow = row * vRowStride
      for (col in 0 until chromaWidth) {
        nv21[pos++] = vBuffer.get(vRow + col * vPixelStride)
        nv21[pos++] = uBuffer.get(uRow + col * uPixelStride)
      }
    }
    return nv21
  }

  @SuppressLint("RestrictedApi")
  fun captureStill(promise: Promise) {
    if (!isBound || isReleased.get()) {
      promise.reject("CAMERA_NOT_READY", "Front camera is not ready for capture.")
      return
    }
    val capture = imageCapture
    if (useFallbackYuvCapture || capture == null) {
      pendingYuvCapturePromise = promise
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
          // Graceful fallback to live YUV frame capture if ImageCapture stream errors on LIMITED HAL
          if (!isReleased.get() && isBound) {
            pendingYuvCapturePromise = promise
            return
          }
          promise.reject("CAPTURE_FAILED", exception.message ?: "Failed to capture selfie image.")
        }
      },
    )
  }

  fun stopCamera() {
    removeCallbacks(startRunnable)
    isBound = false
    isStarting.set(false)
    readyEmitted = false
    pendingYuvCapturePromise?.let {
      pendingYuvCapturePromise = null
      try { it.reject("CAMERA_STOPPED", "Camera stopped before capture completed.") } catch (_: Throwable) {}
    }
    try { imageAnalysis?.clearAnalyzer() } catch (_: Throwable) {}
    imageAnalysis = null
    imageCapture = null
    clearObservers()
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
      removeCallbacks(startRunnable)
      postDelayed(startRunnable, 150L)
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
      @Suppress("DEPRECATION")
      val dispatcher = UIManagerHelper.getEventDispatcherForReactTag(themedContext, id)
      dispatcher?.dispatchEvent(SimpleEvent(surfaceId, id, eventName, payload))
    }
  }

  private fun emitReady(streamState: String) {
    val map = Arguments.createMap().apply {
      putString("cameraFacing", "front")
      putBoolean("ready", true)
      putString("streamState", streamState)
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
