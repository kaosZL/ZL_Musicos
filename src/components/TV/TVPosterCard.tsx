import { forwardRef, memo, useCallback, useState, type ComponentProps } from 'react'
import { View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import Focusable from './Focusable'
import TVText from './TVText'
import { tvColors, tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props extends Omit<ComponentProps<typeof Focusable>, 'children'> {
  title: string
  subtitle?: string
  meta?: string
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

const TVPosterCard = forwardRef<any, Props>(({
  title,
  subtitle,
  meta,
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
  const baseSize = sizes[size]
  const resolvedCardWidth = cardWidth && cardWidth > CARD_PAD * 2 ? cardWidth : baseSize.width + CARD_PAD * 2
  const artWidth = resolvedCardWidth - CARD_PAD * 2
  const artHeight = cardWidth && cardWidth > CARD_PAD * 2
    ? Math.round(artWidth * (baseSize.height / baseSize.width))
    : baseSize.height
  const artSize = { width: artWidth, height: artHeight }

  const [focused, setFocused] = useState(false)
  const handleFocusChange = useCallback((nextFocused: boolean) => {
    setFocused(nextFocused)
    onTVFocusChange?.(nextFocused)
  }, [onTVFocusChange])

  return (
    <Focusable
      ref={ref}
      style={[styles.root, { width: resolvedCardWidth }, typeof style === 'function' ? null : style]}
      focusStyle={styles.focus}
      onTVFocusChange={handleFocusChange}
      {...props}
    >
      <View
        style={[
          styles.art,
          artSize,
          { backgroundColor: tint, borderColor: palette.border },
          focused ? [styles.artFocused, { borderColor: palette.focusRing }] : null,
        ]}
      >
        {image ? <Image url={image} style={styles.image as ImageStyle} resizeMode="cover" /> : null}
        {!focused ? <View style={styles.artOverlay} /> : null}
        {!image
          ? coverFallback === 'music'
            ? <TVText style={styles.musicGlyph}>♪</TVText>
            : <TVText variant="pageTitle" style={styles.placeholder}>{title.slice(0, 1)}</TVText>
          : null}
        {focused ? <View pointerEvents="none" style={[styles.artFocusRing, { borderColor: palette.focusRing }]} /> : null}
      </View>
      <TVText
        variant="cardTitle"
        color={focused ? palette.posterTitleFocused : palette.posterTitle}
        style={[styles.title, focused ? styles.titleFocused : null]}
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
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  artFocused: {
    transform: [{ scale: 1.035 }],
  },
  image: {
    width: '100%',
    height: '100%',
  },
  artOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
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
  title: {
    marginTop: tvSize(12),
    fontSize: tvFont(20),
  },
  titleFocused: {
    fontWeight: '900',
  },
  subtitle: {
    marginTop: tvSize(4),
  },
  meta: {
    marginTop: tvSize(3),
  },
}

export default memo(TVPosterCard)
