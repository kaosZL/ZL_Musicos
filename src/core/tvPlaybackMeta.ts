import { useEffect, useState } from 'react'
import { getData, saveData } from '@/plugins/storage'
import {
  MAX_TV_RECENT_PLAYS,
  mergeTVRecentPlay,
  normalizeTVRecentPlays,
  removeTVRecentPlay,
} from '@/screens/TV/tvPlaybackMetaLogic'

const RECENT_PLAYS_STORAGE_KEY = 'tv_recent_plays'

// ── 1. 实际播放音质追踪（内存级，随每次取链/命中缓存实时更新）──────────────
const playedQualityMap = new Map<string, string>()
const qualityListeners = new Set<() => void>()

export const recordTVPlayedQuality = (musicId?: string | null, quality?: string | null) => {
  const id = (musicId ?? '').trim()
  const q = (quality ?? '').trim()
  if (!id || !q) return
  if (playedQualityMap.get(id) === q) return
  if (playedQualityMap.size > 300) {
    const firstKey = playedQualityMap.keys().next().value
    if (firstKey) playedQualityMap.delete(firstKey)
  }
  playedQualityMap.set(id, q)
  for (const listener of qualityListeners) listener()
}

export const getTVPlayedQuality = (musicId?: string | null): string | null => {
  if (!musicId) return null
  return playedQualityMap.get(musicId) ?? null
}

export const useTVPlayedQuality = (musicId?: string | null): string | null => {
  const [quality, setQuality] = useState<string | null>(() => getTVPlayedQuality(musicId))
  useEffect(() => {
    const sync = () => { setQuality(getTVPlayedQuality(musicId)) }
    sync()
    qualityListeners.add(sync)
    return () => { qualityListeners.delete(sync) }
  }, [musicId])
  return quality
}

// ── 2. 最近播放持久化（串行写入，供首页「最近播放」快捷入口与详情页共用）──
let recentLoaded = false
let recentPlaysCache: LX.Music.MusicInfoOnline[] = []
let recentLoadPromise: Promise<LX.Music.MusicInfoOnline[]> | null = null
let recentWriteChain: Promise<unknown> = Promise.resolve()
const recentListeners = new Set<(list: LX.Music.MusicInfoOnline[]) => void>()

const emitRecentPlays = () => {
  const snapshot = [...recentPlaysCache]
  for (const listener of recentListeners) listener(snapshot)
}

export const loadTVRecentPlays = async(): Promise<LX.Music.MusicInfoOnline[]> => {
  if (recentLoaded) return [...recentPlaysCache]
  if (recentLoadPromise) return recentLoadPromise
  recentLoadPromise = getData<unknown>(RECENT_PLAYS_STORAGE_KEY)
    .then(raw => {
      const stored = normalizeTVRecentPlays<LX.Music.MusicInfoOnline>(raw, MAX_TV_RECENT_PLAYS)
      // 合并加载期间可能已写入的新播放记录（内存最新优先）
      let merged = stored
      for (let i = recentPlaysCache.length - 1; i >= 0; i--) {
        merged = mergeTVRecentPlay(merged, recentPlaysCache[i], MAX_TV_RECENT_PLAYS)
      }
      recentPlaysCache = merged
      recentLoaded = true
      emitRecentPlays()
      return [...recentPlaysCache]
    })
    .catch(() => {
      recentLoaded = true
      return [...recentPlaysCache]
    })
    .finally(() => { recentLoadPromise = null })
  return recentLoadPromise
}

export const recordTVRecentPlay = (musicInfo: LX.Music.MusicInfo | LX.Download.ListItem | null | undefined) => {
  if (!musicInfo) return
  const resolved = 'progress' in musicInfo ? musicInfo.metadata.musicInfo : musicInfo
  if (!resolved || resolved.source === 'local') return
  const onlineItem = resolved as LX.Music.MusicInfoOnline
  if (!onlineItem.id || !onlineItem.name) return

  recentWriteChain = recentWriteChain.then(async() => {
    if (!recentLoaded) await loadTVRecentPlays()
    const next = mergeTVRecentPlay(recentPlaysCache, onlineItem, MAX_TV_RECENT_PLAYS)
    recentPlaysCache = next
    emitRecentPlays()
    try {
      await saveData(RECENT_PLAYS_STORAGE_KEY, next)
    } catch { /* ignore storage failure */ }
  })
}

export const clearTVRecentPlays = async(): Promise<void> => {
  recentWriteChain = recentWriteChain.then(async() => {
    recentPlaysCache = []
    recentLoaded = true
    emitRecentPlays()
    try {
      await saveData(RECENT_PLAYS_STORAGE_KEY, [])
    } catch { /* ignore */ }
  })
  await recentWriteChain
}

export const removeTVRecentPlayItem = async(targetId: string, targetSource?: string | null): Promise<void> => {
  recentWriteChain = recentWriteChain.then(async() => {
    if (!recentLoaded) await loadTVRecentPlays()
    const next = removeTVRecentPlay(recentPlaysCache, targetId, targetSource)
    if (next.length === recentPlaysCache.length) return
    recentPlaysCache = next
    emitRecentPlays()
    try {
      await saveData(RECENT_PLAYS_STORAGE_KEY, next)
    } catch { /* ignore */ }
  })
  await recentWriteChain
}

export const subscribeTVRecentPlays = (listener: (list: LX.Music.MusicInfoOnline[]) => void) => {
  recentListeners.add(listener)
  if (recentLoaded) {
    listener([...recentPlaysCache])
  } else {
    void loadTVRecentPlays()
  }
  return () => { recentListeners.delete(listener) }
}
