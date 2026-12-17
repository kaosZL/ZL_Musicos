import { forwardRef, memo, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import { View, type ImageStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import { getPicUrl } from '@/core/music/online'
import { tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import Focusable from './Focusable'
import TVText from './TVText'

interface Props extends Omit<ComponentProps<typeof Focusable>, 'children'> {
  index?: number
  title: string
  subtitle?: string
  meta?: string
  badge?: string
  image?: string | null
  /** 无封面时的兜底图标：letter=首字（默认），icon=音符徽标（榜单等不适合放单字的地方） */
  artFallback?: 'letter' | 'icon'
  active?: boolean
  lazyMusicInfo?: LX.Music.MusicInfoOnline | null
  style?: ViewStyle | ViewStyle[]
}

const pickInitialRowImage = (
  image?: string | null,
  lazyMusicInfo?: LX.Music.MusicInfoOnline | null,
): string | null => {
  if (image !== undefined) return image
  const lazy = lazyMusicInfo as unknown as { meta?: { picUrl?: string | null }, pic?: string | null } | null | undefined
  return lazy?.meta?.picUrl ?? lazy?.pic ?? null
}

const TVMusicRow = forwardRef<any, Props>(({
  index,
  title,
  subtitle,
  meta,
  badge,
  image,
  artFallback = 'letter',
  active,
  lazyMusicInfo,
  style,
  onTVFocusChange,
  ...props
}, ref) => {
  const palette = useTVTheme()
  const showArt = image !== undefined || lazyMusicInfo !== undefined
  // 封面初始值直接用歌曲数据自带的专辑图（v1.9.25·239 实测：播放列表仍首字——队列条目
  // 是拍平形状 .pic，歌单/详情条目是 meta.picUrl，两个都要读）；没有的再走聚焦时的
  // getPicUrl 兜底，最后才是首字占位
  const initialImage = pickInitialRowImage(image, lazyMusicInfo)
  const lazyKey = lazyMusicInfo ? `${lazyMusicInfo.source}_${lazyMusicInfo.id}` : null
  const [resolvedImage, setResolvedImage] = useState<string | null>(initialImage)
  const loadedKeyRef = useRef<string | null>(null)
  const activeLazyKeyRef = useRef<string | null>(lazyKey)
  activeLazyKeyRef.current = lazyKey
  const lazyPicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelLazyPicLoad = useCallback(() => {
    if (lazyPicTimerRef.current) {
      clearTimeout(lazyPicTimerRef.current)
      lazyPicTimerRef.current = null
    }
  }, [])

  useEffect(() => cancelLazyPicLoad, [cancelLazyPicLoad])

  // 必须用计算后的 initialImage 同步（此前写 setResolvedImage(image ?? null)，
  // 在只传 lazyMusicInfo、image=undefined 的队列页里挂载即把刚取到的封面清成 null）
  useEffect(() => {
    cancelLazyPicLoad()
    setResolvedImage(initialImage)
    loadedKeyRef.current = null
  }, [cancelLazyPicLoad, initialImage, lazyKey])

  const triggerLazyPicLoad = useCallback(() => {
    if (!lazyMusicInfo || !lazyKey || !!resolvedImage || loadedKeyRef.current === lazyKey) return
    cancelLazyPicLoad()
    const requestKey = lazyKey
    lazyPicTimerRef.current = setTimeout(() => {
      lazyPicTimerRef.current = null
      if (activeLazyKeyRef.current !== requestKey || loadedKeyRef.current === requestKey) return
      loadedKeyRef.current = requestKey
      void getPicUrl({ musicInfo: lazyMusicInfo, isRefresh: false, allowToggleSource: false }).then((url) => {
        if (url && activeLazyKeyRef.current === requestKey) setResolvedImage(url)
      }).catch(() => {})
    }, 160)
  }, [cancelLazyPicLoad, lazyKey, lazyMusicInfo, resolvedImage])

  const handleRowFocus = useCallback((event: Parameters<NonNullable<ComponentProps<typeof Focusable>['onFocus']>>[0]) => {
    triggerLazyPicLoad()
    const onFocus = props.onFocus as ((e: typeof event) => void) | undefined
    onFocus?.(event)
  }, [triggerLazyPicLoad, props.onFocus])

  const handleRowBlur = useCallback((event: Parameters<NonNullable<ComponentProps<typeof Focusable>['onBlur']>>[0]) => {
    cancelLazyPicLoad()
    const onBlur = props.onBlur as ((e: typeof event) => void) | undefined
    onBlur?.(event)
  }, [cancelLazyPicLoad, props.onBlur])

  const handleRowTVFocusChange = useCallback((focused: boolean) => {
    if (focused) triggerLazyPicLoad()
    else cancelLazyPicLoad()
    onTVFocusChange?.(focused)
  }, [cancelLazyPicLoad, onTVFocusChange, triggerLazyPicLoad])

  return (
    <Focusable
      ref={ref}
      style={[
        styles.root,
        { backgroundColor: palette.rowBg, borderColor: palette.isLight ? palette.line : 'transparent' },
        active ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
        style,
      ]}
      focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
      {...props}
      onFocus={handleRowFocus}
      onBlur={handleRowBlur}
      onTVFocusChange={handleRowTVFocusChange}
    >
      {focused => (
        <>
          <View style={styles.indexBox}>
            <TVText variant="body" color={focused ? palette.focusSurfaceAccent : (active ? palette.accentText : palette.dimText)} style={styles.indexText}>
              {typeof index === 'number' ? String(index + 1).padStart(2, '0') : '\u266b'}
            </TVText>
          </View>
          {showArt ? (
            <View
              style={[
                styles.art,
                { backgroundColor: palette.coverSurface, borderColor: palette.line },
                focused ? { backgroundColor: 'rgba(15,23,42,0.06)', borderColor: 'rgba(15,23,42,0.12)' } : null,
              ]}
            >
              {resolvedImage
                ? <Image url={resolvedImage} resizeMode="cover" preferredSize={150} style={styles.artImage as ImageStyle} />
                : <TVText variant="body" color={focused ? palette.focusSurfaceAccent : palette.accentText} style={styles.artPlaceholder}>{artFallback === 'icon' ? '♪' : title.slice(0, 1)}</TVText>}
            </View>
          ) : null}
          <View style={styles.info}>
            <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>{title}</TVText>
            {subtitle ? <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.subtitle} numberOfLines={1}>{subtitle}</TVText> : null}
          </View>
          <View style={styles.meta}>
            {badge ? <TVText variant="caption" color={focused ? palette.focusSurfaceAccent : palette.accentText} style={styles.badgeText} numberOfLines={1}>{badge}</TVText> : null}
            {meta ? <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.metaText} numberOfLines={1}>{meta}</TVText> : null}
          </View>
        </>
      )}
    </Focusable>
  )
})

const styles: Record<string, ViewStyle | any> = {
  root: {
    // 行高确定化（v1.9.25 实测反馈「焦点框跨行错位」）：minHeight 会被内容撑高，
    // 实际行高与队列页 ITEM_SIZE 不一致 → scrollToOffset 落点偏移、焦点框跨行。
    // 固定高度（内容垂直居中），与 ITEM_SIZE = tvSize(78) 严格一致
    height: tvSize(78),
    borderRadius: tvSize(18),
    paddingHorizontal: tvSize(18),
    paddingVertical: tvSize(11),
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    width: '100%',
    borderWidth: 2,
  },
  indexBox: {
    width: tvSize(50),
  },
  indexText: {
    fontWeight: '700',
  },
  art: {
    width: tvSize(58),
    height: tvSize(58),
    borderRadius: tvSize(14),
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: tvSize(16),
    borderWidth: 1,
  },
  artImage: {
    width: '100%',
    height: '100%',
    borderRadius: tvSize(13),
  },
  artPlaceholder: {
    fontWeight: '900',
  },
  info: {
    flex: 1,
    minWidth: 0,
    paddingRight: tvSize(12),
  },
  subtitle: {
    marginTop: tvSize(6),
  },
  meta: {
    minWidth: tvSize(86),
    alignItems: 'flex-end',
  },
  badgeText: {
    fontWeight: '800',
  },
  metaText: {
    marginTop: tvSize(4),
  },
}

export default memo(TVMusicRow)
