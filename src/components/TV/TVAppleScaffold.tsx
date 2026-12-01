import { memo, type PropsWithChildren } from 'react'
import { ImageBackground, View, type ViewStyle } from 'react-native'
import { defaultHeaders } from '@/components/common/Image'
import { tvColors, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { useTVScale } from './useTVScale'
import { TVDialogHost } from './TVDialog'
import TVFadeOverlay from './TVFadeOverlay'

interface Props {
  image?: string | null
  immersive?: boolean
  themeMode?: 'dark' | 'light'
  style?: ViewStyle | ViewStyle[]
  contentStyle?: ViewStyle | ViewStyle[]
}

const TVAppleScaffold = ({ image, immersive, themeMode, style, contentStyle, children }: PropsWithChildren<Props>) => {
  const { isUhd, s } = useTVScale()
  const palette = useTVTheme()
  const isLight = themeMode ? themeMode === 'light' : palette.isLight
  const ambientInset = isUhd ? s(78) : s(150)
  const blurRadius = isUhd ? (immersive ? 32 : 26) : (immersive ? 58 : 48)

  return (
    <View style={[styles.root, isLight ? styles.rootLight : null, style]}>
      {image ? (
        <ImageBackground
          source={{ uri: image, headers: defaultHeaders }}
          blurRadius={blurRadius}
          resizeMode="cover"
          style={[
            styles.ambientImage,
            { left: -ambientInset, right: -ambientInset, top: -ambientInset, bottom: -ambientInset },
            immersive ? styles.immersiveAmbientImage : null,
            isLight ? styles.lightAmbientImage : null,
          ]}
        >
          <View style={[styles.ambientScrim, immersive ? styles.immersiveAmbientScrim : null, isLight ? styles.lightAmbientScrim : null]} />
        </ImageBackground>
      ) : null}
      {isLight ? (
        <View style={styles.lightBaseWash} />
      ) : (
        <>
          <View style={[styles.baseWash, image ? styles.imageBaseWash : null, immersive && image ? styles.immersiveBaseWash : null]} />
          <View style={[styles.softWash, image ? styles.imageSoftWash : null]} />
          <View style={[styles.vignette, image ? styles.imageVignette : null, immersive && image ? styles.immersiveVignette : null]} />
          <TVFadeOverlay height={s(180)} peak={0.36} direction="down" />
          <TVFadeOverlay height={immersive ? s(310) : s(260)} peak={immersive ? 0.46 : 0.44} direction="up" />
        </>
      )}
      <View collapsable={false} style={[styles.content, contentStyle]}>{children}</View>
      <TVDialogHost />
    </View>
  )
}

const styles: Record<string, ViewStyle> = {
  root: {
    flex: 1,
    backgroundColor: tvColors.bgDeep,
  },
  rootLight: {
    backgroundColor: '#F5F6FA',
  },
  lightAmbientImage: {
    opacity: 0.16,
  },
  lightAmbientScrim: {
    backgroundColor: 'rgba(245,246,250,0.78)',
  },
  lightBaseWash: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(245,246,250,0.72)',
  },
  ambientImage: {
    position: 'absolute',
    opacity: 0.68,
  },
  immersiveAmbientImage: {
    opacity: 0.66,
  },
  ambientScrim: {
    flex: 1,
    backgroundColor: 'rgba(4,5,10,0.54)',
  },
  immersiveAmbientScrim: {
    backgroundColor: 'rgba(4,5,10,0.58)',
  },
  baseWash: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(6,7,12,0.92)',
  },
  imageBaseWash: {
    backgroundColor: 'rgba(5,6,10,0.46)',
  },
  immersiveBaseWash: {
    backgroundColor: 'rgba(5,6,10,0.34)',
  },
  softWash: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.018)',
  },
  imageSoftWash: {
    backgroundColor: 'rgba(255,255,255,0.032)',
  },
  vignette: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(1,2,5,0.44)',
  },
  imageVignette: {
    backgroundColor: 'rgba(1,2,5,0.25)',
  },
  immersiveVignette: {
    backgroundColor: 'rgba(1,2,5,0.24)',
  },
  content: {
    flex: 1,
    paddingHorizontal: tvTokens.pagePadX,
    paddingVertical: tvTokens.pagePadY,
  },
}

export default memo(TVAppleScaffold)
