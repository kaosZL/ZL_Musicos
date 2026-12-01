import { memo, type PropsWithChildren } from 'react'
import { Text, type TextProps, type TextStyle } from 'react-native'
import { tvFont, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props extends TextProps {
  variant?: 'brand' | 'pageTitle' | 'sectionTitle' | 'cardTitle' | 'body' | 'caption' | 'meta'
  color?: string
}

const variants: Record<NonNullable<Props['variant']>, TextStyle> = {
  brand: {
    fontSize: tvFont(28),
    fontWeight: '900',
  },
  pageTitle: {
    fontSize: tvTokens.title,
    fontWeight: '900',
  },
  sectionTitle: {
    fontSize: tvTokens.railTitle,
    fontWeight: '800',
  },
  cardTitle: {
    fontSize: tvTokens.cardTitle,
    fontWeight: '800',
  },
  body: {
    fontSize: tvTokens.body,
  },
  caption: {
    fontSize: tvTokens.caption,
  },
  meta: {
    fontSize: tvFont(15),
  },
}

const TVText = ({ variant = 'body', color, style, children, ...props }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  const defaultColor = variant === 'caption' || variant === 'meta' ? palette.subtext : palette.text
  return (
    <Text
      style={[
        variants[variant],
        { color: color ?? defaultColor },
        style,
      ]}
      {...props}
    >
      {children}
    </Text>
  )
}

export default memo(TVText)
