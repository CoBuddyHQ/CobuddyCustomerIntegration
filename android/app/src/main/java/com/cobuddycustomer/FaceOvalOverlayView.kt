package com.cobuddycustomer

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RectF
import android.view.View
import android.view.animation.DecelerateInterpolator
import kotlin.math.min

/**
 * Full-screen banking-style face oval overlay rendered natively above CameraX PreviewView.
 * Uses hardware-safe EVEN_ODD path clipping + PathMeasure animated progress arc.
 */
class FaceOvalOverlayView(context: Context) : View(context) {

  private val density = context.resources.displayMetrics.density
  private val scrimPath = Path().apply { fillType = Path.FillType.EVEN_ODD }
  private val ovalPath = Path()
  private val progressPath = Path()
  private val arrowPath = Path()
  private val ovalRect = RectF()
  private var pathMeasure = PathMeasure()

  private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.FILL
    color = Color.parseColor("#CC07111F")
  }
  private val guidePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = 2.5f * density
    color = Color.argb(120, 255, 255, 255)
  }
  private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = 5f * density
    strokeCap = Paint.Cap.ROUND
    color = Color.parseColor("#D4AF37")
  }
  private val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = 10f * density
    color = Color.argb(55, 212, 175, 55)
  }
  private val arrowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeWidth = 4f * density
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
    color = Color.parseColor("#D4AF37")
  }

  private var targetProgress = 0f
  private var displayedProgress = 0f
  private var activeChallenge: String = "look_straight"
  private var progressAnimator: ValueAnimator? = null
  private var pulsePhase = 0f
  private var pulseAnimator: ValueAnimator? = null

  init {
    setWillNotDraw(false)
    startPulse()
  }

  private fun startPulse() {
    pulseAnimator?.cancel()
    pulseAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 1100L
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      addUpdateListener {
        pulsePhase = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  fun setRingColor(hex: String?) {
    if (hex.isNullOrBlank()) return
    try {
      val parsed = Color.parseColor(hex)
      ringPaint.color = parsed
      arrowPaint.color = parsed
      glowPaint.color = Color.argb(60, Color.red(parsed), Color.green(parsed), Color.blue(parsed))
      invalidate()
    } catch (_: Throwable) {}
  }

  fun setScrimColor(hex: String?) {
    if (hex.isNullOrBlank()) return
    try {
      scrimPaint.color = Color.parseColor(hex)
      invalidate()
    } catch (_: Throwable) {}
  }

  fun setActiveChallenge(challenge: String?) {
    activeChallenge = challenge?.trim().orEmpty().ifEmpty { "look_straight" }
    invalidate()
  }

  fun setProgress(progress: Float) {
    val clamped = progress.coerceIn(0f, 1f)
    if (clamped == targetProgress) return
    targetProgress = clamped
    progressAnimator?.cancel()
    progressAnimator = ValueAnimator.ofFloat(displayedProgress, clamped).apply {
      duration = 280L
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        displayedProgress = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w <= 0 || h <= 0) return

    // Portrait face-shaped oval positioned slightly above midline to leave room for guidance card
    val ovalWidth = min(w * 0.68f, h * 0.40f)
    val ovalHeight = ovalWidth * 1.28f
    val cx = w * 0.5f
    val cy = h * 0.42f
    ovalRect.set(
      cx - ovalWidth / 2f,
      cy - ovalHeight / 2f,
      cx + ovalWidth / 2f,
      cy + ovalHeight / 2f,
    )

    scrimPath.reset()
    scrimPath.addRect(0f, 0f, w.toFloat(), h.toFloat(), Path.Direction.CW)
    scrimPath.addOval(ovalRect, Path.Direction.CW)

    // Start path at 12 o'clock (-90°) so progress sweeps cleanly clockwise from the top
    ovalPath.reset()
    ovalPath.addArc(ovalRect, -90f, 360f)
    pathMeasure = PathMeasure(ovalPath, true)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (ovalRect.isEmpty) return

    // 1. Darkened backdrop outside the face oval
    canvas.drawPath(scrimPath, scrimPaint)

    // 2. Subtle pulsing outer halo + base guide stroke
    glowPaint.alpha = (32 + (pulsePhase * 42f)).toInt()
    canvas.drawOval(ovalRect, glowPaint)
    canvas.drawOval(ovalRect, guidePaint)

    // 3. Animated sweep progress arc around the oval perimeter
    if (displayedProgress > 0.005f && pathMeasure.length > 0f) {
      progressPath.reset()
      val stopD = (pathMeasure.length * displayedProgress).coerceAtMost(pathMeasure.length)
      pathMeasure.getSegment(0f, stopD, progressPath, true)
      canvas.drawPath(progressPath, ringPaint)
    }

    // 4. Directional cue chevron for turn_left / turn_right / look_up
    val offset = (12f + pulsePhase * 8f) * density
    val chev = 14f * density
    arrowPath.reset()
    when (activeChallenge) {
      "turn_left" -> {
        val ax = ovalRect.left - offset
        val ay = ovalRect.centerY()
        arrowPath.moveTo(ax + chev * 0.6f, ay - chev)
        arrowPath.lineTo(ax - chev * 0.4f, ay)
        arrowPath.lineTo(ax + chev * 0.6f, ay + chev)
        canvas.drawPath(arrowPath, arrowPaint)
      }
      "turn_right" -> {
        val ax = ovalRect.right + offset
        val ay = ovalRect.centerY()
        arrowPath.moveTo(ax - chev * 0.6f, ay - chev)
        arrowPath.lineTo(ax + chev * 0.4f, ay)
        arrowPath.lineTo(ax - chev * 0.6f, ay + chev)
        canvas.drawPath(arrowPath, arrowPaint)
      }
      "look_up" -> {
        val ax = ovalRect.centerX()
        val ay = ovalRect.top - offset
        arrowPath.moveTo(ax - chev, ay + chev * 0.6f)
        arrowPath.lineTo(ax, ay - chev * 0.4f)
        arrowPath.lineTo(ax + chev, ay + chev * 0.6f)
        canvas.drawPath(arrowPath, arrowPaint)
      }
    }
  }

  override fun onDetachedFromWindow() {
    progressAnimator?.cancel()
    pulseAnimator?.cancel()
    super.onDetachedFromWindow()
  }
}
