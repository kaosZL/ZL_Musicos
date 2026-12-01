import { memo, type PropsWithChildren } from 'react'
import { ScrollView, View, type TextStyle, type ViewStyle } from 'react-native'
import TVText from './TVText'
import { tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props {
  title: string
  subtitle?: string
  horizontal?: boolean
  style?: ViewStyle | ViewStyle[]
  contentStyle?: ViewStyle | ViewStyle[]
}

const TVShelf = ({ title, subtitle, horizontal = true, style, contentStyle, children }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  return (
    <View style={[styles.root, style]}>
      <View style={styles.header}>
        <TVText variant="sectionTitle">{title}</TVText>
        {subtitle ? <TVText variant="caption" color={palette.dimText}>{subtitle}</TVText> : null}
      </View>
      {horizontal ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, contentStyle]}>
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
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: tvSize(14),
  },
  row: {
    gap: tvSize(18),
    paddingRight: tvSize(48),
    paddingBottom: tvSize(10),
  },
}

export default memo(TVShelf)
