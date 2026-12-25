package com.cobuddycustomer

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.SurfaceTexture
import android.graphics.YuvImage
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.media.Image
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.util.Size
import android.view.Choreographer
import android.view.Surface
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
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
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * Capability-based 4-tier front-camera selfie & liveness view.
 *
 * Strictly enforces FRONT camera only (never rear camera fallback, never bypasses liveness).
 *
 * Downgrade ladder (automatic on ERROR_STREAM_CONFIG / bind failure / 0 frames in 3.5s):
 * - Tier 1 (T1_CAMX_3): CameraX Preview + ImageCapture + ImageAnalysis (advertised sizes)
 * - Tier 2 (T2_CAMX_2): CameraX Preview + ImageAnalysis (advertised matched sizes, YUV capture)
 * - Tier 3 (T3_CAMX_1_YUV): CameraX ImageAnalysis ONLY (single YUV stream + ImageView preview)
 * - Tier 4 (T4_CAMERA2_1_YUV): Direct Camera2 single ImageReader(YUV_420_888) + ImageView preview
 *
 * Marks ready ONLY when actual live frames arrive and are analyzed.
 * Tags all observers & callbacks with bindGeneration so stale errors never fail a newer tier.
 */
class CoBuddyLivenessCameraView(
  private val themedContext: ThemedReactContext,
) : FrameLayout(themedContext), LifecycleEventListener {

  private enum class StreamTier(val code: String) {
    T1_CAMX_3("T1_CAMX_3"),
    T2_CAMX_2("T2_CAMX_2"),
    T3_CAMX_1_YUV("T3_CAMX_1_YUV"),
    T4_CAMERA2_1_YUV("T4_CAMERA2_1_YUV"),
  }

  private data class FrontCameraCaps(
    val cameraId: String,
    val hardwareLevel: String,
    val sensorOrientation: Int,
    val bestPreviewSize: Size,
    val bestYuvSize: Size,
    val bestJpegSize: Size,
    val yuvSizesCount: Int,
  )

  private val previewView = PreviewView(themedContext).apply {
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FILL_CENTER
    setBackgroundColor(Color.BLACK)
  }

  private val fallbackPreviewView = ImageView(themedContext).apply {
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    scaleType = ImageView.ScaleType.CENTER_CROP
    setBackgroundColor(Color.BLACK)
    visibility = View.GONE
  }

  private val overlayView = FaceOvalOverlayView(themedContext).apply {
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val bindGeneration = AtomicInteger(0)
  private val isStarting = AtomicBoolean(false)
  private val isAnalyzing = AtomicBoolean(false)
  private val isReleased = AtomicBoolean(false)
  private val consecutiveMlFailures = AtomicInteger(0)
  private val emittedFrames = AtomicInteger(0)

  private var cameraProvider: ProcessCameraProvider? = null
  private var activeCamera: Camera? = null
  private var imageCapture: ImageCapture? = null
  private var imageAnalysis: ImageAnalysis? = null
  private var analysisExecutor: ExecutorService? = null
  private var faceDetector: FaceDetector? = null
  private var cameraStateObserver: Observer<CameraState>? = null
  private var currentCaps: FrontCameraCaps? = null
  private var currentTier: StreamTier = StreamTier.T1_CAMX_3
  private var watchdogRunnable: Runnable? = null

  // Direct Camera2 Tier 4 resources
  private var camera2Thread: HandlerThread? = null
  private var camera2Handler: Handler? = null
  private var camera2Device: CameraDevice? = null
  private var camera2Session: CameraCaptureSession? = null
  private var camera2Reader: ImageReader? = null

  private var isBound = false
  private var isActive = true
  private var readyEmitted = false
  private var lastAnalysisMs = 0L
  private var lastPreviewMs = 0L
  private var useYuvCapture = false
  private var useSoftwarePreview = false
  private val pendingYuvCapturePromise = AtomicReference<Promise?>(null)
  private var captureTimeoutRunnable: Runnable? = null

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
    addView(fallbackPreviewView)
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
    fallbackPreviewView.measure(wSpec, hSpec)
    fallbackPreviewView.layout(0, 0, width, height)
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

  fun setActiveChallenge(challenge: String?) { overlayView.setActiveChallenge(challenge) }
  fun setProgress(progress: Float) { overlayView.setProgress(progress) }
  fun setRingColor(hex: String?) { overlayView.setRingColor(hex) }
  fun setScrimColor(hex: String?) { overlayView.setScrimColor(hex) }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    CoBuddyLivenessCameraModule.registerActiveView(this)
    if (isActive) {
      removeCallbacks(startRunnable)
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

  private fun ensureCamera2Handler(): Handler {
    camera2Handler?.let { return it }
    val thread = HandlerThread("CoBuddyFrontCam2").apply { start() }
    camera2Thread = thread
    return Handler(thread.looper).also { camera2Handler = it }
  }

  private fun pickBestSize(sizes: Array<Size>?, preferExact: Size? = null, maxArea: Int = 1280 * 960): Size {
    if (sizes.isNullOrEmpty()) return Size(640, 480)
    if (preferExact != null && sizes.any { it.width == preferExact.width && it.height == preferExact.height }) {
      return preferExact
    }
    val exact640 = sizes.firstOrNull { it.width == 640 && it.height == 480 }
    if (preferExact == null && exact640 != null) return exact640
    val targetArea = (preferExact?.let { it.width * it.height } ?: (640 * 480)).toDouble()
    val withinMax = sizes.filter { it.width * it.height in (240 * 180)..maxArea }
    val pool = if (withinMax.isNotEmpty()) withinMax else sizes.toList()
    return pool.minByOrNull { abs((it.width * it.height).toDouble() - targetArea) } ?: sizes[0]
  }

  private fun queryFrontCameraCaps(): FrontCameraCaps? {
    val mgr = themedContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: return null
    val frontId = mgr.cameraIdList.firstOrNull { id ->
      try {
        mgr.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING) ==
          CameraCharacteristics.LENS_FACING_FRONT
      } catch (_: Throwable) {
        false
      }
    } ?: return null

    val chars = mgr.getCameraCharacteristics(frontId)
    val hwInt = chars.get(CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL) ?: -1
    val hwName = when (hwInt) {
      CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LEGACY -> "LEGACY"
      CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_LIMITED -> "LIMITED"
      CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_FULL -> "FULL"
      CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL_3 -> "LEVEL3"
      else -> "L$hwInt"
    }
    val sensorOrientation = chars.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 270
    val map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
    val yuvSizes = map?.getOutputSizes(ImageFormat.YUV_420_888)
    val previewSizes = map?.getOutputSizes(SurfaceTexture::class.java)
    val jpegSizes = map?.getOutputSizes(ImageFormat.JPEG)

    val bestYuv = pickBestSize(yuvSizes)
    // Prefer exact matching resolution between Preview and YUV (critical on MediaTek/Vivo HALs)
    val bestPreview = pickBestSize(previewSizes, preferExact = bestYuv)
    val bestJpeg = pickBestSize(jpegSizes, preferExact = Size(1280, 960), maxArea = 1920 * 1440)
    return FrontCameraCaps(
      cameraId = frontId,
      hardwareLevel = hwName,
      sensorOrientation = sensorOrientation,
      bestPreviewSize = bestPreview,
      bestYuvSize = bestYuv,
      bestJpegSize = bestJpeg,
      yuvSizesCount = yuvSizes?.size ?: 0,
    )
  }

  private fun computeFrontRotationDegrees(sensorOrientation: Int): Int {
    @Suppress("DEPRECATION")
    val wm = themedContext.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    @Suppress("DEPRECATION")
    val displayRot = when (wm?.defaultDisplay?.rotation) {
      Surface.ROTATION_90 -> 90
      Surface.ROTATION_180 -> 180
      Surface.ROTATION_270 -> 270
      else -> 0
    }
    return (sensorOrientation + displayRot) % 360
  }

  private fun cancelWatchdog() {
    watchdogRunnable?.let { mainHandler.removeCallbacks(it) }
    watchdogRunnable = null
  }

  private fun scheduleWatchdog(gen: Int, nextTier: StreamTier?) {
    cancelWatchdog()
    val r = Runnable {
      if (gen != bindGeneration.get() || isReleased.get() || !isActive) return@Runnable
      if (emittedFrames.get() == 0) {
        if (nextTier != null) {
          cascadeToTier(nextTier, "NO_FRAMES_3.5S")
        } else {
          val caps = currentCaps
          val diag = if (caps != null) {
            "[FRONT ${caps.hardwareLevel} ${currentTier.code} ${caps.bestYuvSize.width}x${caps.bestYuvSize.height}]"
          } else {
            "[FRONT ${currentTier.code}]"
          }
          emitError(
            "CAMERA2_NO_FRAMES",
            "Front camera opened but delivered no frames. Close other camera apps and tap Retry. $diag",
          )
        }
      }
    }
    watchdogRunnable = r
    mainHandler.postDelayed(r, if (nextTier != null) 3500L else 4000L)
  }

  private fun clearCameraXObservers() {
    cameraStateObserver?.let { obs ->
      try { activeCamera?.cameraInfo?.cameraState?.removeObserver(obs) } catch (_: Throwable) {}
    }
    cameraStateObserver = null
    activeCamera = null
  }

  private fun closeCamera2Resources() {
    try { camera2Session?.close() } catch (_: Throwable) {}
    camera2Session = null
    try { camera2Device?.close() } catch (_: Throwable) {}
    camera2Device = null
    try { camera2Reader?.close() } catch (_: Throwable) {}
    camera2Reader = null
  }

  private fun releaseCurrentStreamsOnly() {
    cancelWatchdog()
    isBound = false
    clearCameraXObservers()
    try { imageAnalysis?.clearAnalyzer() } catch (_: Throwable) {}
    imageAnalysis = null
    imageCapture = null
    try { cameraProvider?.unbindAll() } catch (_: Throwable) {}
    closeCamera2Resources()
  }

  private fun togglePreviewSurface(softwareMode: Boolean) {
    useSoftwarePreview = softwareMode
    mainHandler.post {
      previewView.visibility = if (softwareMode) View.GONE else View.VISIBLE
      fallbackPreviewView.visibility = if (softwareMode) View.VISIBLE else View.GONE
    }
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

    val caps = queryFrontCameraCaps()
    if (caps == null) {
      isStarting.set(false)
      emitError(
        "FRONT_CAMERA_UNAVAILABLE",
        "Front-facing camera is unavailable on this device. Rear camera fallback is disabled for selfie verification.",
      )
      return
    }
    currentCaps = caps
    readyEmitted = false
    consecutiveMlFailures.set(0)
    emittedFrames.set(0)
    manuallyLayoutChildren()

    val startTier = if (caps.hardwareLevel == "LEGACY") StreamTier.T3_CAMX_1_YUV else StreamTier.T1_CAMX_3
    val future = ProcessCameraProvider.getInstance(themedContext)
    future.addListener({
      if (isReleased.get() || !isActive || !isAttachedToWindow) {
        isStarting.set(false)
        return@addListener
      }
      try {
        cameraProvider = future.get()
        isStarting.set(false)
        bindTier(startTier, lifecycleOwner, caps)
      } catch (_: Throwable) {
        isStarting.set(false)
        startCamera2SingleStream(bindGeneration.incrementAndGet(), caps)
      }
    }, ContextCompat.getMainExecutor(themedContext))
  }

  private fun nextTierAfter(tier: StreamTier): StreamTier? = when (tier) {
    StreamTier.T1_CAMX_3 -> StreamTier.T2_CAMX_2
    StreamTier.T2_CAMX_2 -> StreamTier.T3_CAMX_1_YUV
    StreamTier.T3_CAMX_1_YUV -> StreamTier.T4_CAMERA2_1_YUV
    StreamTier.T4_CAMERA2_1_YUV -> null
  }

  private fun cascadeToTier(target: StreamTier, @Suppress("UNUSED_PARAMETER") reason: String) {
    if (isReleased.get() || !isActive) return
    val caps = currentCaps ?: return
    val owner = themedContext.currentActivity as? LifecycleOwner
    releaseCurrentStreamsOnly()
    if (target == StreamTier.T4_CAMERA2_1_YUV || owner == null) {
      startCamera2SingleStream(bindGeneration.incrementAndGet(), caps)
    } else {
      bindTier(target, owner, caps)
    }
  }

  private fun bindTier(tier: StreamTier, lifecycleOwner: LifecycleOwner, caps: FrontCameraCaps) {
    val gen = bindGeneration.incrementAndGet()
    currentTier = tier
    releaseCurrentStreamsOnly()

    val provider = cameraProvider ?: run {
      startCamera2SingleStream(gen, caps)
      return
    }

    try {
      val hasFront = try {
        provider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)
      } catch (_: Throwable) {
        false
      }
      if (!hasFront) {
        emitError(
          "FRONT_CAMERA_UNAVAILABLE",
          "Front-facing camera is unavailable. Rear camera fallback is disabled.",
        )
        return
      }

      val isSingleYuv = tier == StreamTier.T3_CAMX_1_YUV
      val includeCapture = tier == StreamTier.T1_CAMX_3
      useYuvCapture = !includeCapture
      togglePreviewSurface(softwareMode = isSingleYuv)

      val analysisSelector = ResolutionSelector.Builder()
        .setResolutionStrategy(
          ResolutionStrategy(
            caps.bestYuvSize,
            ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
          ),
        )
        .build()

      val analysis = ImageAnalysis.Builder()
        .setResolutionSelector(analysisSelector)
        .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .build()
      imageAnalysis = analysis

      val exec = ensureExecutor()
      val detector = ensureDetector()
      analysis.setAnalyzer(exec) { proxy ->
        processCameraXFrame(gen, proxy, detector, renderSoftwarePreview = isSingleYuv)
      }

      val camera = when (tier) {
        StreamTier.T1_CAMX_3 -> {
          val previewSelector = ResolutionSelector.Builder()
            .setResolutionStrategy(
              ResolutionStrategy(
                caps.bestPreviewSize,
                ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
              ),
            )
            .build()
          val preview = Preview.Builder().setResolutionSelector(previewSelector).build().also {
            it.surfaceProvider = previewView.surfaceProvider
          }
          val captureSelector = ResolutionSelector.Builder()
            .setResolutionStrategy(
              ResolutionStrategy(
                caps.bestJpegSize,
                ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
              ),
            )
            .build()
          val capture = ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
            .setResolutionSelector(captureSelector)
            .build()
          imageCapture = capture
          provider.bindToLifecycle(
            lifecycleOwner,
            CameraSelector.DEFAULT_FRONT_CAMERA,
            preview,
            capture,
            analysis,
          )
        }
        StreamTier.T2_CAMX_2 -> {
          val previewSelector = ResolutionSelector.Builder()
            .setResolutionStrategy(
              ResolutionStrategy(
                caps.bestPreviewSize,
                ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
              ),
            )
            .build()
          val preview = Preview.Builder().setResolutionSelector(previewSelector).build().also {
            it.surfaceProvider = previewView.surfaceProvider
          }
          provider.bindToLifecycle(
            lifecycleOwner,
            CameraSelector.DEFAULT_FRONT_CAMERA,
            preview,
            analysis,
          )
        }
        StreamTier.T3_CAMX_1_YUV -> {
          provider.bindToLifecycle(
            lifecycleOwner,
            CameraSelector.DEFAULT_FRONT_CAMERA,
            analysis,
          )
        }
        StreamTier.T4_CAMERA2_1_YUV -> {
          startCamera2SingleStream(gen, caps)
          return
        }
      }

      activeCamera = camera
      isBound = true
      scheduleWatchdog(gen, nextTierAfter(tier))

      val cObs = Observer<CameraState> { state ->
        if (gen != bindGeneration.get() || isReleased.get()) return@Observer
        val err = state.error ?: return@Observer
        val next = nextTierAfter(tier)
        if ((err.code == CameraState.ERROR_STREAM_CONFIG || err.code == CameraState.ERROR_OTHER_RECOVERABLE_ERROR) && next != null) {
          mainHandler.post {
            if (gen == bindGeneration.get() && !isReleased.get() && isActive) {
              cascadeToTier(next, "CAMX_ERR_${err.code}")
            }
          }
          return@Observer
        }
        if (next != null && emittedFrames.get() == 0) {
          mainHandler.post {
            if (gen == bindGeneration.get() && !isReleased.get() && isActive) {
              cascadeToTier(next, "CAMX_ERR_${err.code}")
            }
          }
          return@Observer
        }
        val diag = "[FRONT ${caps.hardwareLevel} ${tier.code} code=${err.code} yuv=${caps.bestYuvSize.width}x${caps.bestYuvSize.height}]"
        val msg = when (err.code) {
          CameraState.ERROR_CAMERA_IN_USE -> "Camera is in use by another app. Close it and tap Retry. $diag"
          CameraState.ERROR_MAX_CAMERAS_IN_USE -> "Too many camera sessions open. Close other apps and tap Retry. $diag"
          CameraState.ERROR_CAMERA_DISABLED -> "Camera is disabled by device policy. $diag"
          CameraState.ERROR_DO_NOT_DISTURB_MODE_ENABLED -> "Disable Do Not Disturb mode to open the camera. $diag"
          else -> "Front camera stream could not initialize on this device. Tap Retry. $diag"
        }
        emitError("CAMERA_STATE_${err.code}", msg)
      }
      cameraStateObserver = cObs
      camera.cameraInfo.cameraState.observe(lifecycleOwner, cObs)
    } catch (_: Throwable) {
      val next = nextTierAfter(tier)
      if (next != null && !isReleased.get() && isActive) {
        cascadeToTier(next, "BIND_EXCEPTION")
      } else {
        emitError(
          "CAMERA_INIT_FAILED",
          "Could not start front camera [FRONT ${caps.hardwareLevel} ${tier.code}]. Tap Retry.",
        )
      }
    }
  }

  /**
   * Tier 4: Direct Camera2 single ImageReader(YUV_420_888) stream.
   * Uses strictly one output surface from the front camera's advertised YUV output table.
   */
  @SuppressLint("MissingPermission")
  @Suppress("DEPRECATION")
  private fun startCamera2SingleStream(gen: Int, caps: FrontCameraCaps) {
    if (gen != bindGeneration.get() || isReleased.get() || !isActive) return
    currentTier = StreamTier.T4_CAMERA2_1_YUV
    useYuvCapture = true
    togglePreviewSurface(softwareMode = true)

    val mgr = themedContext.getSystemService(Context.CAMERA_SERVICE) as? CameraManager ?: run {
      emitError("CAMERA_INIT_FAILED", "CameraManager unavailable on this device.")
      return
    }
    val handler = ensureCamera2Handler()
    val size = caps.bestYuvSize
    val availableAfModes = try {
      val mgrChars = mgr.getCameraCharacteristics(caps.cameraId)
      mgrChars.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES) ?: IntArray(0)
    } catch (_: Throwable) {
      IntArray(0)
    }
    val preferredAfMode = when {
      availableAfModes.contains(CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE) ->
        CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE
      availableAfModes.contains(CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO) ->
        CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO
      availableAfModes.contains(CaptureRequest.CONTROL_AF_MODE_AUTO) ->
        CaptureRequest.CONTROL_AF_MODE_AUTO
      availableAfModes.contains(CaptureRequest.CONTROL_AF_MODE_OFF) ->
        CaptureRequest.CONTROL_AF_MODE_OFF
      else -> null
    }
    val reader = ImageReader.newInstance(size.width, size.height, ImageFormat.YUV_420_888, 2)
    camera2Reader = reader

    reader.setOnImageAvailableListener({ r ->
      val img = try { r.acquireLatestImage() } catch (_: Throwable) { null } ?: return@setOnImageAvailableListener
      if (gen != bindGeneration.get() || isReleased.get()) {
        try { img.close() } catch (_: Throwable) {}
        return@setOnImageAvailableListener
      }
      try {
        val rot = computeFrontRotationDegrees(caps.sensorOrientation)
        val nv21 = imageToNv21(img)
        val w = img.width
        val h = img.height
        val yBuf = img.planes[0].buffer
        val (brightness, sharpness) = computeYPlaneMetrics(yBuf, w, h, img.planes[0].rowStride, img.planes[0].pixelStride)
        img.close()

        handleNv21Frame(gen, nv21, w, h, rot, brightness, sharpness, renderSoftwarePreview = true)
      } catch (_: Throwable) {
        try { img.close() } catch (_: Throwable) {}
      }
    }, handler)

    try {
      mgr.openCamera(
        caps.cameraId,
        object : CameraDevice.StateCallback() {
          override fun onOpened(device: CameraDevice) {
            if (gen != bindGeneration.get() || isReleased.get() || !isActive) {
              try { device.close() } catch (_: Throwable) {}
              return
            }
            camera2Device = device
            try {
              val surface = reader.surface
              val reqBuilder = device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                addTarget(surface)
                set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO)
                if (preferredAfMode != null) {
                  set(CaptureRequest.CONTROL_AF_MODE, preferredAfMode)
                }
                set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON)
              }
              device.createCaptureSession(
                listOf(surface),
                object : CameraCaptureSession.StateCallback() {
                  override fun onConfigured(session: CameraCaptureSession) {
                    if (gen != bindGeneration.get() || isReleased.get() || !isActive) {
                      try { session.close() } catch (_: Throwable) {}
                      return
                    }
                    camera2Session = session
                    isBound = true
                    scheduleWatchdog(gen, null)
                    try {
                      session.setRepeatingRequest(reqBuilder.build(), null, handler)
                    } catch (e: Throwable) {
                      emitError(
                        "CAMERA2_REPEAT_FAILED",
                        "Front camera stream failed [FRONT ${caps.hardwareLevel} T4 ${size.width}x${size.height}]. Tap Retry.",
                      )
                    }
                  }

                  override fun onConfigureFailed(session: CameraCaptureSession) {
                    if (gen != bindGeneration.get() || isReleased.get()) return
                    emitError(
                      "CAMERA2_CONFIG_FAILED",
                      "Front camera stream unsupported [FRONT ${caps.hardwareLevel} T4 ${size.width}x${size.height} count=${caps.yuvSizesCount}]. Tap Retry.",
                    )
                  }
                },
                handler,
              )
            } catch (_: Throwable) {
              if (gen == bindGeneration.get()) {
                emitError(
                  "CAMERA2_SESSION_FAILED",
                  "Could not open front camera capture session [FRONT ${caps.hardwareLevel} T4]. Tap Retry.",
                )
              }
            }
          }

          override fun onDisconnected(device: CameraDevice) {
            try { device.close() } catch (_: Throwable) {}
            if (gen == bindGeneration.get() && !isReleased.get()) {
              emitError("CAMERA2_DISCONNECTED", "Front camera disconnected. Please tap Retry.")
            }
          }

          override fun onError(device: CameraDevice, error: Int) {
            try { device.close() } catch (_: Throwable) {}
            if (gen == bindGeneration.get() && !isReleased.get()) {
              emitError(
                "CAMERA2_ERR_$error",
                "Front camera error $error [FRONT ${caps.hardwareLevel} T4 ${size.width}x${size.height}]. Close other camera apps and tap Retry.",
              )
            }
          }
        },
        handler,
      )
    } catch (_: Throwable) {
      if (gen == bindGeneration.get()) {
        emitError(
          "CAMERA2_OPEN_FAILED",
          "Could not open front camera [FRONT ${caps.hardwareLevel} T4]. Tap Retry.",
        )
      }
    }
  }

  private fun processCameraXFrame(
    gen: Int,
    imageProxy: ImageProxy,
    @Suppress("UNUSED_PARAMETER") detector: FaceDetector,
    renderSoftwarePreview: Boolean,
  ) {
    if (gen != bindGeneration.get() || isReleased.get()) {
      imageProxy.close()
      return
    }
    try {
      val w = imageProxy.width
      val h = imageProxy.height
      val rot = imageProxy.imageInfo.rotationDegrees
      val yPlane = imageProxy.planes[0]
      val (brightness, sharpness) = computeYPlaneMetrics(yPlane.buffer, w, h, yPlane.rowStride, yPlane.pixelStride)
      val nv21 = imageProxyToNv21(imageProxy)
      imageProxy.close()
      handleNv21Frame(gen, nv21, w, h, rot, brightness, sharpness, renderSoftwarePreview)
    } catch (_: Throwable) {
      try { imageProxy.close() } catch (_: Throwable) {}
    }
  }

  private fun handleNv21Frame(
    gen: Int,
    nv21: ByteArray,
    width: Int,
    height: Int,
    rotationDegrees: Int,
    brightness: Float,
    sharpness: Float,
    renderSoftwarePreview: Boolean,
  ) {
    if (gen != bindGeneration.get() || isReleased.get()) return

    val pendingPromise = pendingYuvCapturePromise.getAndSet(null)
    if (pendingPromise != null) {
      cancelCaptureTimeout()
      saveNv21AsJpeg(gen, nv21, width, height, rotationDegrees, pendingPromise)
    }

    val now = System.currentTimeMillis()

    // Render upright mirrored selfie preview in Tiers 3 & 4
    if (renderSoftwarePreview && now - lastPreviewMs >= 55L) {
      lastPreviewMs = now
      val bmp = nv21ToMirroredBitmap(nv21, width, height, rotationDegrees)
      if (bmp != null) {
        mainHandler.post {
          if (gen == bindGeneration.get() && !isReleased.get()) {
            fallbackPreviewView.setImageBitmap(bmp)
          }
        }
      }
    }

    if (now - lastAnalysisMs < 110L || !isAnalyzing.compareAndSet(false, true)) return
    lastAnalysisMs = now

    val detector = ensureDetector()
    val uprightW = if (rotationDegrees == 90 || rotationDegrees == 270) height else width
    val uprightH = if (rotationDegrees == 90 || rotationDegrees == 270) width else height
    val input = InputImage.fromByteArray(nv21, width, height, rotationDegrees, InputImage.IMAGE_FORMAT_NV21)

    detector.process(input)
      .addOnSuccessListener { faces ->
        if (gen != bindGeneration.get() || isReleased.get()) return@addOnSuccessListener
        consecutiveMlFailures.set(0)
        val frameNum = emittedFrames.incrementAndGet()
        if (!readyEmitted) {
          readyEmitted = true
          cancelWatchdog()
          emitReady(currentTier.code)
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
          putString("streamTier", currentTier.code)

          if (faces.size == 1) {
            val f = faces[0]
            val box = f.boundingBox
            val faceRatio = box.height().toFloat() / uprightH.coerceAtLeast(1).toFloat()
            val rawCenterX = box.centerX().toFloat() / uprightW.coerceAtLeast(1).toFloat()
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
        if (gen != bindGeneration.get() || isReleased.get()) return@addOnFailureListener
        if (consecutiveMlFailures.incrementAndGet() == 5) {
          emitError(
            "MLKIT_ANALYSIS_FAILED",
            "Face detection failed on camera frames. Please retry with good lighting.",
          )
        }
      }
      .addOnCompleteListener {
        isAnalyzing.set(false)
      }
  }

  private fun nv21ToMirroredBitmap(nv21: ByteArray, width: Int, height: Int, rotationDegrees: Int): Bitmap? {
    return try {
      val yuv = YuvImage(nv21, ImageFormat.NV21, width, height, null)
      val baos = ByteArrayOutputStream()
      yuv.compressToJpeg(Rect(0, 0, width, height), 72, baos)
      val bytes = baos.toByteArray()
      val opts = BitmapFactory.Options().apply {
        inSampleSize = if (max(width, height) > 720) 2 else 1
      }
      val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts) ?: return null
      val m = Matrix().apply {
        if (rotationDegrees != 0) postRotate(rotationDegrees.toFloat())
        postScale(-1f, 1f)
      }
      Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true).also {
        if (it !== decoded) decoded.recycle()
      }
    } catch (_: Throwable) {
      null
    }
  }

  private fun cancelCaptureTimeout() {
    captureTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
    captureTimeoutRunnable = null
  }

  private fun enqueueYuvCapturePromise(promise: Promise) {
    val previous = pendingYuvCapturePromise.getAndSet(promise)
    if (previous != null) {
      try { previous.reject("CAPTURE_SUPERSEDED", "Replaced by a newer selfie capture request.") } catch (_: Throwable) {}
    }
    cancelCaptureTimeout()
    val timeoutTask = Runnable {
      val expired = pendingYuvCapturePromise.getAndSet(null)
      if (expired === promise) {
        try {
          expired.reject("CAPTURE_TIMEOUT", "Timed out waiting for a live front-camera frame. Please retry.")
        } catch (_: Throwable) {}
      } else if (expired != null) {
        pendingYuvCapturePromise.compareAndSet(null, expired)
      }
    }
    captureTimeoutRunnable = timeoutTask
    mainHandler.postDelayed(timeoutTask, 4000L)
  }

  private fun saveNv21AsJpeg(
    gen: Int,
    nv21: ByteArray,
    width: Int,
    height: Int,
    rotationDegrees: Int,
    promise: Promise,
  ) {
    if (gen != bindGeneration.get() || isReleased.get()) {
      try { promise.reject("CAMERA_STOPPED", "Camera session changed before capture completed.") } catch (_: Throwable) {}
      return
    }
    try {
      val yuv = YuvImage(nv21, ImageFormat.NV21, width, height, null)
      val baos = ByteArrayOutputStream()
      yuv.compressToJpeg(Rect(0, 0, width, height), 92, baos)
      val bytes = baos.toByteArray()
      val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        ?: throw IllegalStateException("Failed to decode front-camera frame.")
      val rotated = if (rotationDegrees != 0) {
        val m = Matrix().apply { postRotate(rotationDegrees.toFloat()) }
        Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true).also {
          if (it !== decoded) decoded.recycle()
        }
      } else {
        decoded
      }
      val outFile = File(themedContext.cacheDir, "cobuddy_selfie_${UUID.randomUUID()}.jpg")
      FileOutputStream(outFile).use { fos -> rotated.compress(Bitmap.CompressFormat.JPEG, 92, fos) }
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
        putString("streamTier", currentTier.code)
      }
      promise.resolve(map)
    } catch (e: Throwable) {
      promise.reject("CAPTURE_FAILED", e.message ?: "Failed to save front-camera frame.")
    }
  }

  private fun planesToNv21(
    width: Int,
    height: Int,
    yBufRaw: ByteBuffer, yRowStride: Int, yPixelStride: Int,
    uBufRaw: ByteBuffer, uRowStride: Int, uPixelStride: Int,
    vBufRaw: ByteBuffer, vRowStride: Int, vPixelStride: Int,
  ): ByteArray {
    val yBuf = yBufRaw.duplicate()
    val uBuf = uBufRaw.duplicate()
    val vBuf = vBufRaw.duplicate()
    val yLimit = yBuf.limit()
    val uLimit = uBuf.limit()
    val vLimit = vBuf.limit()
    val nv21 = ByteArray(width * height + (width * height) / 2)
    val nvLen = nv21.size

    var pos = 0
    for (row in 0 until height) {
      val rowStart = row * yRowStride
      if (yPixelStride == 1 && rowStart >= 0 && rowStart + width <= yLimit && pos + width <= nvLen) {
        yBuf.position(rowStart)
        yBuf.get(nv21, pos, width)
        pos += width
      } else {
        for (col in 0 until width) {
          val idx = rowStart + col * yPixelStride
          if (pos < nvLen) {
            nv21[pos++] = if (idx in 0 until yLimit) yBuf.get(idx) else 0
          }
        }
      }
    }

    val chromaH = height / 2
    val chromaW = width / 2
    for (row in 0 until chromaH) {
      val uRow = row * uRowStride
      val vRow = row * vRowStride
      for (col in 0 until chromaW) {
        val vIdx = vRow + col * vPixelStride
        val uIdx = uRow + col * uPixelStride
        if (pos < nvLen) nv21[pos++] = if (vIdx in 0 until vLimit) vBuf.get(vIdx) else 128.toByte()
        if (pos < nvLen) nv21[pos++] = if (uIdx in 0 until uLimit) uBuf.get(uIdx) else 128.toByte()
      }
    }
    return nv21
  }

  private fun imageProxyToNv21(image: ImageProxy): ByteArray {
    val y = image.planes[0]
    val u = image.planes[1]
    val v = image.planes[2]
    return planesToNv21(
      image.width, image.height,
      y.buffer, y.rowStride, y.pixelStride,
      u.buffer, u.rowStride, u.pixelStride,
      v.buffer, v.rowStride, v.pixelStride,
    )
  }

  private fun imageToNv21(image: Image): ByteArray {
    val y = image.planes[0]
    val u = image.planes[1]
    val v = image.planes[2]
    return planesToNv21(
      image.width, image.height,
      y.buffer, y.rowStride, y.pixelStride,
      u.buffer, u.rowStride, u.pixelStride,
      v.buffer, v.rowStride, v.pixelStride,
    )
  }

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
        if (idx in 0 until limit) {
          val p = dup.get(idx).toInt() and 0xFF
          sumLuma += p
          count++
          if (idxRight in 0 until limit && idxDown in 0 until limit) {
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

  fun captureStill(promise: Promise) {
    if (!isBound || isReleased.get()) {
      promise.reject("CAMERA_NOT_READY", "Front camera is not ready for capture.")
      return
    }
    val captureGen = bindGeneration.get()
    val capture = imageCapture
    if (useYuvCapture || capture == null) {
      enqueueYuvCapturePromise(promise)
      return
    }
    val exec = ensureExecutor()
    capture.takePicture(
      exec,
      object : ImageCapture.OnImageCapturedCallback() {
        override fun onCaptureSuccess(image: ImageProxy) {
          if (captureGen != bindGeneration.get() || isReleased.get()) {
            try { image.close() } catch (_: Throwable) {}
            try { promise.reject("CAMERA_STOPPED", "Camera session changed before capture completed.") } catch (_: Throwable) {}
            return
          }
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
            val curMax = max(rotated.width, rotated.height)
            val finalBmp = if (curMax > 1280) {
              val scale = 1280f / curMax.toFloat()
              Bitmap.createScaledBitmap(rotated, max(1, (rotated.width * scale).toInt()), max(1, (rotated.height * scale).toInt()), true).also {
                if (it !== rotated) rotated.recycle()
              }
            } else {
              rotated
            }
            val outFile = File(themedContext.cacheDir, "cobuddy_selfie_${UUID.randomUUID()}.jpg")
            FileOutputStream(outFile).use { fos -> finalBmp.compress(Bitmap.CompressFormat.JPEG, 90, fos) }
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
              putString("streamTier", currentTier.code)
            }
            promise.resolve(map)
          } catch (e: Throwable) {
            try { image.close() } catch (_: Throwable) {}
            promise.reject("CAPTURE_FAILED", e.message ?: "Failed to process captured selfie.")
          }
        }

        override fun onError(exception: ImageCaptureException) {
          if (captureGen == bindGeneration.get() && !isReleased.get() && isBound) {
            enqueueYuvCapturePromise(promise)
            return
          }
          promise.reject("CAPTURE_FAILED", exception.message ?: "Failed to capture selfie image.")
        }
      },
    )
  }

  fun stopCamera() {
    removeCallbacks(startRunnable)
    cancelCaptureTimeout()
    bindGeneration.incrementAndGet()
    readyEmitted = false
    isStarting.set(false)
    pendingYuvCapturePromise.getAndSet(null)?.let {
      try { it.reject("CAMERA_STOPPED", "Camera stopped before capture completed.") } catch (_: Throwable) {}
    }
    releaseCurrentStreamsOnly()
    try { faceDetector?.close() } catch (_: Throwable) {}
    faceDetector = null
  }

  fun release() {
    if (!isReleased.compareAndSet(false, true)) return
    stopCamera()
    try { analysisExecutor?.shutdownNow() } catch (_: Throwable) {}
    analysisExecutor = null
    try { camera2Thread?.quitSafely() } catch (_: Throwable) {}
    camera2Thread = null
    camera2Handler = null
  }

  override fun onHostResume() {
    if (isActive && !isReleased.get() && isAttachedToWindow) {
      removeCallbacks(startRunnable)
      postDelayed(startRunnable, 150L)
    }
  }

  override fun onHostPause() { stopCamera() }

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
