package cn.toside.music.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;

/**
 * 原生侧开机动画轻量偏好持久化（SharedPreferences）：
 * 在 MainActivity.onCreate() 阶段、React Native JS 引擎尚未初始化前即可 0ms 同步读取，
 * 确保冷启动第 1 帧背景色与用户设置的深色 / 浅色 / 跟随系统主题 100% 一致，杜绝黑白闪屏。
 */
public final class TVSplashPrefs {
  private static final String PREF_NAME = "zl_tv_splash";
  private static final String KEY_ENABLED = "boot_anim_enabled";
  private static final String KEY_THEME_MODE = "theme_mode";
  private static final String KEY_LEGACY_LIGHT = "legacy_light";

  private TVSplashPrefs() {}

  public static void save(Context context, boolean enabled, String themeMode, boolean legacyLight) {
    if (context == null) return;
    SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    prefs.edit()
      .putBoolean(KEY_ENABLED, enabled)
      .putString(KEY_THEME_MODE, themeMode == null ? "" : themeMode)
      .putBoolean(KEY_LEGACY_LIGHT, legacyLight)
      .apply();
  }

  public static boolean isEnabled(Context context) {
    if (context == null) return true;
    SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    return prefs.getBoolean(KEY_ENABLED, true);
  }

  /**
   * 与 JS 侧 normalizeTVThemeMode + resolveEffectiveTVTheme 保持完全一致的判定逻辑：
   * - "light" -> 浅色
   * - "dark" -> 深色
   * - "system" -> 跟随系统 Configuration.UI_MODE_NIGHT_MASK
   * - ""（未设置新键）-> 兼容旧版 legacyLight 布尔开关（默认深色）
   */
  public static boolean resolveIsLightTheme(Context context) {
    if (context == null) return false;
    SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    String mode = prefs.getString(KEY_THEME_MODE, "");
    if ("light".equals(mode)) return true;
    if ("dark".equals(mode)) return false;
    if ("system".equals(mode)) {
      int nightModeFlags = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
      return nightModeFlags == Configuration.UI_MODE_NIGHT_NO;
    }
    return prefs.getBoolean(KEY_LEGACY_LIGHT, false);
  }
}
