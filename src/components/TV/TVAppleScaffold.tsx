import { memo, useMemo, type PropsWithChildren } from 'react'
import { ImageBackground, Platform, View, type ViewStyle } from 'react-native'
import { defaultHeaders } from '@/components/common/Image'
import { optimizeTVCoverUrl } from '@/utils/tvImageUrl'
import { tvSize, tvTokens } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme } from '@/theme/tvTheme'
import { useTVScale } from './useTVScale'
import { useTVTopSafeInset } from './useTVTopSafeInset'
import { TVDialogHost } from './TVDialog'
import TVFadeOverlay from './TVFadeOverlay'
import { TVOverlayProvider, TVScaffoldOverlayLayer, useTVOverlayStore } from './TVOverlayPortal'
import { TVToastHost } from './TVToast'

interface Props {
  image?: string | null
  immersive?: boolean
  /** 跳过脚手架自带底图与遮罩（供 Player 自绘专属背景，杜绝 5 层无效全屏过绘） */
  bareBackdrop?: boolean
  themeMode?: 'dark' | 'light'
  style?: ViewStyle | ViewStyle[]
  contentStyle?: ViewStyle | ViewStyle[]
}

const TVAppleScaffold = ({ image, immersive, bareBackdrop = false, themeMode, style, contentStyle, children }: PropsWithChildren<Props>) => {
  const { isUhd, s } = useTVScale()
  const { topSafeInset } = useTVTopSafeInset()
  const overlayStore = useTVOverlayStore()
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const isLight = themeMode ? themeMode === 'light' : palette.isLight
  const ambientInset = isUhd ? s(56) : s(96)
  // 标准特效下对已缩小的 160px 小图做轻量 blurRadius（10~14），CPU 模糊开销直降 90%+ 且氛围效果一致；
  // 流畅模式（所有电视默认）彻底关闭全屏 CPU 模糊与多层叠加过绘，仅留单层极净底色
  const blurRadius = isUhd ? 10 : 14
  const ambientSource = useMemo(() => {
    if (bareBackdrop || isSmoothMode || !image) return null
    const downsampled = optimizeTVCoverUrl(image, 160) ?? image
    return { uri: downsampled, headers: defaultHeaders }
  }, [bareBackdrop, image, isSmoothMode])

  return (
    <View style={[styles.root, isLight ? styles.rootLight : styles.rootDark, style]}>
      {!bareBackdrop && ambientSource ? (
        <ImageBackground
          source={ambientSource}
          blurRadius={blurRadius}
          resizeMode="cover"
          resizeMethod={Platform.OS === 'android' ? 'resize' : 'auto'}
          fadeDuration={Platform.OS === 'android' ? 0 : undefined}
          style={[
            styles.ambientImage,
            { left: -ambientInset, right: -ambientInset, top: -ambientInset, bottom: -ambientInset },
            immersive ? styles.immersiveAmbientImage : null,
            isLight ? styles.lightAmbientImage : null,
          ]}
        >
          <View
            style={[
              styles.ambientScrim,
              immersive ? styles.immersiveAmbientScrim : null,
              isLight ? styles.lightAmbientScrim : null,
            ]}
          />
        </ImageBackground>
      ) : null}
      {!bareBackdrop && !isSmoothMode && !isLight ? (
        <>
          <TVFadeOverlay height={s(160)} peak={0.34} direction="down" />
          <TVFadeOverlay height={immersive ? s(260) : s(220)} peak={0.42} direction="up" />
        </>
      ) : null}
      <TVOverlayProvider value={overlayStore}>
        <View
          collapsable={false}
          style={[
            styles.content,
            contentStyle,
            !bareBackdrop && topSafeInset > 0
              ? { paddingTop: Math.max(immersive ? tvSize(22) : tvTokens.pagePadY, topSafeInset + tvSize(14)) }
              : null,
          ]}
        >
          {children}
        </View>
      </TVOverlayProvider>
      <TVScaffoldOverlayLayer store={overlayStore} />
      <TVDialogHost />
      <TVToastHost />
    </View>
  )
}

const styles: Record<string, ViewStyle> = {
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  rootDark: {
    backgroundColor: '#070911',
  },
  rootLight: {
    backgroundColor: '#F2F4F8',
  },
  lightAmbientImage: {
    opacity: 0.44,
  },
  lightAmbientScrim: {
    backgroundColor: 'rgba(244,246,251,0.58)',
  },
  ambientImage: {
    position: 'absolute',
    opacity: 0.56,
  },
  immersiveAmbientImage: {
    opacity: 0.54,
  },
  ambientScrim: {
    flex: 1,
    backgroundColor: 'rgba(6,8,15,0.68)',
  },
  immersiveAmbientScrim: {
    backgroundColor: 'rgba(6,8,15,0.64)',
  },
  content: {
    flex: 1,
    paddingHorizontal: tvTokens.pagePadX,
    paddingVertical: tvTokens.pagePadY,
  },
}

export default memo(TVAppleScaffold)
