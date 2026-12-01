import { memo, type PropsWithChildren } from 'react'
import { View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import TVText from './TVText'
import { tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props {
  kicker?: string
  title: string
  subtitle?: string
  image?: string | null
  style?: ViewStyle | ViewStyle[]
}

const TVHeroShelf = ({ kicker, title, subtitle, image, style, children }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  return (
    <View style={[styles.root, { backgroundColor: palette.glass, borderColor: palette.border }, style]}>
      <View style={styles.copy}>
        {kicker ? <TVText variant="caption" color={palette.accentText} style={styles.kicker}>{kicker}</TVText> : null}
        <TVText variant="pageTitle" style={styles.title} numberOfLines={2}>{title}</TVText>
        {subtitle ? <TVText variant="body" color={palette.subtext} style={styles.subtitle} numberOfLines={2}>{subtitle}</TVText> : null}
        <View style={styles.actions}>{children}</View>
      </View>
      <View style={[styles.coverWrap, { backgroundColor: palette.coverSurface }]}>
        {image ? <Image url={image} resizeMode="cover" style={styles.cover as ImageStyle} /> : <TVText variant="pageTitle" color={palette.accentText} style={styles.placeholder}>♪</TVText>}
      </View>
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
  },
  copy: {
    flex: 1,
    justifyContent: 'center',
    paddingRight: tvSize(30),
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
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    fontSize: tvFont(110),
  },
}

export default memo(TVHeroShelf)
