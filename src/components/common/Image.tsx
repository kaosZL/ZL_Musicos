import { useTheme } from '@/store/theme/hook'
import { useTVTheme } from '@/theme/tvTheme'
import { getCachedIsTV } from '@/utils/tvMode'
import { optimizeTVCoverUrl } from '@/utils/tvImageUrl'
import { BorderRadius } from '@/theme'
import { createStyle } from '@/utils/tools'
import { type ComponentProps, type ReactNode, memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, View, type ViewProps, StyleSheet, Image as FastImage } from 'react-native'
import Text from './Text'
import { useLayout } from '@/utils/hooks'

export interface ImageProps extends ViewProps {
  style: ComponentProps<typeof FastImage>['style']
  url?: string | number | null
  cache?: boolean
  resizeMode?: ComponentProps<typeof FastImage>['resizeMode']
  onError?: (url: string | number) => void
  /** 图片为空或加载失败时优先展示的自定义兜底视图（供 TV 卡片与封面替代默认占位图） */
  fallback?: ReactNode
  /** TV 端优先解码/请求的目标像素边长（默认 300px；头像/迷你图传 120~150，播放大封面传 600） */
  preferredSize?: number
}


export const defaultHeaders = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/69.0.3497.100 Safari/537.36',
}

const TVEmptyPic = memo(({ style, nativeID }: { style: ImageProps['style'], nativeID: ImageProps['nativeID'] }) => {
  const palette = useTVTheme()
  const { onLayout, width } = useLayout()
  const glyphSize = Math.max(18, Math.round(width * 0.34))

  return (
    <View
      style={StyleSheet.compose(
        {
          ...styles.emptyPic,
          backgroundColor: palette.isLight ? '#E8EEF7' : '#161D2E',
        },
        style,
      )}
      onLayout={onLayout}
      nativeID={nativeID}
    >
      <Text size={glyphSize} color={palette.isLight ? 'rgba(15,23,42,0.34)' : 'rgba(245,247,250,0.38)'}>♪</Text>
    </View>
  )
})

const MobileEmptyPic = memo(({ style, nativeID }: { style: ImageProps['style'], nativeID: ImageProps['nativeID'] }) => {
  const theme = useTheme()
  const { onLayout, width } = useLayout()
  const size = width * 0.36

  return (
    <View style={StyleSheet.compose({ ...styles.emptyPic, backgroundColor: theme['c-primary-light-900-alpha-200'], gap: size * 0.1 }, style)} onLayout={onLayout} nativeID={nativeID}>
      <Text size={size} color={theme['c-primary-light-400-alpha-200']}>L</Text>
      <Text size={size} color={theme['c-primary-light-400-alpha-200']} style={styles.text}>X</Text>
    </View>
  )
})

const EmptyPic = memo(({ style, nativeID }: { style: ImageProps['style'], nativeID: ImageProps['nativeID'] }) => (
  getCachedIsTV()
    ? <TVEmptyPic style={style} nativeID={nativeID} />
    : <MobileEmptyPic style={style} nativeID={nativeID} />
))

const Image = memo(({ url, cache, resizeMode = 'cover', style, onError, nativeID, fallback, preferredSize = 300 }: ImageProps) => {
  const [isError, setError] = useState(false)
  const handleError = useCallback(() => {
    setError(true)
    if (url != null) onError?.(url)
  }, [onError, url])
  useEffect(() => {
    setError(false)
  }, [url])
  const uri = useMemo(() => {
    if (typeof url == 'number') return FastImage.resolveAssetSource(url).uri
    if (!url) return null
    if (url.startsWith('/')) return 'file://' + url
    return getCachedIsTV() ? (optimizeTVCoverUrl(url, preferredSize) ?? url) : url
  }, [preferredSize, url])
  const source = useMemo(() => {
    if (!uri) return null
    return {
      uri,
      headers: defaultHeaders,
      cache: cache === false ? 'reload' as const : 'force-cache' as const,
    }
  }, [cache, uri])
  const showDefault = !source || isError
  if (showDefault) {
    if (fallback !== undefined) return <>{fallback}</>
    return <EmptyPic style={style} nativeID={nativeID} />
  }
  return (
    <FastImage
      style={style}
      source={source}
      onError={handleError}
      resizeMode={resizeMode}
      // Android 关键优化：RN 0.73 默认 resizeMethod="auto" 对 http/https 永不降采样，
      // 显式 resize 让 Fresco 按控件尺寸解码 + fadeDuration=0 省掉每张图 300ms alpha 动画
      resizeMethod={Platform.OS === 'android' ? 'resize' : 'auto'}
      fadeDuration={Platform.OS === 'android' ? 0 : undefined}
      nativeID={nativeID}
    />
  )
}, (prevProps, nextProps) => {
  return prevProps.url == nextProps.url &&
    prevProps.style == nextProps.style &&
    prevProps.nativeID == nextProps.nativeID &&
    prevProps.preferredSize == nextProps.preferredSize &&
    prevProps.fallback === nextProps.fallback
})

export const getSize = (uri: string, success: (width: number, height: number) => void, failure?: (error: any) => void) => {
  FastImage.getSize(uri, success, failure)
}
export const clearMemoryCache = async() => {
  // return Promise.all([FastImage.clearMemoryCache(), FastImage.clearDiskCache()])
}
export default Image

const styles = createStyle({
  emptyPic: {
    borderRadius: BorderRadius.normal,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    paddingLeft: 2,
  },
})
