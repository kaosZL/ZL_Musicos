import { forwardRef, memo, useMemo, type ComponentProps } from 'react'
import { View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import Focusable from './Focusable'
import TVText from './TVText'
import { tvColors, tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme } from '@/theme/tvTheme'

interface Props extends Omit<ComponentProps<typeof Focusable>, 'children'> {
  title: string
  subtitle?: string
  meta?: string
  /** 封面右下角半透明毛玻璃徽标（如 `♪ 48` 曲目数或播放量） */
  badge?: string
  /** 视觉样式变体：love = 我的收藏专属红心微光渐变首卡 */
  variant?: 'default' | 'love'
  image?: string | null
  size?: 'hero' | 'large' | 'medium' | 'wide'
  /** 可选自定义卡片总宽（含内边距），供网格按容器实宽整行等分铺满，消除右侧留白 */
  cardWidth?: number
  tint?: string
  coverFallback?: 'letter' | 'music'
}

const sizes = {
  hero: { width: tvSize(390), height: tvSize(220) },
  large: { width: tvSize(250), height: tvSize(250) },
  medium: { width: tvSize(210), height: tvSize(210) },
  wide: { width: tvSize(330), height: tvSize(186) },
}

const CARD_PAD = tvSize(8)

const LOVE_BACKDROP_IMAGE_STYLE: ImageStyle = {
  position: 'absolute',
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
  width: '100%',
  height: '100%',
  opacity: 0.28,
}

const TVPosterCard = forwardRef<any, Props>(({
  title,
  subtitle,
  meta,
  badge,
  variant = 'default',
  image,
  size = 'medium',
  cardWidth,
  tint = tvColors.primary,
  coverFallback = 'letter',
  style,
  onTVFocusChange,
  ...props
}, ref) => {
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const baseSize = sizes[size]
  const resolvedCardWidth = cardWidth && cardWidth > CARD_PAD * 2 ? cardWidth : baseSize.width + CARD_PAD * 2
  const artWidth = resolvedCardWidth - CARD_PAD * 2
  const artHeight = cardWidth && cardWidth > CARD_PAD * 2
    ? Math.round(artWidth * (baseSize.height / baseSize.width))
    : baseSize.height
  const artSize = useMemo(() => ({ width: artWidth, height: artHeight }), [artHeight, artWidth])
  const titleInitial = title.slice(0, 1)
  const cardFallbackNode = useMemo(() => (
    coverFallback === 'music'
      ? <TVText style={styles.musicGlyph}>♪</TVText>
      : <TVText variant="pageTitle" style={styles.placeholder}>{titleInitial}</TVText>
  ), [coverFallback, titleInitial])

  return (
    <Focusable
      ref={ref}
      style={[styles.root, { width: resolvedCardWidth }, typeof style === 'function' ? null : style]}
      focusStyle={styles.focus}
      onTVFocusChange={onTVFocusChange}
      {...props}
    >
      {focused => (
        <>
          <View
            style={[
              styles.art,
              variant === 'love' ? styles.artClipped : null,
              artSize,
              { backgroundColor: variant === 'love' ? '#C81E5A' : tint, borderColor: palette.border },
              focused ? [isSmoothMode ? null : styles.artFocused, { borderColor: palette.focusRing }] : null,
            ]}
          >
            {variant === 'love' ? (
              <>
                {image ? <Image url={image} style={LOVE_BACKDROP_IMAGE_STYLE} resizeMode="cover" preferredSize={240} fallback={null} /> : null}
                <View pointerEvents="none" style={styles.loveWash} />
                <View pointerEvents="none" style={styles.loveGlowTopLeft} />
                <View pointerEvents="none" style={styles.loveGlowBottomRight} />
                <View pointerEvents="none" style={styles.loveTag}>
                  <TVText variant="caption" color="#FFFFFF" style={styles.loveTagText}>♥ 精选收藏</TVText>
                </View>
                <View pointerEvents="none" style={styles.loveMedallion}>
                  <TVText style={styles.loveHeartGlyph}>♥</TVText>
                </View>
              </>
            ) : (
              <>
                {image ? (
                  <Image
                    url={image}
                    style={styles.image as ImageStyle}
                    resizeMode="cover"
                    preferredSize={size === 'hero' || size === 'wide' ? 360 : 280}
                    fallback={cardFallbackNode}
                  />
                ) : cardFallbackNode}
                <View pointerEvents="none" style={[styles.artOverlay, { opacity: focused ? 0 : 1 }]} />
              </>
            )}
            {badge ? (
              <View pointerEvents="none" style={styles.cornerBadge}>
                <TVText variant="caption" color="#FFFFFF" style={styles.cornerBadgeText} numberOfLines={1}>
                  {badge}
                </TVText>
              </View>
            ) : null}
            <View pointerEvents="none" style={[styles.artFocusRing, { borderColor: palette.focusRing, opacity: focused ? 1 : 0 }]} />
          </View>
          <TVText
            variant="cardTitle"
            color={focused ? palette.posterTitleFocused : palette.posterTitle}
            style={styles.title}
            numberOfLines={1}
          >
            {title}
          </TVText>
          {subtitle ? (
            <TVText
              variant="caption"
              color={focused ? palette.accentText : palette.subtext}
              style={styles.subtitle}
              numberOfLines={1}
            >
              {subtitle}
            </TVText>
          ) : null}
          {meta ? (
            <TVText
              variant="caption"
              color={focused ? palette.subtext : palette.dimText}
              style={styles.meta}
              numberOfLines={1}
            >
              {meta}
            </TVText>
          ) : null}
        </>
      )}
    </Focusable>
  )
})

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    borderRadius: tvTokens.radiusLg,
    borderWidth: 0,
    padding: CARD_PAD,
  },
  focus: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  art: {
    borderRadius: tvTokens.radiusLg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  artClipped: {
    overflow: 'hidden',
  },
  artFocused: {
    transform: [{ scale: 1.035 }],
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: Math.max(0, tvTokens.radiusLg - 1),
  },
  artOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: Math.max(0, tvTokens.radiusLg - 1),
    backgroundColor: 'rgba(0,0,0,0.14)',
  },
  artFocusRing: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: tvTokens.radiusLg,
    borderWidth: tvSize(3.5),
  },
  placeholder: {
    fontSize: tvFont(74),
    color: 'rgba(255,255,255,0.88)',
  },
  musicGlyph: {
    fontSize: tvFont(56),
    fontWeight: '900',
    color: 'rgba(255,255,255,0.75)',
  },
  loveBackdropImg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0.28,
  },
  loveWash: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(180,22,82,0.52)',
  },
  loveGlowTopLeft: {
    position: 'absolute',
    left: -tvSize(34),
    top: -tvSize(34),
    width: tvSize(148),
    height: tvSize(148),
    borderRadius: tvSize(74),
    backgroundColor: 'rgba(255,142,178,0.42)',
  },
  loveGlowBottomRight: {
    position: 'absolute',
    right: -tvSize(30),
    bottom: -tvSize(30),
    width: tvSize(144),
    height: tvSize(144),
    borderRadius: tvSize(72),
    backgroundColor: 'rgba(84,14,76,0.46)',
  },
  loveTag: {
    position: 'absolute',
    left: tvSize(10),
    top: tvSize(10),
    paddingHorizontal: tvSize(9),
    paddingVertical: tvSize(3),
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.20)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.34)',
  },
  loveTagText: {
    fontSize: tvFont(11),
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  loveMedallion: {
    width: tvSize(72),
    height: tvSize(72),
    borderRadius: tvSize(36),
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loveHeartGlyph: {
    fontSize: tvFont(36),
    fontWeight: '900',
    color: '#FFFFFF',
  },
  cornerBadge: {
    position: 'absolute',
    right: tvSize(8),
    bottom: tvSize(8),
    paddingHorizontal: tvSize(9),
    paddingVertical: tvSize(3),
    borderRadius: 999,
    backgroundColor: 'rgba(8,12,22,0.74)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  cornerBadgeText: {
    fontSize: tvFont(12),
    fontWeight: '800',
  },
  title: {
    marginTop: tvSize(12),
    fontSize: tvFont(20),
  },
  subtitle: {
    marginTop: tvSize(4),
  },
  meta: {
    marginTop: tvSize(3),
  },
}

export default memo(TVPosterCard)
