import { memo, type PropsWithChildren } from 'react'
import { ImageBackground, View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import Image, { defaultHeaders } from '@/components/common/Image'
import TVText from './TVText'
import TVEqualizerBars from './TVEqualizerBars'
import { useTVScale } from './useTVScale'
import { tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props {
  kicker?: string
  title: string
  subtitle?: string
  image?: string | null
  /** 正在播放态：展示微动音波与底部实时进度细线 */
  isPlaying?: boolean
  progressPercent?: number
  style?: ViewStyle | ViewStyle[]
}

const TVHeroShelf = ({ kicker, title, subtitle, image, isPlaying = false, progressPercent, style, children }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  const { isUhd } = useTVScale()
  const showProgress = typeof progressPercent === 'number' && Number.isFinite(progressPercent)
  const clampedProgress = showProgress ? Math.max(0, Math.min(progressPercent, 100)) : 0
  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: palette.glass,
          borderColor: palette.isLight ? 'rgba(255,255,255,0.82)' : palette.border,
        },
        style,
      ]}
    >
      {/* 歌曲封面磨砂沉浸底色：深色与浅色模式共享实时封面漫射质感，修复浅色模式卡片死白无沉浸感的问题 */}
      {image ? (
        <ImageBackground
          source={{ uri: image, headers: defaultHeaders }}
          blurRadius={isUhd ? 22 : 36}
          resizeMode="cover"
          style={[styles.ambientBg, palette.isLight ? styles.ambientBgLight : styles.ambientBgDark]}
        >
          <View
            pointerEvents="none"
            style={[styles.ambientVeil, palette.isLight ? styles.ambientVeilLight : styles.ambientVeilDark]}
          />
        </ImageBackground>
      ) : null}
      <View style={styles.copy}>
        {kicker ? (
          <View style={styles.kickerRow}>
            {showProgress ? (
              <TVEqualizerBars playing={isPlaying} color={palette.accent} height={tvSize(13)} />
            ) : null}
            <TVText variant="caption" color={palette.accentText} style={styles.kicker}>{kicker}</TVText>
          </View>
        ) : null}
        <TVText variant="pageTitle" style={styles.title} numberOfLines={2}>{title}</TVText>
        {subtitle ? <TVText variant="body" color={palette.subtext} style={styles.subtitle} numberOfLines={2}>{subtitle}</TVText> : null}
        <View style={styles.actions}>{children}</View>
      </View>
      <View style={[styles.coverWrap, { backgroundColor: palette.coverSurface, borderColor: palette.isLight ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.16)' }]}>
        {image ? <Image url={image} resizeMode="cover" style={styles.cover as ImageStyle} /> : <TVText variant="pageTitle" color={palette.accentText} style={styles.placeholder}>♪</TVText>}
      </View>
      {showProgress ? (
        <View
          pointerEvents="none"
          style={[
            styles.progressTrack,
            { backgroundColor: palette.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.10)' },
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
  ambientBg: {
    position: 'absolute',
    left: -tvSize(36),
    right: -tvSize(36),
    top: -tvSize(36),
    bottom: -tvSize(36),
  },
  ambientBgLight: {
    opacity: 0.58,
  },
  ambientBgDark: {
    opacity: 0.42,
  },
  ambientVeil: {
    flex: 1,
  },
  ambientVeilLight: {
    backgroundColor: 'rgba(255,255,255,0.62)',
  },
  ambientVeilDark: {
    backgroundColor: 'rgba(8,11,22,0.50)',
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
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  cover: {
    width: '100%',
    height: '100%',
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
