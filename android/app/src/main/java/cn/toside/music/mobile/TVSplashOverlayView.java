package cn.toside.music.mobile;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.LinearInterpolator;

/**
 * ZL-MusicOS TV 原生 60fps 矢量开机动画视图：《声波折叠 · 光影归位》（纯视觉静音版）。
 *
 * 时间轴（总长 2.8s / 核心定格点 2.2s，严格遵循大屏安全区与暗/亮双主题护眼对比度）：
 * - 0.0s - 0.6s：声波唤醒（中央极细光丝 + 多层柔和 Bloom 辉光自中心向两侧缓出延展）
 * - 0.6s - 1.5s：音符成型与折翼（光丝收束上拱成型，八分音符主体与立体折翼依次扣合 + 斜向高光扫掠）
 * - 1.5s - 2.2s：字标显现与定格（圆角微光背板亮起，zl-musicos 遮罩上移 + 字距由宽自然收紧至标准字距）
 * - 2.2s - 2.8s：呼吸过渡（渐变相位 ≤3% 轻度呼吸流动；若冷启动首页已就绪则微幅放大并平滑淡出融入首页）
 */
public class TVSplashOverlayView extends View {
  private static final long CORE_SETTLE_MS = 2200L;
  private static final long EXIT_DURATION_MS = 600L;
  private static final long MAX_COLD_HOLD_MS = 5800L;
  private static final String WORDMARK = "zl-musicos";

  private final boolean isLight;
  private final boolean isPreview;
  private final Runnable onFinished;

  private final Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint haloPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint waveGlowWidePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint waveGlowMidPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint waveCorePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint platePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint plateStrokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint shimmerPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);

  private final Path wavePath = new Path();
  private final Path bodyPath = new Path();
  private final Path outerWingPath = new Path();
  private final Path foldWingPath = new Path();
  private final RectF plateRect = new RectF();
  private final Paint.FontMetrics fontMetrics = new Paint.FontMetrics();
  private final float[] charWidths = new float[WORDMARK.length()];
  private float cachedWordFontSize = -1f;
  private float cachedWordGlyphSum = 0f;

  // 预分配静态渐变着色器 + 复用变换矩阵：onDraw() 全程零堆分配，不与冷启动 RN 首页争抢 UI 线程与 GC
  private final RadialGradient haloShader;
  private final LinearGradient waveShader;
  private final LinearGradient plateShader;
  private final LinearGradient noteBodyShader;
  private final LinearGradient underWingShader;
  private final LinearGradient outerWingShader;
  private final LinearGradient shimmerShader;
  private final Matrix shaderMatrix = new Matrix();
  private final Matrix noteBodyMatrix = new Matrix();
  private final Matrix iconMatrix = new Matrix();

  private ValueAnimator ticker;
  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private final Runnable failsafeFinish = this::finishAndDetach;
  private boolean animatorsDisabled;
  private long startUptimeMs;
  private long exitStartUptimeMs = -1L;
  private boolean homeReady;
  private boolean dismissed;

  public TVSplashOverlayView(Context context, boolean isLight, boolean isPreview, Runnable onFinished) {
    super(context);
    this.isLight = isLight;
    this.isPreview = isPreview;
    this.onFinished = onFinished;
    this.homeReady = isPreview;

    setClickable(true);
    setFocusable(false);
    // 直接走标准硬件加速 Canvas 显示列表，不再单独申请全屏 4K 离屏 GPU FBO（~33MB）与每帧纹理重光栅化

    haloShader = new RadialGradient(
      0f, 0f, 1f,
      isLight
        ? new int[] {argb(0.13f, 253, 83, 100), argb(0.075f, 189, 39, 240), Color.TRANSPARENT}
        : new int[] {argb(0.20f, 231, 45, 168), argb(0.10f, 189, 39, 240), Color.TRANSPARENT},
      new float[] {0f, 0.45f, 1f},
      Shader.TileMode.CLAMP
    );
    waveShader = new LinearGradient(
      -1f, 0f, 1f, 0f,
      new int[] {
        Color.TRANSPARENT,
        Color.rgb(253, 122, 80),
        Color.rgb(253, 64, 95),
        Color.rgb(189, 39, 240),
        Color.TRANSPARENT,
      },
      new float[] {0f, 0.22f, 0.50f, 0.78f, 1f},
      Shader.TileMode.CLAMP
    );
    plateShader = new LinearGradient(
      0f, 0f, 1f, 1f,
      isLight
        ? new int[] {argb(0.84f, 255, 255, 255), argb(0.58f, 241, 245, 252)}
        : new int[] {argb(0.068f, 255, 255, 255), argb(0.018f, 255, 255, 255)},
      null,
      Shader.TileMode.CLAMP
    );
    noteBodyShader = new LinearGradient(
      0.62f, 0.10f, 0.34f, 0.72f,
      new int[] {
        Color.rgb(253, 122, 80),
        Color.rgb(253, 64, 95),
        Color.rgb(231, 45, 168),
        Color.rgb(189, 39, 240),
      },
      new float[] {0f, 0.46f, 0.76f, 1f},
      Shader.TileMode.CLAMP
    );
    underWingShader = new LinearGradient(
      0.66f, 0.30f, 0.75f, 0.50f,
      new int[] {Color.rgb(110, 15, 120), Color.rgb(169, 25, 166), Color.rgb(217, 38, 162)},
      new float[] {0f, 0.48f, 1f},
      Shader.TileMode.CLAMP
    );
    outerWingShader = new LinearGradient(
      0.54f, 0.10f, 0.82f, 0.44f,
      new int[] {Color.rgb(253, 122, 80), Color.rgb(253, 62, 102), Color.rgb(246, 44, 143)},
      new float[] {0f, 0.55f, 1f},
      Shader.TileMode.CLAMP
    );
    shimmerShader = new LinearGradient(
      -0.12f, -0.12f, 0.12f, 0.12f,
      new int[] {Color.TRANSPARENT, argb(0.46f, 255, 255, 255), Color.TRANSPARENT},
      new float[] {0f, 0.5f, 1f},
      Shader.TileMode.CLAMP
    );

    haloPaint.setShader(haloShader);
    platePaint.setShader(plateShader);
    shimmerPaint.setShader(shimmerShader);

    waveGlowWidePaint.setStyle(Paint.Style.STROKE);
    waveGlowWidePaint.setStrokeCap(Paint.Cap.ROUND);
    waveGlowWidePaint.setShader(waveShader);
    waveGlowMidPaint.setStyle(Paint.Style.STROKE);
    waveGlowMidPaint.setStrokeCap(Paint.Cap.ROUND);
    waveGlowMidPaint.setShader(waveShader);
    waveCorePaint.setStyle(Paint.Style.STROKE);
    waveCorePaint.setStrokeCap(Paint.Cap.ROUND);
    waveCorePaint.setShader(waveShader);

    plateStrokePaint.setStyle(Paint.Style.STROKE);
    fillPaint.setStyle(Paint.Style.FILL);
    shimmerPaint.setStyle(Paint.Style.FILL);

    textPaint.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
    textPaint.setTextAlign(Paint.Align.LEFT);
  }

  private boolean checkAnimatorsDisabled() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      return !ValueAnimator.areAnimatorsEnabled();
    }
    try {
      return Settings.Global.getFloat(
        getContext().getContentResolver(),
        Settings.Global.ANIMATOR_DURATION_SCALE,
        1f
      ) == 0f;
    } catch (Throwable ignored) {
      return false;
    }
  }

  public void start() {
    if (dismissed) return;
    startUptimeMs = SystemClock.uptimeMillis();
    exitStartUptimeMs = -1L;
    animatorsDisabled = checkAnimatorsDisabled();
    stopTicker();
    if (animatorsDisabled) {
      // 系统关闭了动画缩放（animator_duration_scale=0）时 ValueAnimator 不会持续回调；
      // 首页就绪后直接退场，避免开屏层永久卡死并吞掉所有遥控按键。
      if (isPreview) {
        invalidate();
        mainHandler.postDelayed(failsafeFinish, 1200L);
      } else if (homeReady) {
        mainHandler.post(failsafeFinish);
      } else {
        mainHandler.postDelayed(failsafeFinish, MAX_COLD_HOLD_MS);
      }
      return;
    }
    mainHandler.postDelayed(failsafeFinish, MAX_COLD_HOLD_MS + EXIT_DURATION_MS + 400L);
    ticker = ValueAnimator.ofFloat(0f, 1f);
    ticker.setDuration(1000L);
    ticker.setRepeatCount(ValueAnimator.INFINITE);
    ticker.setInterpolator(new LinearInterpolator());
    ticker.addUpdateListener(anim -> {
      if (dismissed) return;
      long now = SystemClock.uptimeMillis();
      long elapsed = now - startUptimeMs;
      if (exitStartUptimeMs < 0L) {
        boolean readyToExit = (homeReady && elapsed >= CORE_SETTLE_MS) || elapsed >= MAX_COLD_HOLD_MS;
        if (readyToExit) {
          exitStartUptimeMs = now;
        }
      } else if (now - exitStartUptimeMs >= EXIT_DURATION_MS) {
        finishAndDetach();
        return;
      }
      invalidate();
    });
    ticker.start();
  }

  public void markHomeReady() {
    homeReady = true;
    if (animatorsDisabled && !isPreview && !dismissed) {
      mainHandler.post(failsafeFinish);
    }
  }

  public void dismissImmediately() {
    if (dismissed) return;
    if (animatorsDisabled) {
      finishAndDetach();
      return;
    }
    long now = SystemClock.uptimeMillis();
    if (exitStartUptimeMs < 0L) {
      exitStartUptimeMs = now;
    }
  }

  public boolean isPreviewMode() {
    return isPreview;
  }

  public boolean canDismissPreviewNow() {
    return isPreview && (SystemClock.uptimeMillis() - startUptimeMs) >= 450L;
  }

  private void stopTicker() {
    mainHandler.removeCallbacks(failsafeFinish);
    if (ticker != null) {
      ticker.cancel();
      ticker = null;
    }
  }

  private void finishAndDetach() {
    if (dismissed) return;
    dismissed = true;
    stopTicker();
    ViewGroup parent = (ViewGroup) getParent();
    if (parent != null) {
      parent.removeView(this);
    }
    if (onFinished != null) {
      onFinished.run();
    }
  }

  @Override
  protected void onDetachedFromWindow() {
    super.onDetachedFromWindow();
    stopTicker();
  }

  @Override
  protected void onDraw(Canvas canvas) {
    super.onDraw(canvas);
    int w = getWidth();
    int h = getHeight();
    if (w <= 0 || h <= 0) return;

    long now = SystemClock.uptimeMillis();
    long elapsed = Math.max(0L, now - startUptimeMs);
    float exitT = exitStartUptimeMs >= 0L
      ? easeOutCubic(clamp01((now - exitStartUptimeMs) / (float) EXIT_DURATION_MS))
      : 0f;
    float rootAlpha = 1f - exitT;
    if (rootAlpha <= 0.002f) return;

    float cx = w * 0.5f;
    float cy = h * 0.5f;
    float unit = Math.min(w, h);

    // 1) 背景基调（暗色 #070911 / 亮色 #F5F7FC）
    int baseBg = isLight ? Color.rgb(245, 247, 252) : Color.rgb(7, 9, 17);
    bgPaint.setColor(baseBg);
    bgPaint.setAlpha(Math.round(255f * rootAlpha));
    canvas.drawRect(0f, 0f, w, h, bgPaint);

    // 呼吸流动相位（幅度 ≤ 3%）
    float breatheRamp = seg(elapsed, 1800f, 2200f);
    float breathePhase = (float) Math.sin(((elapsed - 2200f) / 600f) * Math.PI) * 0.028f * breatheRamp;

    // 柔和中心氛围光晕
    float haloIn = easeOutCubic(seg(elapsed, 620f, 1550f)) * 0.72f + easeOutCubic(seg(elapsed, 1480f, 2180f)) * 0.28f;
    if (haloIn > 0.002f) {
      float haloY = cy - unit * 0.075f;
      float haloR = Math.max(1f, unit * (0.42f + breathePhase * 0.5f));
      shaderMatrix.reset();
      shaderMatrix.setScale(haloR, haloR);
      shaderMatrix.postTranslate(cx, haloY);
      haloShader.setLocalMatrix(shaderMatrix);
      haloPaint.setAlpha(Math.round(255f * haloIn * rootAlpha));
      canvas.drawRect(0f, 0f, w, h, haloPaint);
    }

    canvas.save();
    float exitScale = 1f + 0.035f * exitT;
    canvas.scale(exitScale, exitScale, cx, cy);

    // ── 阶段 1 (0.0s - 0.6s → 0.96s 收束)：声波唤醒光丝 ──────────────────────
    float waveExpand = easeOutQuint(seg(elapsed, 0f, 580f));
    float waveConverge = easeInOutCubic(seg(elapsed, 560f, 960f));
    float waveAlpha = seg(elapsed, 0f, 160f) * (1f - easeOutCubic(seg(elapsed, 760f, 1020f)));
    if (waveAlpha > 0.002f) {
      float halfSpan = Math.max(1f, unit * 0.44f * waveExpand * (1f - 0.92f * waveConverge));
      float riseArch = unit * 0.065f * easeOutCubic(seg(elapsed, 560f, 940f));
      float rippleAmp = unit * 0.011f * (1f - waveConverge) * (float) Math.sin(clamp01(elapsed / 600f) * Math.PI);

      wavePath.reset();
      int samples = 52;
      for (int i = 0; i <= samples; i++) {
        float u = (i / (float) samples) * 2f - 1f;
        float x = cx + u * halfSpan;
        float env = (float) Math.cos(u * Math.PI * 0.5);
        float arch = -riseArch * env * env;
        float osc = (float) Math.sin(u * 10f - elapsed * 0.014f) * rippleAmp * env * env;
        float y = cy + arch + osc;
        if (i == 0) wavePath.moveTo(x, y);
        else wavePath.lineTo(x, y);
      }

      shaderMatrix.reset();
      shaderMatrix.setScale(halfSpan, 1f);
      shaderMatrix.postTranslate(cx, cy);
      waveShader.setLocalMatrix(shaderMatrix);

      // 3 层递进描边模拟无锯齿柔和 Bloom，全程硬件加速零卡顿
      waveGlowWidePaint.setStrokeWidth(Math.max(10f, unit * 0.026f));
      waveGlowWidePaint.setAlpha(Math.round(255f * rootAlpha * waveAlpha * (isLight ? 0.14f : 0.22f)));
      canvas.drawPath(wavePath, waveGlowWidePaint);

      waveGlowMidPaint.setStrokeWidth(Math.max(4.5f, unit * 0.011f));
      waveGlowMidPaint.setAlpha(Math.round(255f * rootAlpha * waveAlpha * (isLight ? 0.34f : 0.48f)));
      canvas.drawPath(wavePath, waveGlowMidPaint);

      waveCorePaint.setStrokeWidth(Math.max(2f, unit * 0.0038f));
      waveCorePaint.setAlpha(Math.round(255f * rootAlpha * waveAlpha * 0.96f));
      canvas.drawPath(wavePath, waveCorePaint);
    }

    // ── 阶段 2 (0.6s - 1.5s)：音符成型与折翼扣合 + 高光扫掠 ───────────────────
    float noteIn = easeOutQuint(seg(elapsed, 620f, 1140f));
    float noteAlpha = seg(elapsed, 620f, 860f);
    float outerWingT = easeOutCubic(seg(elapsed, 820f, 1280f));
    float foldWingT = easeOutQuint(seg(elapsed, 980f, 1480f));
    float shimmerT = easeInOutCubic(seg(elapsed, 1180f, 1580f));
    float settleLift = easeOutCubic(seg(elapsed, 1400f, 2100f));

    if (noteAlpha > 0.002f) {
      float iconSize = unit * 0.44f * lerp(0.80f, 1.0f, noteIn);
      float liftY = lerp(unit * 0.035f, 0f, noteIn) - unit * 0.055f * settleLift;
      float ox = cx - iconSize * 0.54f;
      float oy = cy - iconSize * 0.44f + liftY;

      // 柔和圆角背板（1.5s–2.2s 形成空间层次）
      float plateIn = easeOutCubic(seg(elapsed, 1460f, 2160f));
      if (plateIn > 0.002f) {
        float pSize = iconSize * 0.92f;
        float px0 = cx - pSize * 0.5f;
        float py0 = cy - iconSize * 0.035f + liftY - pSize * 0.5f;
        float pr = pSize * 0.24f;
        plateRect.set(px0, py0, px0 + pSize, py0 + pSize);
        shaderMatrix.reset();
        shaderMatrix.setScale(pSize, pSize);
        shaderMatrix.postTranslate(px0, py0);
        plateShader.setLocalMatrix(shaderMatrix);
        platePaint.setAlpha(Math.round(255f * plateIn * rootAlpha));
        canvas.drawRoundRect(plateRect, pr, pr, platePaint);

        plateStrokePaint.setStrokeWidth(Math.max(1f, unit * 0.0018f));
        plateStrokePaint.setColor(isLight
          ? argb(0.92f * plateIn * rootAlpha, 255, 255, 255)
          : argb(0.10f * plateIn * rootAlpha, 255, 255, 255));
        canvas.drawRoundRect(plateRect, pr, pr, plateStrokePaint);
      }

      iconMatrix.reset();
      iconMatrix.setScale(iconSize, iconSize);
      iconMatrix.postTranslate(ox, oy);

      float breatheScale = 1f + breathePhase * 2.8f;
      noteBodyMatrix.reset();
      noteBodyMatrix.setScale(breatheScale, breatheScale, 0.48f, 0.41f);
      noteBodyMatrix.postScale(iconSize, iconSize);
      noteBodyMatrix.postTranslate(ox, oy);
      noteBodyShader.setLocalMatrix(noteBodyMatrix);

      // 1) 折叠内翼（位于主尾翼下方，沿折痕轴翻转扣合）
      if (foldWingT > 0.002f) {
        buildFoldedUnderWingPath(foldWingPath, ox, oy, iconSize);
        canvas.save();
        float hingeX = ox + iconSize * 0.71f;
        float hingeY = oy + iconSize * 0.36f;
        canvas.translate(hingeX, hingeY);
        canvas.rotate(lerp(-27.5f, 0f, foldWingT));
        canvas.scale(lerp(0.25f, 1.0f, foldWingT), lerp(0.55f, 1.0f, foldWingT));
        canvas.translate(-hingeX, -hingeY);

        underWingShader.setLocalMatrix(iconMatrix);
        fillPaint.setShader(underWingShader);
        fillPaint.setAlpha(Math.round(255f * rootAlpha * clamp01(foldWingT * 1.6f)));
        canvas.drawPath(foldWingPath, fillPaint);
        canvas.restore();
      }

      // 2) 音符圆头 + 竖杆主体
      buildNoteBodyPath(bodyPath, ox, oy, iconSize);
      fillPaint.setShader(noteBodyShader);
      fillPaint.setAlpha(Math.round(255f * rootAlpha * noteAlpha));
      canvas.drawPath(bodyPath, fillPaint);

      // 3) 右侧外弧主尾翼 + 折叠处细腻高光扫掠
      if (outerWingT > 0.002f) {
        buildOuterWingPath(outerWingPath, ox, oy, iconSize);
        canvas.save();
        float pivotX = ox + iconSize * 0.56f;
        float pivotY = oy + iconSize * 0.14f;
        canvas.translate(pivotX, pivotY);
        canvas.rotate(lerp(-19.5f, 0f, outerWingT));
        canvas.scale(lerp(0.22f, 1.0f, outerWingT), lerp(0.65f, 1.0f, outerWingT));
        canvas.translate(-pivotX, -pivotY);

        outerWingShader.setLocalMatrix(iconMatrix);
        fillPaint.setShader(outerWingShader);
        fillPaint.setAlpha(Math.round(255f * rootAlpha * clamp01(outerWingT * 1.45f)));
        canvas.drawPath(outerWingPath, fillPaint);

        if (shimmerT > 0.002f && shimmerT < 0.998f) {
          canvas.clipPath(outerWingPath);
          float sweepX = ox + iconSize * lerp(0.42f, 0.96f, shimmerT);
          float sweepY = oy + iconSize * lerp(0.06f, 0.50f, shimmerT);
          shaderMatrix.reset();
          shaderMatrix.setScale(iconSize, iconSize);
          shaderMatrix.postTranslate(sweepX, sweepY);
          shimmerShader.setLocalMatrix(shaderMatrix);
          shimmerPaint.setAlpha(Math.round(255f * rootAlpha));
          canvas.drawRect(ox, oy, ox + iconSize, oy + iconSize, shimmerPaint);
        }
        canvas.restore();
      }
    }

    // ── 阶段 3 (1.5s - 2.2s)：zl-musicos 字标微距上移 + 遮罩渐显 + 字距收紧 ──
    float wordT = easeOutQuint(seg(elapsed, 1500f, 2180f));
    if (wordT > 0.002f) {
      float fontSize = unit * 0.072f;
      float baseY = cy + unit * 0.225f;
      float yOffset = lerp(unit * 0.032f, 0f, wordT);
      float letterGap = fontSize * lerp(0.24f, 0.025f, wordT);

      textPaint.setTextSize(fontSize);
      // 暗色用 95% 柔白 #F5F6F8 护眼不刺眼，亮色用温润墨黑 #131722
      textPaint.setColor(isLight ? Color.rgb(19, 23, 34) : Color.rgb(245, 246, 248));
      textPaint.setAlpha(Math.round(255f * rootAlpha * clamp01(wordT * 1.25f)));

      int len = WORDMARK.length();
      if (Math.abs(fontSize - cachedWordFontSize) > 0.25f) {
        cachedWordFontSize = fontSize;
        textPaint.getFontMetrics(fontMetrics);
        float sum = 0f;
        for (int i = 0; i < len; i++) {
          charWidths[i] = textPaint.measureText(WORDMARK, i, i + 1);
          sum += charWidths[i];
        }
        cachedWordGlyphSum = sum;
      }
      float baselineY = baseY + yOffset - (fontMetrics.ascent + fontMetrics.descent) * 0.5f;
      float totalW = cachedWordGlyphSum + letterGap * (len - 1);

      canvas.save();
      canvas.clipRect(0f, baseY - fontSize * 0.95f, w, baseY + fontSize * 0.65f);
      float cursorX = cx - totalW * 0.5f;
      for (int i = 0; i < len; i++) {
        canvas.drawText(WORDMARK, i, i + 1, cursorX, baselineY, textPaint);
        cursorX += charWidths[i] + letterGap;
      }
      canvas.restore();
    }

    canvas.restore();
  }

  private static void buildNoteBodyPath(Path p, float ox, float oy, float s) {
    p.reset();
    p.moveTo(ox + 0.495f * s, oy + 0.422f * s);
    p.cubicTo(ox + 0.455f * s, oy + 0.398f * s, ox + 0.392f * s, oy + 0.396f * s, ox + 0.338f * s, oy + 0.428f * s);
    p.cubicTo(ox + 0.258f * s, oy + 0.475f * s, ox + 0.242f * s, oy + 0.585f * s, ox + 0.292f * s, oy + 0.658f * s);
    p.cubicTo(ox + 0.342f * s, oy + 0.730f * s, ox + 0.448f * s, oy + 0.742f * s, ox + 0.522f * s, oy + 0.692f * s);
    p.cubicTo(ox + 0.576f * s, oy + 0.656f * s, ox + 0.598f * s, oy + 0.595f * s, ox + 0.598f * s, oy + 0.528f * s);
    p.lineTo(ox + 0.598f * s, oy + 0.165f * s);
    p.cubicTo(ox + 0.598f * s, oy + 0.118f * s, ox + 0.562f * s, oy + 0.095f * s, ox + 0.528f * s, oy + 0.106f * s);
    p.cubicTo(ox + 0.506f * s, oy + 0.113f * s, ox + 0.495f * s, oy + 0.132f * s, ox + 0.495f * s, oy + 0.160f * s);
    p.close();
  }

  private static void buildOuterWingPath(Path p, float ox, float oy, float s) {
    p.reset();
    p.moveTo(ox + 0.542f * s, oy + 0.105f * s);
    p.cubicTo(ox + 0.658f * s, oy + 0.145f * s, ox + 0.798f * s, oy + 0.215f * s, ox + 0.816f * s, oy + 0.312f * s);
    p.cubicTo(ox + 0.826f * s, oy + 0.368f * s, ox + 0.795f * s, oy + 0.415f * s, ox + 0.750f * s, oy + 0.448f * s);
    p.cubicTo(ox + 0.755f * s, oy + 0.395f * s, ox + 0.722f * s, oy + 0.348f * s, ox + 0.652f * s, oy + 0.312f * s);
    p.lineTo(ox + 0.568f * s, oy + 0.272f * s);
    p.lineTo(ox + 0.568f * s, oy + 0.132f * s);
    p.close();
  }

  private static void buildFoldedUnderWingPath(Path p, float ox, float oy, float s) {
    p.reset();
    p.moveTo(ox + 0.656f * s, oy + 0.308f * s);
    p.cubicTo(ox + 0.728f * s, oy + 0.344f * s, ox + 0.768f * s, oy + 0.388f * s, ox + 0.766f * s, oy + 0.432f * s);
    p.cubicTo(ox + 0.742f * s, oy + 0.464f * s, ox + 0.706f * s, oy + 0.486f * s, ox + 0.678f * s, oy + 0.494f * s);
    p.cubicTo(ox + 0.665f * s, oy + 0.498f * s, ox + 0.658f * s, oy + 0.488f * s, ox + 0.662f * s, oy + 0.474f * s);
    p.cubicTo(ox + 0.674f * s, oy + 0.430f * s, ox + 0.674f * s, oy + 0.366f * s, ox + 0.656f * s, oy + 0.308f * s);
    p.close();
  }

  private static int argb(float alpha01, int r, int g, int b) {
    return Color.argb(Math.round(clamp01(alpha01) * 255f), r, g, b);
  }

  private static float clamp01(float v) {
    return v < 0f ? 0f : (v > 1f ? 1f : v);
  }

  private static float lerp(float a, float b, float t) {
    return a + (b - a) * t;
  }

  private static float seg(float ms, float start, float end) {
    return clamp01((ms - start) / (end - start));
  }

  private static float easeOutCubic(float t) {
    float inv = 1f - clamp01(t);
    return 1f - inv * inv * inv;
  }

  private static float easeOutQuint(float t) {
    float inv = 1f - clamp01(t);
    return 1f - inv * inv * inv * inv * inv;
  }

  private static float easeInOutCubic(float t) {
    float x = clamp01(t);
    if (x < 0.5f) return 4f * x * x * x;
    float p = -2f * x + 2f;
    return 1f - (p * p * p) * 0.5f;
  }
}
