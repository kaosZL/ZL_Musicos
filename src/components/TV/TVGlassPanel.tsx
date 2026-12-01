import { memo, type PropsWithChildren } from 'react'
import { View, type ViewStyle } from 'react-native'
import { tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

interface Props {
  style?: ViewStyle | ViewStyle[]
  accent?: boolean
}

const TVGlassPanel = ({ style, accent, children }: PropsWithChildren<Props>) => {
  const palette = useTVTheme()
  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: accent ? palette.glassAccent : palette.glass,
          borderColor: accent ? palette.glassAccentBorder : palette.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

const styles: Record<string, ViewStyle> = {
  root: {
    borderRadius: tvTokens.radiusLg,
    borderWidth: 1,
    overflow: 'hidden',
  },
}

export default memo(TVGlassPanel)
