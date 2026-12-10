package cn.toside.music.mobile.cache;

import com.facebook.drawee.backends.pipeline.Fresco;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

import java.io.File;

import static cn.toside.music.mobile.cache.Utils.clearCacheFolder;
import static cn.toside.music.mobile.cache.Utils.deleteDirRecursively;
import static cn.toside.music.mobile.cache.Utils.getDirSize;
import static cn.toside.music.mobile.cache.Utils.isMethodsCompat;

// https://github.com/midas-gufei/react-native-clear-app-cache/tree/master/android/src/main/java/com/learnta/clear
public class CacheModule extends ReactContextBaseJavaModule {
  private final CacheModule cacheModule;

  CacheModule(ReactApplicationContext reactContext) {
    super(reactContext);
    this.cacheModule = this;
  }

  @Override
  public String getName() {
    return "CacheModule";
  }


  @ReactMethod
  public void getAppCacheSize(Promise promise) {
    new Thread(() -> {
      try {
        long fileSize = 0;
        File cacheDir = getReactApplicationContext().getCacheDir();
        fileSize += getDirSize(cacheDir);
        if (isMethodsCompat(android.os.Build.VERSION_CODES.FROYO)) {
          File externalCacheDir = Utils.getExternalCacheDir(getReactApplicationContext());
          fileSize += getDirSize(externalCacheDir);
        }
        promise.resolve(String.valueOf(fileSize));
      } catch (Throwable e) {
        promise.resolve("0");
      }
    }).start();
  }

  /**
   * 统计 filesDir/TrackPlayer 磁盘音频缓存大小（仅在播放器尚未初始化时由 JS 调用，解决冷启动读到 0 B 的盲区）。
   */
  @ReactMethod
  public void getPlayerDiskCacheSize(Promise promise) {
    new Thread(() -> {
      try {
        ReactApplicationContext ctx = getReactApplicationContext();
        long size = 0;
        File trackPlayerDir = new File(ctx.getFilesDir(), "TrackPlayer");
        size += getDirSize(trackPlayerDir);
        File exoDb = ctx.getDatabasePath("exoplayer_internal.db");
        if (exoDb != null && exoDb.isFile()) size += exoDb.length();
        File exoWal = ctx.getDatabasePath("exoplayer_internal.db-wal");
        if (exoWal != null && exoWal.isFile()) size += exoWal.length();
        promise.resolve(String.valueOf(size));
      } catch (Throwable e) {
        promise.resolve("0");
      }
    }).start();
  }

  /**
   * 清理未初始化状态下的 filesDir/TrackPlayer 音频缓存目录与 ExoPlayer 内部缓存索引库。
   * 注意：播放器已初始化时严禁直接删盘，应走 TrackPlayer.clearCache() 避免损坏内存索引。
   */
  @ReactMethod
  public void clearPlayerDiskCache(Promise promise) {
    new Thread(() -> {
      try {
        ReactApplicationContext ctx = getReactApplicationContext();
        File trackPlayerDir = new File(ctx.getFilesDir(), "TrackPlayer");
        deleteDirRecursively(trackPlayerDir);
        ctx.deleteDatabase("exoplayer_internal.db");
        ctx.deleteDatabase("exoplayer_internal.db-wal");
        ctx.deleteDatabase("exoplayer_internal.db-shm");
        promise.resolve(null);
      } catch (Throwable e) {
        promise.resolve(null);
      }
    }).start();
  }

  // 清除应用缓存（含图片管线、HTTP 缓存、历史更新安装包与临时文件）
  @ReactMethod
  public void clearAppCache(Promise promise) {
    CacheClearAsyncTask asyncTask = new CacheClearAsyncTask(cacheModule, promise);
    asyncTask.execute(10);
  }

  /**
   * 清除app缓存
   */
  public void clearCache() {
    try {
      if (Fresco.hasBeenInitialized()) {
        Fresco.getImagePipeline().clearCaches();
      }
    } catch (Throwable ignored) {}

    ReactApplicationContext ctx = getReactApplicationContext();
    ctx.deleteDatabase("webview.db");
    ctx.deleteDatabase("webview.db-shm");
    ctx.deleteDatabase("webview.db-wal");
    ctx.deleteDatabase("webviewCache.db");
    ctx.deleteDatabase("webviewCache.db-shm");
    ctx.deleteDatabase("webviewCache.db-wal");
    clearCacheFolder(ctx.getCacheDir(), 0L);
    if (isMethodsCompat(android.os.Build.VERSION_CODES.FROYO)) {
      clearCacheFolder(Utils.getExternalCacheDir(ctx), 0L);
    }
  }

}
