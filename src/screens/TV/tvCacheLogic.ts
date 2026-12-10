/**
 * TV 缓存统计、分类清理与音频缓存上限纯逻辑（零 React Native 依赖，供 UI 与单测共用）。
 */

export interface TVCacheSummary {
  /** 音频流缓存字节数（ExoPlayer SimpleCache / filesDir/TrackPlayer） */
  audioBytes: number
  /** 应用图片、HTTP 与临时文件/历史更新安装包字节数（cacheDir + externalCacheDir） */
  appBytes: number
  /** 总占用字节数 */
  totalBytes: number
  /** 临时播放链接缓存条目数（@music_url__*） */
  musicUrlCount: number
  /** 可重拉原始歌词缓存条目数（@lyric__*，严格排除用户手动编辑的 *_edited） */
  lyricCount: number
  /** 历史跨源匹配缓存条目数（@music_other_source__*） */
  otherSourceCount: number
}

export interface TVCacheStorageClassification {
  musicUrlKeys: string[]
  lyricKeys: string[]
  otherSourceKeys: string[]
}

export interface TVAudioCacheLimitOption {
  value: string
  label: string
  desc: string
}

export const TV_AUDIO_CACHE_LIMIT_OPTIONS: readonly TVAudioCacheLimitOption[] = [
  { value: '256', label: '256 MB', desc: '小内存电视推荐' },
  { value: '512', label: '512 MB', desc: '均衡省空间' },
  { value: '1024', label: '1 GB', desc: '默认推荐' },
  { value: '2048', label: '2 GB', desc: '大空间畅听' },
  { value: '0', label: '关闭缓存', desc: '仅在线播放不存本地' },
]

const MUSIC_URL_PREFIX = '@music_url__'
const LYRIC_PREFIX = '@lyric__'
const LYRIC_EDITED_SUFFIX = '_edited'
const OTHER_SOURCE_PREFIX = '@music_other_source__'

/**
 * 从全部 AsyncStorage 键中安全挑出「仅限可重建的临时缓存键」：
 * - 放行：播放直链缓存、原始歌词缓存、历史跨源匹配缓存；
 * - 严格保护：用户歌单/收藏/设置/最近播放/关注歌手/搜索历史/自定义音源/用户编辑歌词（*_edited）/分片数据。
 */
export const classifyCacheStorageKeys = (allKeys: readonly string[]): TVCacheStorageClassification => {
  const musicUrlKeys: string[] = []
  const lyricKeys: string[] = []
  const otherSourceKeys: string[] = []
  for (const key of allKeys) {
    if (typeof key !== 'string' || !key) continue
    if (key.startsWith(MUSIC_URL_PREFIX)) {
      musicUrlKeys.push(key)
    } else if (key.startsWith(LYRIC_PREFIX) && !key.endsWith(LYRIC_EDITED_SUFFIX)) {
      lyricKeys.push(key)
    } else if (key.startsWith(OTHER_SOURCE_PREFIX)) {
      otherSourceKeys.push(key)
    }
  }
  return { musicUrlKeys, lyricKeys, otherSourceKeys }
}

/** 格式化缓存体积为简洁大屏文本（如 0 B / 512 KB / 18.6 MB / 1.24 GB） */
export const formatTVCacheBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : Number(kb.toFixed(1))} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb >= 100 ? Number(mb.toFixed(1)) : Number(mb.toFixed(1))} MB`
  const gb = mb / 1024
  return `${Number(gb.toFixed(2))} GB`
}

/** 格式化音频缓存上限配置（player.cacheSize，单位 MB 字符串） */
export const formatTVAudioCacheLimitLabel = (raw?: string | number | null): string => {
  const str = String(raw ?? '').trim()
  if (!str || str === '0') return '已关闭'
  const mb = parseInt(str, 10)
  if (!Number.isFinite(mb) || mb <= 0) return '已关闭'
  if (mb >= 1024 && mb % 1024 === 0) return `${mb / 1024} GB`
  return `${mb} MB`
}

export const buildTVCacheSubtitle = (summary: TVCacheSummary | null, limitRaw?: string | number | null): string => {
  const limitText = formatTVAudioCacheLimitLabel(limitRaw)
  if (!summary) return `正在统计缓存占用 · 音频上限 ${limitText}`
  const metaCount = summary.musicUrlCount + summary.lyricCount + summary.otherSourceCount
  if (summary.totalBytes <= 0 && metaCount <= 0) {
    return `当前暂无可清理缓存 · 音频上限 ${limitText} · 不删歌单与音源`
  }
  const parts: string[] = [
    `音频 ${formatTVCacheBytes(summary.audioBytes)}`,
    `图片与临时文件 ${formatTVCacheBytes(summary.appBytes)}`,
  ]
  if (metaCount > 0) parts.push(`链接/歌词 ${metaCount} 条`)
  parts.push(`上限 ${limitText}`)
  return parts.join(' · ')
}

export const buildTVCacheClearToast = (params: {
  freedBytes: number
  clearedMetaCount: number
  remainingAudioBytes: number
  isPlaying: boolean
}): string => {
  const { freedBytes, clearedMetaCount, remainingAudioBytes, isPlaying } = params
  if (freedBytes <= 0 && clearedMetaCount <= 0) {
    return isPlaying && remainingAudioBytes > 0
      ? '缓存已清理（当前播放曲目缓冲暂保留）'
      : '当前已很干净，无需清理'
  }
  const segments: string[] = []
  if (freedBytes > 0) segments.push(`释放 ${formatTVCacheBytes(freedBytes)}`)
  if (clearedMetaCount > 0) segments.push(`清理 ${clearedMetaCount} 条链接/歌词缓存`)
  const suffix = isPlaying && remainingAudioBytes > 0 ? '（当前播放曲目缓冲暂保留）' : ''
  return `缓存已清理：${segments.join('，')}${suffix}`
}
