import { getAllKeys, removeDataMultiple } from '@/plugins/storage'
import { isInitialized as isPlayerInitialized } from '@/plugins/player'
import { getCacheSize as getTrackPlayerCacheSize, clearCache as clearTrackPlayerCache } from '@/plugins/player/utils'
import { clearAppCache, clearPlayerDiskCache, getAppCacheSize, getPlayerDiskCacheSize } from '@/utils/nativeModules/cache'
import { clearDownloadedTVUpdatePath, isTVUpdateDownloading } from '@/screens/TV/update'
import { classifyCacheStorageKeys, type TVCacheSummary } from '@/screens/TV/tvCacheLogic'

export type TVCacheClearMode = 'all' | 'media'

export interface TVCacheClearResult {
  blockedByUpdateDownload?: boolean
  freedBytes: number
  clearedMetaCount: number
  before: TVCacheSummary
  after: TVCacheSummary
}

const getAudioCacheBytes = async(): Promise<number> => {
  try {
    if (isPlayerInitialized()) {
      const size = await getTrackPlayerCacheSize()
      return Number.isFinite(size) && size > 0 ? Math.trunc(size) : 0
    }
    return await getPlayerDiskCacheSize()
  } catch {
    return 0
  }
}

export const getTVCacheSummary = async(): Promise<TVCacheSummary> => {
  const [audioBytes, appBytes, allKeys] = await Promise.all([
    getAudioCacheBytes(),
    getAppCacheSize().catch(() => 0),
    getAllKeys().catch(() => [] as string[]),
  ])
  const { musicUrlKeys, lyricKeys, otherSourceKeys } = classifyCacheStorageKeys(allKeys)
  return {
    audioBytes,
    appBytes,
    totalBytes: audioBytes + appBytes,
    musicUrlCount: musicUrlKeys.length,
    lyricCount: lyricKeys.length,
    otherSourceCount: otherSourceKeys.length,
  }
}

/**
 * 清理 TV 端可重建缓存：
 * - mode='media'：仅清音频流缓存 + Fresco/HTTP/临时文件/历史更新包；
 * - mode='all'：同时清理临时播放链接、原始歌词（严格保留用户编辑歌词 *_edited）与历史跨源缓存；
 * - 绝不触碰歌单、我的收藏、最近播放、关注歌手、搜索历史、偏好设置、自定义音源与同步配置。
 */
export const clearTVCache = async(mode: TVCacheClearMode = 'all'): Promise<TVCacheClearResult> => {
  const before = await getTVCacheSummary()
  if (isTVUpdateDownloading()) {
    return {
      blockedByUpdateDownload: true,
      freedBytes: 0,
      clearedMetaCount: 0,
      before,
      after: before,
    }
  }

  // 1. 音频缓存：播放器已初始化走 SimpleCache API 防索引损坏；未初始化直接清磁盘目录
  try {
    if (isPlayerInitialized()) {
      await clearTrackPlayerCache()
    } else {
      await clearPlayerDiskCache()
    }
  } catch { /* ignore */ }

  // 2. 应用文件缓存（Fresco 图片管线 + OkHttp + 历史 APK + 本地临时文件）
  try {
    await clearAppCache()
    clearDownloadedTVUpdatePath()
  } catch { /* ignore */ }

  // 3. 临时元数据缓存（严格过滤，绝不删除用户数据与用户编辑歌词）
  let clearedMetaCount = 0
  if (mode === 'all') {
    try {
      const allKeys = await getAllKeys()
      const { musicUrlKeys, lyricKeys, otherSourceKeys } = classifyCacheStorageKeys(allKeys)
      const toRemove = [...musicUrlKeys, ...lyricKeys, ...otherSourceKeys]
      if (toRemove.length > 0) {
        await removeDataMultiple(toRemove)
        clearedMetaCount = toRemove.length
      }
    } catch { /* ignore */ }
  }

  const after = await getTVCacheSummary()
  const freedBytes = Math.max(0, before.totalBytes - after.totalBytes)
  return {
    freedBytes,
    clearedMetaCount,
    before,
    after,
  }
}
