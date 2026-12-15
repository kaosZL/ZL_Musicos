/**
 * TV 播放页歌词视觉规范与平滑滚动纯逻辑（零 React Native 依赖，有单测）。
 *
 * 对齐 Apple Music TV / 网易云 TV 极简高质感视觉语言：
 * 1. 字体字重阶梯：当前行 700（Crisp Bold，避开安卓 TV 上 900 触发 CJK 伪加粗发胖）、
 *    邻行 600、远行/译文 500，搭配舒适字距；
 * 2. 单层精确透明度阶梯：取消容器双重 opacity 叠乘，深色暗场使用护眼 96% 柔白 `#F5F7FA`，
 *    且区分「即将唱（更清晰便于预读）」与「已唱过（柔和后退）」的自然阅读方向；
 * 3. 译文回归同色系柔白/深灰，不再在暖色封面上跳出硬蓝；
 * 4. 切行平滑滚动偏移计算：正向播歌向上丝滑推进，回拉进度反向平滑回滚，切歌原地轻淡入。
 */

export type LyricLineWeight = '500' | '600' | '700'

export interface TVLyricVisualPalette {
  /** 当前高亮 / 已唱文字色 */
  activeText: string
  /** 当前逐字行未唱文字色 */
  unsungText: string
  /** 即将唱的相邻行（offset = +1） */
  upcomingNearText: string
  /** 刚唱过的相邻行（offset = -1） */
  pastNearText: string
  /** 更远的未唱行（offset >= +2） */
  upcomingFarText: string
  /** 更远的已唱行（offset <= -2） */
  pastFarText: string
  /** 翻译行文字色（与正文同色系） */
  translationText: string
  /** 无封面主色时的默认辉光 */
  fallbackGlow: string
  /** 半屏当前行辉光半径 */
  splitGlowRadius: number
  /** 全屏当前行辉光半径 */
  fullscreenGlowRadius: number
  /** 辉光阴影纵向偏移（浅色极微下沉增强立体，深色居中包裹发光） */
  glowOffsetY: number
}

export interface TVLyricRowPresentation {
  color: string
  fontWeight: LyricLineWeight
  letterSpacing: number
  fontScale: number
}

const DARK_LYRIC_PALETTE: TVLyricVisualPalette = {
  activeText: '#F5F7FA',
  unsungText: 'rgba(245,247,250,0.38)',
  upcomingNearText: 'rgba(245,247,250,0.46)',
  pastNearText: 'rgba(245,247,250,0.34)',
  upcomingFarText: 'rgba(245,247,250,0.24)',
  pastFarText: 'rgba(245,247,250,0.18)',
  translationText: 'rgba(245,247,250,0.72)',
  fallbackGlow: 'rgba(138,173,255,0.46)',
  // 低端 TV Skia/Mali-G31 上过大的 textShadowRadius（16~22）会触发离屏高斯模糊缓冲激增，
  // 收口到 6 / 8 既保留柔光质感又显著减轻 GPU 纹理压力
  splitGlowRadius: 6,
  fullscreenGlowRadius: 8,
  glowOffsetY: 0,
}

const LIGHT_LYRIC_PALETTE: TVLyricVisualPalette = {
  activeText: '#0F172A',
  unsungText: 'rgba(15,23,42,0.30)',
  upcomingNearText: 'rgba(15,23,42,0.50)',
  pastNearText: 'rgba(15,23,42,0.38)',
  upcomingFarText: 'rgba(15,23,42,0.28)',
  pastFarText: 'rgba(15,23,42,0.20)',
  translationText: 'rgba(15,23,42,0.66)',
  fallbackGlow: 'rgba(37,99,235,0.16)',
  splitGlowRadius: 6,
  fullscreenGlowRadius: 8,
  glowOffsetY: 1,
}

export const getTVLyricPalette = (isLight: boolean): TVLyricVisualPalette => (
  isLight ? LIGHT_LYRIC_PALETTE : DARK_LYRIC_PALETTE
)

/**
 * 解析单行歌词的视觉表现（字色、字重、字距、远行缩放比）：
 * - active：700 粗体、96% 柔白 / 深靛墨黑；
 * - distance === 1：600 半粗、未唱略高于已唱便于预读下一句；
 * - distance >= 2：500 中等、自然景深退后（全屏额外做 0.88 字号衰减形成纵深层次）。
 */
export const resolveTVLyricRowPresentation = (params: {
  isLight: boolean
  active: boolean
  distance: number
  relativeOffset?: number
}): TVLyricRowPresentation => {
  const palette = getTVLyricPalette(params.isLight)
  if (params.active) {
    return {
      color: palette.activeText,
      fontWeight: '700',
      letterSpacing: 0.4,
      fontScale: 1,
    }
  }

  const isPast = typeof params.relativeOffset === 'number' && params.relativeOffset < 0
  if (params.distance <= 1) {
    return {
      color: isPast ? palette.pastNearText : palette.upcomingNearText,
      fontWeight: '600',
      letterSpacing: 0.2,
      fontScale: 1,
    }
  }

  return {
    color: isPast ? palette.pastFarText : palette.upcomingFarText,
    fontWeight: '500',
    letterSpacing: 0.1,
    fontScale: 0.88,
  }
}

export interface LyricScrollTransition {
  /** 切行瞬间整列动画起始 Y 偏移（px）：正值表示从下方滑入（正向推进），负值表示从上方滑入（回拉） */
  initialOffsetY: number
  /** 是否触发整列平滑滚动 */
  shouldGlide: boolean
  /** 是否为切歌/首次就绪淡入 */
  isTrackChange: boolean
}

/**
 * 计算歌词切行时的整列平滑滚动起始偏移：
 * - 同曲目正向推进（含跳行）：从 `+rowStepPx * min(delta, 1.35)` 平滑滑到 `0`；
 * - 同曲目回拉进度：从 `-rowStepPx * min(|delta|, 1.35)` 平滑滑到 `0`；
 * - 切歌、首次加载或活跃行未变化：不产生伪滚动位移（切歌做轻柔淡入）。
 */
export const computeLyricScrollTransition = (params: {
  prevTrackId: string
  nextTrackId: string
  prevActiveIndex: number | null
  nextActiveIndex: number | null
  prevActiveKey: string
  nextActiveKey: string
  rowStepPx: number
}): LyricScrollTransition => {
  const { prevTrackId, nextTrackId, prevActiveIndex, nextActiveIndex, prevActiveKey, nextActiveKey, rowStepPx } = params

  if (prevTrackId !== nextTrackId) {
    return { initialOffsetY: 0, shouldGlide: false, isTrackChange: true }
  }
  if (!nextActiveKey || nextActiveKey === prevActiveKey || nextActiveKey === 'fallback') {
    return { initialOffsetY: 0, shouldGlide: false, isTrackChange: false }
  }
  if (
    typeof prevActiveIndex !== 'number' ||
    typeof nextActiveIndex !== 'number' ||
    prevActiveIndex < 0 ||
    nextActiveIndex < 0 ||
    prevActiveIndex === nextActiveIndex
  ) {
    return { initialOffsetY: 0, shouldGlide: false, isTrackChange: false }
  }

  const safeStep = Math.max(16, Math.min(140, Math.round(rowStepPx)))
  const delta = nextActiveIndex - prevActiveIndex
  const direction = delta > 0 ? 1 : -1
  const magnitude = Math.min(Math.abs(delta), 1.35)
  return {
    initialOffsetY: direction * Math.round(safeStep * magnitude),
    shouldGlide: true,
    isTrackChange: false,
  }
}

export interface TVPlaybackStatusDisplay {
  text: string
  tone: 'loading' | 'warn'
}

const LYRIC_ONLY_STATUS_RE = /歌词加载失败|lyric.*error/i
const PLAYBACK_WARN_STATUS_RE = /失败|出错|错误|超时|无法|不可用|异常|频繁|error|fail|timeout/i

/**
 * 规范化播放页顶部/封面实时状态胶囊：
 * - 空串、歌词错误（由歌词区自身呈现）、自然播放完毕不干扰展示；
 * - 获取链接/换源/缓冲/刷新链接归类为 `loading`；
 * - 失败/出错/超时/限流重试归类为 `warn`。
 */
export const classifyTVPlaybackStatus = (raw?: string | null): TVPlaybackStatusDisplay | null => {
  const text = raw?.trim() ?? ''
  if (!text) return null
  if (LYRIC_ONLY_STATUS_RE.test(text)) return null
  if (text === '播放完毕' || text === 'End') return null
  return {
    text,
    tone: PLAYBACK_WARN_STATUS_RE.test(text) ? 'warn' : 'loading',
  }
}

/**
 * 解析歌词区兜底文案，消除歌曲前奏、纯音乐/无歌词、歌词请求失败时长期挂着「加载中」的尴尬：
 */
export const resolveTVFallbackLyricText = (params: {
  hasTrack: boolean
  activeLineText?: string | null
  hasDisplayableActiveLine: boolean
  lyricStatus: 'idle' | 'loading' | 'ready' | 'empty' | 'error'
  hasLoadedLyricLines: boolean
  chooseSongFirstText: string
}): string => {
  if (!params.hasTrack) return params.chooseSongFirstText
  if (params.hasDisplayableActiveLine && params.activeLineText?.trim()) {
    return params.activeLineText.trim()
  }
  if (params.lyricStatus === 'error') return '歌词加载失败'
  if (params.lyricStatus === 'empty' || (params.lyricStatus === 'ready' && !params.hasLoadedLyricLines)) {
    return '纯音乐，请欣赏'
  }
  return '歌词加载中…'
}
