/**
 * TV 全屏歌词字号档位与排版度量（零 React Native 依赖，供播放器、偏好页与单测共用）。
 *
 * 设计要点（Issue #27 方案 B）：
 * - 5 档平滑步进：紧凑 / 标准（默认）/ 大号 / 特大 / 巨幕；
 * - 整体基准较 v1.9.31（34/20）抬高一档，默认「标准」即为 52/30，沙发 3–4 米远轻松清晰；
 * - 「特大」「巨幕」自动切为 3 行窗口（neighbors = 1，上 1 + 当前 1 + 下 1），避免大字号 5 行在 720p/1080p 屏幕纵向裁切。
 */

export type TVFullscreenLyricSize = 'compact' | 'standard' | 'large' | 'xlarge' | 'huge'

export interface TVFullscreenLyricSizeOption {
  id: TVFullscreenLyricSize
  label: string
  shortHint: string
}

export interface TVFullscreenLyricMetrics {
  size: TVFullscreenLyricSize
  label: string
  tierIndex: number
  tierCount: number
  activeFontSize: number
  activeLineHeight: number
  dimFontSize: number
  dimLineHeight: number
  translationFontSize: number
  translationLineHeight: number
  rowGap: number
  horizontalPadding: number
  windowNeighbors: 1 | 2
}

interface RawLyricSpec {
  id: TVFullscreenLyricSize
  label: string
  shortHint: string
  activeFont: number
  activeLineHeight: number
  dimFont: number
  dimLineHeight: number
  translationFont: number
  translationLineHeight: number
  rowGap: number
  windowNeighbors: 1 | 2
}

const FULLSCREEN_LYRIC_SPECS: readonly RawLyricSpec[] = [
  {
    id: 'compact',
    label: '紧凑',
    shortHint: '5行 · 紧凑',
    activeFont: 40,
    activeLineHeight: 52,
    dimFont: 24,
    dimLineHeight: 34,
    translationFont: 18,
    translationLineHeight: 24,
    rowGap: 16,
    windowNeighbors: 2,
  },
  {
    id: 'standard',
    label: '标准',
    shortHint: '5行 · 推荐',
    activeFont: 52,
    activeLineHeight: 66,
    dimFont: 30,
    dimLineHeight: 42,
    translationFont: 22,
    translationLineHeight: 30,
    rowGap: 18,
    windowNeighbors: 2,
  },
  {
    id: 'large',
    label: '大号',
    shortHint: '5行 · 清晰',
    activeFont: 64,
    activeLineHeight: 80,
    dimFont: 36,
    dimLineHeight: 48,
    translationFont: 26,
    translationLineHeight: 34,
    rowGap: 20,
    windowNeighbors: 2,
  },
  {
    id: 'xlarge',
    label: '特大',
    shortHint: '3行 · 客厅',
    activeFont: 76,
    activeLineHeight: 94,
    dimFont: 42,
    dimLineHeight: 56,
    translationFont: 30,
    translationLineHeight: 40,
    rowGap: 24,
    windowNeighbors: 1,
  },
  {
    id: 'huge',
    label: '巨幕',
    shortHint: '3行 · 远距',
    activeFont: 88,
    activeLineHeight: 108,
    dimFont: 48,
    dimLineHeight: 62,
    translationFont: 34,
    translationLineHeight: 44,
    rowGap: 26,
    windowNeighbors: 1,
  },
]

export const DEFAULT_TV_FULLSCREEN_LYRIC_SIZE: TVFullscreenLyricSize = 'standard'

export const TV_FULLSCREEN_LYRIC_SIZE_OPTIONS: readonly TVFullscreenLyricSizeOption[] = FULLSCREEN_LYRIC_SPECS.map(
  ({ id, label, shortHint }) => ({ id, label, shortHint }),
)

export const resolveTVFullscreenLyricSize = (raw?: string | null): TVFullscreenLyricSize => {
  const matched = FULLSCREEN_LYRIC_SPECS.find(item => item.id === raw)
  return matched ? matched.id : DEFAULT_TV_FULLSCREEN_LYRIC_SIZE
}

export const getTVFullscreenLyricSizeIndex = (size?: string | null): number => {
  const resolved = resolveTVFullscreenLyricSize(size)
  return FULLSCREEN_LYRIC_SPECS.findIndex(item => item.id === resolved)
}

export const stepTVFullscreenLyricSize = (
  current: string | null | undefined,
  delta: -1 | 1,
): {
  size: TVFullscreenLyricSize
  label: string
  changed: boolean
  index: number
  total: number
  atMin: boolean
  atMax: boolean
} => {
  const curIdx = getTVFullscreenLyricSizeIndex(current)
  const nextIdx = Math.max(0, Math.min(FULLSCREEN_LYRIC_SPECS.length - 1, curIdx + delta))
  const spec = FULLSCREEN_LYRIC_SPECS[nextIdx]
  return {
    size: spec.id,
    label: spec.label,
    changed: nextIdx !== curIdx,
    index: nextIdx,
    total: FULLSCREEN_LYRIC_SPECS.length,
    atMin: nextIdx === 0,
    atMax: nextIdx === FULLSCREEN_LYRIC_SPECS.length - 1,
  }
}

export const getFullscreenLyricMetrics = (
  rawSize?: string | null,
  scale: (n: number) => number = n => n,
): TVFullscreenLyricMetrics => {
  const idx = getTVFullscreenLyricSizeIndex(rawSize)
  const spec = FULLSCREEN_LYRIC_SPECS[idx]
  return {
    size: spec.id,
    label: spec.label,
    tierIndex: idx,
    tierCount: FULLSCREEN_LYRIC_SPECS.length,
    activeFontSize: Math.round(scale(spec.activeFont)),
    activeLineHeight: Math.round(scale(spec.activeLineHeight)),
    dimFontSize: Math.round(scale(spec.dimFont)),
    dimLineHeight: Math.round(scale(spec.dimLineHeight)),
    translationFontSize: Math.round(scale(spec.translationFont)),
    translationLineHeight: Math.round(scale(spec.translationLineHeight)),
    rowGap: Math.round(scale(spec.rowGap)),
    horizontalPadding: Math.round(scale(56)),
    windowNeighbors: spec.windowNeighbors,
  }
}
