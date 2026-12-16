import { memo, useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, Text, View, type TextStyle, type ViewStyle } from 'react-native'
import TVKaraokeLyricLine from '@/components/TV/TVKaraokeLyricLine'
import type { DisplayLyricRow } from '@/screens/TV/playerLyrics'
import {
  computeLyricScrollTransition,
  getTVLyricPalette,
  resolveTVLyricRowPresentation,
} from '@/screens/TV/playerLyricStyle'
import type { LyricWordToken } from '@/screens/TV/playerWordLyrics'

export interface TVLyricStageMetrics {
  activeFontSize: number
  activeLineHeight: number
  nearFontSize: number
  nearLineHeight: number
  farFontSize: number
  farLineHeight: number
  translationFontSize: number
  translationLineHeight: number
  rowGap?: number
  activeRowMarginV?: number
  inactiveRowMarginV?: number
  paddingRight?: number
  paddingVertical?: number
  translationMarginTop: number
}

interface Props {
  mode: 'split' | 'fullscreen'
  trackId: string
  rows: readonly DisplayLyricRow[]
  activeWordTokens: LyricWordToken[]
  enableKaraoke: boolean
  /** 流畅模式关闭逐字扫光与文字柔光阴影，仅保留 GPU 原生整列上滑推进，极致省 CPU/GPU */
  smoothMode?: boolean
  isPlay: boolean
  playbackRate: number
  isLight: boolean
  glowColor: string
  metrics: TVLyricStageMetrics
}

const GLIDE_DURATION_MS = 420
const TRACK_FADE_DURATION_MS = 300
const PLAIN_ACTIVE_BLOOM_MS = 360
const APPLE_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1)

/**
 * Apple Music / 网易云 TV 极简高质感歌词舞台（半屏 + 全屏共用）：
 * - 原生 GPU 驱动（useNativeDriver: true）整列平滑上推滚动，零 JS 帧开销；
 * - 单层精确透明度阶梯 + 区分已唱/未唱阅读方向 + 700/600/500 精致字重层次；
 * - 逐字与纯逐行模式统一享受封面流光柔晕与同色系柔白/深灰翻译行。
 */
const TVLyricStage = ({
  mode,
  trackId,
  rows,
  activeWordTokens,
  enableKaraoke,
  smoothMode = false,
  isPlay,
  playbackRate,
  isLight,
  glowColor,
  metrics,
}: Props) => {
  const isFullscreen = mode === 'fullscreen'
  const palette = getTVLyricPalette(isLight)
  const activeRow = rows.find(row => row.active) ?? null
  const activeKey = activeRow?.key ?? ''
  const activeSourceIndex = activeRow ? activeRow.sourceIndex : -1

  const scrollY = useRef(new Animated.Value(0)).current
  const stageOpacity = useRef(new Animated.Value(1)).current
  const plainActiveAnim = useRef(new Animated.Value(1)).current

  const prevRef = useRef({
    trackId,
    activeIndex: activeSourceIndex,
    activeKey,
  })
  const runningGlideRef = useRef<Animated.CompositeAnimation | null>(null)
  const runningFadeRef = useRef<Animated.CompositeAnimation | null>(null)
  const runningPlainRef = useRef<Animated.CompositeAnimation | null>(null)

  const rowStepPx = isFullscreen
    ? metrics.nearLineHeight + (metrics.rowGap ?? 18)
    : metrics.nearLineHeight + (metrics.inactiveRowMarginV ?? 4) * 2

  useEffect(() => {
    const prev = prevRef.current
    const transition = computeLyricScrollTransition({
      prevTrackId: prev.trackId,
      nextTrackId: trackId,
      prevActiveIndex: prev.activeIndex,
      nextActiveIndex: activeSourceIndex,
      prevActiveKey: prev.activeKey,
      nextActiveKey: activeKey,
      rowStepPx,
    })
    prevRef.current = {
      trackId,
      activeIndex: activeSourceIndex,
      activeKey,
    }

    if (transition.isTrackChange) {
      runningGlideRef.current?.stop()
      runningFadeRef.current?.stop()
      scrollY.setValue(0)
      stageOpacity.setValue(0.42)
      const fade = Animated.timing(stageOpacity, {
        toValue: 1,
        duration: TRACK_FADE_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      })
      runningFadeRef.current = fade
      fade.start()
      return
    }

    if (transition.shouldGlide) {
      runningGlideRef.current?.stop()
      scrollY.setValue(transition.initialOffsetY)
      const glide = Animated.timing(scrollY, {
        toValue: 0,
        duration: GLIDE_DURATION_MS,
        easing: APPLE_EASE_OUT,
        useNativeDriver: true,
      })
      runningGlideRef.current = glide
      glide.start()

      // 纯逐行高亮与逐字模式同步做轻盈聚焦绽放
      runningPlainRef.current?.stop()
      plainActiveAnim.setValue(0)
      const bloom = Animated.timing(plainActiveAnim, {
        toValue: 1,
        duration: PLAIN_ACTIVE_BLOOM_MS,
        easing: APPLE_EASE_OUT,
        useNativeDriver: true,
      })
      runningPlainRef.current = bloom
      bloom.start()
    }
  }, [activeKey, activeSourceIndex, plainActiveAnim, rowStepPx, scrollY, stageOpacity, trackId])

  useEffect(() => () => {
    runningGlideRef.current?.stop()
    runningFadeRef.current?.stop()
    runningPlainRef.current?.stop()
  }, [])

  const { plainActiveOpacity, plainActiveScale } = useMemo(() => ({
    plainActiveOpacity: plainActiveAnim.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] }),
    plainActiveScale: plainActiveAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }),
  }), [plainActiveAnim])
  const activeShadowStyle: TextStyle | null = smoothMode
    ? null
    : {
        textShadowColor: glowColor || palette.fallbackGlow,
        textShadowRadius: isFullscreen ? palette.fullscreenGlowRadius : palette.splitGlowRadius,
        textShadowOffset: { width: 0, height: palette.glowOffsetY },
      }

  return (
    <View pointerEvents="none" style={styles.viewport}>
      <Animated.View
        style={[
          styles.column,
          isFullscreen
            ? {
                gap: metrics.rowGap ?? 18,
                paddingVertical: metrics.paddingVertical ?? 0,
                alignItems: 'center',
              }
            : {
                paddingRight: metrics.paddingRight ?? 0,
                alignItems: 'stretch',
              },
          {
            opacity: stageOpacity,
            transform: [{ translateY: scrollY }],
          },
        ]}
      >
        {rows.map(item => {
          const presentation = resolveTVLyricRowPresentation({
            isLight,
            active: item.active,
            distance: item.distance,
            relativeOffset: item.relativeOffset,
          })
          const itemTimeMs = item.timeMs
          const useKaraoke = !smoothMode && enableKaraoke && item.active && activeWordTokens.length > 0 && typeof itemTimeMs === 'number'

          const fontSize = item.active
            ? metrics.activeFontSize
            : item.distance > 1
              ? metrics.farFontSize
              : metrics.nearFontSize
          const lineHeight = item.active
            ? metrics.activeLineHeight
            : item.distance > 1
              ? metrics.farLineHeight
              : metrics.nearLineHeight

          const rowStyle: ViewStyle = isFullscreen
            ? (item.active ? styles.fsRowActive : styles.fsRowInactive)
            : {
                marginVertical: item.active
                  ? (metrics.activeRowMarginV ?? 11)
                  : (metrics.inactiveRowMarginV ?? 4),
              }

          const translationStyle: TextStyle = {
            marginTop: metrics.translationMarginTop,
            fontSize: metrics.translationFontSize,
            lineHeight: metrics.translationLineHeight,
            fontWeight: '500',
            letterSpacing: 0.2,
            color: palette.translationText,
            textAlign: isFullscreen ? 'center' : 'left',
            includeFontPadding: false,
          }

          return (
            <View key={item.key} style={rowStyle}>
              {useKaraoke && typeof itemTimeMs === 'number' ? (
                <TVKaraokeLyricLine
                  lineKey={isFullscreen ? `fs_${item.key}` : item.key}
                  text={item.text}
                  tokens={activeWordTokens}
                  lineStartMs={itemTimeMs}
                  isPlay={isPlay}
                  playbackRate={playbackRate}
                  isLight={isLight}
                  fontSize={metrics.activeFontSize}
                  lineHeight={metrics.activeLineHeight}
                  centered={isFullscreen}
                  glowColor={glowColor}
                />
              ) : item.active ? (
                <Animated.View
                  style={{
                    opacity: plainActiveOpacity,
                    transform: isFullscreen ? [{ scale: plainActiveScale }] : undefined,
                  }}
                >
                  <Text
                    style={[
                      {
                        fontSize,
                        lineHeight,
                        fontWeight: presentation.fontWeight,
                        letterSpacing: presentation.letterSpacing,
                        color: presentation.color,
                        textAlign: isFullscreen ? 'center' : 'left',
                        includeFontPadding: false,
                      },
                      activeShadowStyle,
                    ]}
                    numberOfLines={2}
                  >
                    {item.text}
                  </Text>
                </Animated.View>
              ) : (
                <Text
                  style={{
                    fontSize,
                    lineHeight,
                    fontWeight: presentation.fontWeight,
                    letterSpacing: presentation.letterSpacing,
                    color: presentation.color,
                    textAlign: isFullscreen ? 'center' : 'left',
                    includeFontPadding: false,
                  }}
                  numberOfLines={2}
                >
                  {item.text}
                </Text>
              )}
              {item.active && item.translation ? (
                <Text style={translationStyle} numberOfLines={isFullscreen ? 2 : 1}>
                  {item.translation}
                </Text>
              ) : null}
            </View>
          )
        })}
      </Animated.View>
    </View>
  )
}

const styles: Record<string, ViewStyle> = {
  viewport: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  column: {
    flexGrow: 0,
    justifyContent: 'center',
  },
  fsRowActive: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  fsRowInactive: {
    width: '100%',
    alignItems: 'center',
  },
}

export default memo(TVLyricStage)
