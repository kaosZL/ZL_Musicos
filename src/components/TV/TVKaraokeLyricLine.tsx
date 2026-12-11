import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Animated, Easing, Text, View, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native'
import { getPosition } from '@/plugins/player'
import { getTVLyricPalette } from '@/screens/TV/playerLyricStyle'
import { computeWordProgress, type LyricWordToken } from '@/screens/TV/playerWordLyrics'

interface Props {
  lineKey: string
  text: string
  tokens: LyricWordToken[]
  lineStartMs: number
  nowPlayTimeSec: number
  isPlay: boolean
  playbackRate?: number
  isLight: boolean
  fontSize: number
  lineHeight: number
  centered?: boolean
  glowColor?: string
}

const FRAME_INTERVAL_MS = 40 // ~25fps 局部刷新，仅重绘当前高亮这一行歌词

const APPLE_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1)

/**
 * Apple Music / 网易云 TV 极简高质感逐字扫光高亮歌词行（独立 memo 隔离刷新，绝不触发整个播放页重渲染）：
 * - 严格跟踪真实播放毫秒（不把前奏/元数据提前行强行抬升到 lineStartMs），前奏期间静默等待开唱，绝不每秒闪回；
 * - 支持中途进页、切全屏、暂停保位与向后拖动进度条重跑扫光；
 * - 700 Crisp Bold 字重避开安卓 TV 900 伪加粗发胖，96% 柔白 / 深靛墨黑 + 封面流光柔晕 + 轻盈微浮。
 */
const TVKaraokeLyricLine = ({
  lineKey,
  text,
  tokens,
  lineStartMs,
  nowPlayTimeSec,
  isPlay,
  playbackRate = 1,
  isLight,
  fontSize,
  lineHeight,
  centered = false,
  glowColor,
}: Props) => {
  const rate = playbackRate > 0 ? playbackRate : 1
  const initialPlayMs = Math.max(0, nowPlayTimeSec * 1000)
  const [elapsedMs, setElapsedMs] = useState(() => initialPlayMs - lineStartMs)
  const [tokenWidths, setTokenWidths] = useState<Record<number, number>>({})
  const [rafGeneration, setRafGeneration] = useState(0)

  // 单一权威时钟锚点：记录真实曲目播放毫秒与系统时刻，绝不与 React state 循环覆写
  const anchorRef = useRef({ playTimeMs: initialPlayMs, perfNow: Date.now() })
  const isPlayRef = useRef(isPlay)
  const rateRef = useRef(rate)
  rateRef.current = rate
  const enterAnim = useRef(new Animated.Value(1)).current

  const readCurrentPlayMs = useCallback((now = Date.now()) => {
    if (!isPlayRef.current) return anchorRef.current.playTimeMs
    return anchorRef.current.playTimeMs + (now - anchorRef.current.perfNow) * rateRef.current
  }, [])

  // 切行时重置宽度缓存、播轻盈入场微动效，并拉一次原生毫秒级精确进度校准锚点
  useEffect(() => {
    setTokenWidths({})
    const now = Date.now()
    const seedMs = Math.max(0, nowPlayTimeSec * 1000)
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
    // 仅在歌词行变化时重校准（nowPlayTimeSec 校偏交由下方独立 effect 处理）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey, lineStartMs])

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

  // 外部进度拖动 / 明显跳秒（真实时钟与上报进度偏差 > 900ms）时同步重锚并重启 rAF（修复向后拖动冻结）
  useEffect(() => {
    const now = Date.now()
    const estMs = readCurrentPlayMs(now)
    const incomingMs = Math.max(0, nowPlayTimeSec * 1000)
    if (Math.abs(incomingMs - estMs) > 900) {
      anchorRef.current = { playTimeMs: incomingMs, perfNow: now }
      setElapsedMs(incomingMs - lineStartMs)
      setRafGeneration(g => g + 1)
    }
  }, [lineStartMs, nowPlayTimeSec, readCurrentPlayMs])

  // 播放期间仅在当前行内部运行轻量 25fps rAF；停表后再遇拖动/切行会靠 rafGeneration 自动唤醒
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

  const handleTokenLayout = useCallback((idx: number) => (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width
    if (w <= 0) return
    setTokenWidths(prev => (Math.abs((prev[idx] ?? 0) - w) > 0.5 ? { ...prev, [idx]: w } : prev))
  }, [])

  // 整列上推位移已由外层 TVLyricStage 统一驱动；本行专注做通透聚焦淡入（全屏居中额外叠加轻盈缩放绽放）
  const enterOpacity = enterAnim.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] })
  const enterScale = enterAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] })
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
        const onLayout = handleTokenLayout(idx)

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
        const floatY = -Math.round(Math.sin(p * Math.PI) * 2.2 * 10) / 10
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
                  style={[baseTextStyle, sungShadowStyle, { color: sungColor, width: measuredW + 4 }]}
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
