import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Easing, Text, View, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native'
import { getPosition } from '@/plugins/player'
import playerState, { type InitState } from '@/store/player/state'
import { getTVLyricPalette } from '@/screens/TV/playerLyricStyle'
import { computeWordProgress, type LyricWordToken } from '@/screens/TV/playerWordLyrics'

interface Props {
  lineKey: string
  text: string
  tokens: LyricWordToken[]
  lineStartMs: number
  isPlay: boolean
  playbackRate?: number
  isLight: boolean
  fontSize: number
  lineHeight: number
  centered?: boolean
  glowColor?: string
}

// ~12.5fps 局部节流刷新：客厅电视距离下扫光依然顺滑，JS 与 Yoga 排版负载减半
const FRAME_INTERVAL_MS = 80

const APPLE_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1)

/**
 * Apple Music / 网易云 TV 极简高质感逐字扫光高亮歌词行（独立 memo 隔离刷新，绝不触发整个播放页重渲染）：
 * - 直接从 playerState / state_event 同步进度锚点，父组件无需订阅 useProgress() 造成整页每秒重渲染；
 * - 严格跟踪真实播放毫秒（不把前奏/元数据提前行强行抬升到 lineStartMs），前奏期间静默等待开唱，绝不每秒闪回；
 * - onLayout 回调按索引缓存 + rAF 合并批量写入宽度，彻底消除切行瞬间的 15 次连续 setState 风暴。
 */
const TVKaraokeLyricLine = ({
  lineKey,
  text,
  tokens,
  lineStartMs,
  isPlay,
  playbackRate = 1,
  isLight,
  fontSize,
  lineHeight,
  centered = false,
  glowColor,
}: Props) => {
  const rate = playbackRate > 0 ? playbackRate : 1
  const initialPlayMs = Math.max(0, playerState.progress.nowPlayTime * 1000)
  const [elapsedMs, setElapsedMs] = useState(() => initialPlayMs - lineStartMs)
  const [tokenWidths, setTokenWidths] = useState<Record<number, number>>({})
  const [rafGeneration, setRafGeneration] = useState(0)

  // 单一权威时钟锚点：记录真实曲目播放毫秒与系统时刻，绝不与 React state 循环覆写
  const anchorRef = useRef({ playTimeMs: initialPlayMs, perfNow: Date.now() })
  const isPlayRef = useRef(isPlay)
  const rateRef = useRef(rate)
  rateRef.current = rate
  const lineStartMsRef = useRef(lineStartMs)
  lineStartMsRef.current = lineStartMs
  const enterAnim = useRef(new Animated.Value(1)).current

  // 合并同帧 onLayout 宽度测量，避免切行时每个字符各自 setState
  const pendingWidthsRef = useRef<Record<number, number> | null>(null)
  const widthFlushRafRef = useRef<number>(0)
  const layoutHandlersRef = useRef<Map<number, (e: LayoutChangeEvent) => void>>(new Map())

  const readCurrentPlayMs = useCallback((now = Date.now()) => {
    if (!isPlayRef.current) return anchorRef.current.playTimeMs
    return anchorRef.current.playTimeMs + (now - anchorRef.current.perfNow) * rateRef.current
  }, [])

  // 切行时重置宽度缓存、播轻盈入场微动效，并拉一次原生毫秒级精确进度校准锚点
  useEffect(() => {
    if (widthFlushRafRef.current) {
      cancelAnimationFrame(widthFlushRafRef.current)
      widthFlushRafRef.current = 0
    }
    pendingWidthsRef.current = null
    setTokenWidths({})
    const now = Date.now()
    const seedMs = Math.max(0, playerState.progress.nowPlayTime * 1000)
    anchorRef.current = { playTimeMs: seedMs, perfNow: now }
    setElapsedMs(seedMs - lineStartMs)
    setRafGeneration(g => g + 1)

    enterAnim.setValue(0)
    const anim = Animated.timing(enterAnim, {
      toValue: 1,
      duration: 360,
      easing: APPLE_EASE_OUT,
      useNativeDriver: true,
    })
    anim.start()

    let alive = true
    void getPosition().then(posSec => {
      if (!alive || !Number.isFinite(posSec)) return
      const exactMs = Math.max(0, posSec * 1000)
      anchorRef.current = { playTimeMs: exactMs, perfNow: Date.now() }
      setElapsedMs(exactMs - lineStartMs)
      setRafGeneration(g => g + 1)
    }).catch(() => { })

    return () => {
      alive = false
      anim.stop()
    }
  }, [enterAnim, lineKey, lineStartMs])

  useEffect(() => () => {
    if (widthFlushRafRef.current) {
      cancelAnimationFrame(widthFlushRafRef.current)
      widthFlushRafRef.current = 0
    }
  }, [])

  // 播放/暂停状态切换：暂停瞬间先把真实进度落盘进 anchorRef，避免暂停或恢复时歌词进度跳变
  useEffect(() => {
    const now = Date.now()
    if (isPlayRef.current !== isPlay) {
      const frozenMs = isPlayRef.current
        ? anchorRef.current.playTimeMs + (now - anchorRef.current.perfNow) * rateRef.current
        : anchorRef.current.playTimeMs
      anchorRef.current = { playTimeMs: frozenMs, perfNow: now }
      setElapsedMs(frozenMs - lineStartMs)
      isPlayRef.current = isPlay
    }
    if (isPlay) {
      setRafGeneration(g => g + 1)
    }
  }, [isPlay, lineStartMs])

  // 直连 playProgressChanged：仅在外部进度拖动 / 明显跳秒（偏差 > 900ms）时重锚并重启 rAF，零父级 prop 传递
  useEffect(() => {
    const handleProgress = (progress: InitState['progress']) => {
      const now = Date.now()
      const estMs = readCurrentPlayMs(now)
      const incomingMs = Math.max(0, progress.nowPlayTime * 1000)
      if (Math.abs(incomingMs - estMs) > 900) {
        anchorRef.current = { playTimeMs: incomingMs, perfNow: now }
        setElapsedMs(incomingMs - lineStartMsRef.current)
        setRafGeneration(g => g + 1)
      }
    }
    global.state_event.on('playProgressChanged', handleProgress)
    return () => {
      global.state_event.off('playProgressChanged', handleProgress)
    }
  }, [readCurrentPlayMs])

  // 播放期间仅在当前行内部运行轻量节流 rAF；停表后再遇拖动/切行会靠 rafGeneration 自动唤醒
  useEffect(() => {
    if (!isPlay || !tokens.length) return
    let rafId = 0
    let lastTick = 0
    const lastToken = tokens[tokens.length - 1]
    const totalLineDur = lastToken ? lastToken.startMs + lastToken.durationMs + 280 : 6000

    const loop = () => {
      const now = Date.now()
      if (now - lastTick >= FRAME_INTERVAL_MS) {
        lastTick = now
        const curPlayMs = anchorRef.current.playTimeMs + (now - anchorRef.current.perfNow) * rateRef.current
        const nextElapsed = curPlayMs - lineStartMs
        setElapsedMs(nextElapsed)
        if (nextElapsed >= totalLineDur) return
      }
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(rafId) }
  }, [isPlay, lineKey, lineStartMs, rafGeneration, tokens])

  const getTokenLayoutHandler = useCallback((idx: number) => {
    const cached = layoutHandlersRef.current.get(idx)
    if (cached) return cached
    const handler = (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width
      if (w <= 0) return
      if (!pendingWidthsRef.current) pendingWidthsRef.current = {}
      pendingWidthsRef.current[idx] = w
      if (!widthFlushRafRef.current) {
        widthFlushRafRef.current = requestAnimationFrame(() => {
          widthFlushRafRef.current = 0
          const batch = pendingWidthsRef.current
          pendingWidthsRef.current = null
          if (!batch) return
          setTokenWidths(prev => {
            let changed = false
            for (const key in batch) {
              const k = Number(key)
              if (Math.abs((prev[k] ?? 0) - batch[k]) > 0.5) {
                changed = true
                break
              }
            }
            return changed ? { ...prev, ...batch } : prev
          })
        })
      }
    }
    layoutHandlersRef.current.set(idx, handler)
    return handler
  }, [])

  // 整列上推位移已由外层 TVLyricStage 统一驱动；本行专注做通透聚焦淡入（全屏居中额外叠加轻盈缩放绽放）
  const { enterOpacity, enterScale } = useMemo(() => ({
    enterOpacity: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] }),
    enterScale: enterAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }),
  }), [enterAnim])
  const enterTransform = centered ? [{ scale: enterScale }] : undefined

  const palette = getTVLyricPalette(isLight)
  const baseTextStyle: TextStyle = {
    fontSize,
    lineHeight,
    fontWeight: '700',
    letterSpacing: 0.4,
    includeFontPadding: false,
  }
  const unsungColor = palette.unsungText
  const sungColor = palette.activeText
  const sungShadowStyle: TextStyle = {
    textShadowColor: glowColor ?? palette.fallbackGlow,
    textShadowRadius: centered ? palette.fullscreenGlowRadius : palette.splitGlowRadius,
    textShadowOffset: { width: 0, height: palette.glowOffsetY },
  }

  if (!tokens.length) {
    return (
      <Animated.View style={{ opacity: enterOpacity, transform: enterTransform }}>
        <Text
          style={[baseTextStyle, sungShadowStyle, { color: sungColor, textAlign: centered ? 'center' : 'left' }]}
          numberOfLines={2}
        >
          {text}
        </Text>
      </Animated.View>
    )
  }

  const progresses = computeWordProgress(tokens, elapsedMs)
  const maxWrapHeight = Math.ceil(lineHeight * 2 + 12)

  return (
    <Animated.View
      style={[
        styles.wrap,
        centered ? styles.wrapCentered : null,
        { maxHeight: maxWrapHeight, opacity: enterOpacity, transform: enterTransform },
      ]}
    >
      {tokens.map((token, idx) => {
        const p = progresses[idx] ?? 0
        const measuredW = tokenWidths[idx] ?? 0
        const onLayout = getTokenLayoutHandler(idx)

        if (p <= 0) {
          return (
            <View key={`${lineKey}_${idx}`} onLayout={onLayout}>
              <Text style={[baseTextStyle, { color: unsungColor }]} numberOfLines={1}>
                {token.text}
              </Text>
            </View>
          )
        }
        if (p >= 1) {
          return (
            <View key={`${lineKey}_${idx}`} onLayout={onLayout}>
              <Text style={[baseTextStyle, sungShadowStyle, { color: sungColor }]} numberOfLines={1}>
                {token.text}
              </Text>
            </View>
          )
        }
        const floatY = -Math.round(Math.sin(p * Math.PI) * 2.0 * 10) / 10
        const clipWidth = measuredW > 0 ? Math.max(1, measuredW * p) : 0
        return (
          <View
            key={`${lineKey}_${idx}`}
            style={[styles.tokenBox, { transform: [{ translateY: floatY }] }]}
            onLayout={onLayout}
          >
            <Text style={[baseTextStyle, { color: unsungColor }]} numberOfLines={1}>
              {token.text}
            </Text>
            {clipWidth > 0 ? (
              <View pointerEvents="none" style={[styles.revealMask, { width: clipWidth }]}>
                <Text
                  style={[baseTextStyle, { color: sungColor, width: measuredW + 4 }]}
                  numberOfLines={1}
                  ellipsizeMode="clip"
                >
                  {token.text}
                </Text>
              </View>
            ) : null}
          </View>
        )
      })}
    </Animated.View>
  )
}

const styles: Record<string, ViewStyle> = {
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    overflow: 'hidden',
    paddingTop: 3,
    marginTop: -3,
  },
  wrapCentered: {
    justifyContent: 'center',
  },
  tokenBox: {
    position: 'relative',
  },
  revealMask: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
}

export default memo(TVKaraokeLyricLine)
