import { memo, type PropsWithChildren, type ReactNode } from 'react'
import { ScrollView, View, type TextStyle, type ViewStyle } from 'react-native'
import TVText from './TVText'
import { tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props {
  title: string
  subtitle?: string
  headerRight?: ReactNode
  horizontal?: boolean
  style?: ViewStyle | ViewStyle[]
  contentStyle?: ViewStyle | ViewStyle[]
}

const TVShelf = ({ title, subtitle, headerRight, horizontal = true, style, contentStyle, children }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  return (
    <View style={[styles.root, style]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TVText variant="sectionTitle">{title}</TVText>
          {subtitle ? <TVText variant="caption" color={palette.dimText} style={styles.subtitle}>{subtitle}</TVText> : null}
        </View>
        {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
      </View>
      {horizontal ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll} contentContainerStyle={[styles.row, contentStyle]}>
          {children}
        </ScrollView>
      ) : (
        <View style={contentStyle}>{children}</View>
      )}
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    marginTop: tvSize(28),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(12),
    marginBottom: tvSize(14),
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: tvSize(12),
    flexShrink: 1,
  },
  subtitle: {
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
    paddingRight: tvSize(4),
    paddingVertical: tvSize(4),
    flexShrink: 0,
  },
  horizontalScroll: {
    marginHorizontal: -tvSize(12),
  },
  row: {
    gap: tvSize(18),
    paddingLeft: tvSize(12),
    paddingRight: tvSize(48),
    paddingTop: tvSize(6),
    paddingBottom: tvSize(10),
  },
}

export default memo(TVShelf)
