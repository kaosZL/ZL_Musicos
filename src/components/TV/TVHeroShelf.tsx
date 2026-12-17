import { memo, useCallback, useState, type PropsWithChildren } from 'react'
import { View, type ImageStyle, type LayoutChangeEvent, type TextStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import TVText from './TVText'
import TVEqualizerBars from './TVEqualizerBars'
import { useProgress } from '@/store/player/hook'
import { tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme } from '@/theme/tvTheme'

interface Props {
  kicker?: string
  title: string
  subtitle?: string
  image?: string | null
  /** 正在播放态：展示微动音波与底部实时进度细线 */
  isPlaying?: boolean
  progressPercent?: number
  /** 独立叶子订阅播放进度（v1.9.34）：避免把 useProgress 放进 TVHome 根节点导致全页每秒重渲染 */
  liveProgress?: boolean
  /** 当宿主处于保活隐藏态时暂停订阅进度，彻底零空转 */
  liveProgressActive?: boolean
  style?: ViewStyle | ViewStyle[]
}

const TVHeroLiveProgressBar = memo(({ active, trackBg, fillBg }: { active: boolean, trackBg: string, fillBg: string }) => {
  const progress = useProgress(active)
  const [trackWidth, setTrackWidth] = useState(0)
  const ratio = Math.max(0, Math.min(progress.progress, 1))
  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width
    if (w > 0) setTrackWidth(prev => (Math.abs(prev - w) > 0.5 ? w : prev))
  }, [])
  return (
    <View pointerEvents="none" onLayout={handleLayout} style={[styles.progressTrack, { backgroundColor: trackBg }]}>
      {trackWidth > 0 ? (
        <View
          style={[
            styles.progressFill,
            {
              width: trackWidth,
              backgroundColor: fillBg,
              transform: [{ translateX: -trackWidth * (1 - ratio) * 0.5 }, { scaleX: ratio }],
            },
          ]}
        />
      ) : null}
    </View>
  )
})

const TVHeroShelf = ({ kicker, title, subtitle, image, isPlaying = false, progressPercent, liveProgress = false, liveProgressActive = true, style, children }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const showStaticProgress = !liveProgress && typeof progressPercent === 'number' && Number.isFinite(progressPercent)
  const showProgressChrome = liveProgress || showStaticProgress
  const clampedProgress = showStaticProgress ? Math.max(0, Math.min(progressPercent, 100)) : 0
  const trackBg = palette.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.10)'

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: palette.isLight ? 'rgba(255,255,255,0.86)' : 'rgba(18,23,36,0.78)',
          borderColor: palette.isLight ? 'rgba(15,23,42,0.09)' : palette.border,
        },
        style,
      ]}
    >
      <View style={styles.copy}>
        {kicker ? (
          <View style={styles.kickerRow}>
            {showProgressChrome ? (
              <TVEqualizerBars playing={isPlaying && liveProgressActive && !isSmoothMode} color={palette.accent} height={tvSize(13)} />
            ) : null}
            <TVText variant="caption" color={palette.accentText} style={styles.kicker}>{kicker}</TVText>
          </View>
        ) : null}
        <TVText variant="pageTitle" style={styles.title} numberOfLines={2}>{title}</TVText>
        {subtitle ? <TVText variant="body" color={palette.subtext} style={styles.subtitle} numberOfLines={2}>{subtitle}</TVText> : null}
        <View style={styles.actions}>{children}</View>
      </View>
      <View style={[styles.coverWrap, { backgroundColor: palette.coverSurface, borderColor: palette.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.16)' }]}>
        {image
          ? <Image url={image} resizeMode="cover" preferredSize={360} style={styles.cover as ImageStyle} />
          : <TVText variant="pageTitle" color={palette.accentText} style={styles.placeholder}>♪</TVText>}
      </View>
      {liveProgress ? (
        <TVHeroLiveProgressBar active={liveProgressActive} trackBg={trackBg} fillBg={palette.accent} />
      ) : showStaticProgress ? (
        <View
          pointerEvents="none"
          style={[
            styles.progressTrack,
            { backgroundColor: trackBg },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              { width: `${clampedProgress}%`, backgroundColor: palette.accent },
            ]}
          />
        </View>
      ) : null}
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle | ImageStyle> = {
  root: {
    minHeight: tvSize(300),
    borderRadius: tvTokens.radiusXl,
    padding: tvSize(32),
    flexDirection: 'row',
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  copy: {
    flex: 1,
    justifyContent: 'center',
    paddingRight: tvSize(30),
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(8),
  },
  kicker: {
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  title: {
    marginTop: tvSize(10),
    fontSize: tvTokens.heroTitle,
    lineHeight: tvFont(66),
  },
  subtitle: {
    marginTop: tvSize(12),
    lineHeight: tvFont(29),
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(14),
    marginTop: tvSize(28),
  },
  coverWrap: {
    width: tvSize(276),
    height: tvSize(276),
    borderRadius: tvSize(36),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  cover: {
    width: '100%',
    height: '100%',
    borderRadius: tvSize(35),
  },
  placeholder: {
    fontSize: tvFont(110),
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
  },
  progressFill: {
    height: '100%',
    borderTopRightRadius: 999,
    borderBottomRightRadius: 999,
  },
}

export default memo(TVHeroShelf)
