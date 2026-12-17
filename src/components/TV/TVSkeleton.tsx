import { memo, useEffect, useRef } from 'react'
import { Animated, Easing, View, type ViewStyle } from 'react-native'
import { tvSize, tvTokens } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme } from '@/theme/tvTheme'

/**
 * 100% 原生驱动（useNativeDriver: true）呼吸骨架屏，杜绝 JS 线程掉帧；
 * 流畅模式下直接返回静态半透明（0.68），避免整块骨架容器每帧触发离屏 saveLayer 合成。
 */
const useSkeletonPulse = () => {
  const isSmoothMode = useTVSmoothMode()
  const opacity = useRef(new Animated.Value(isSmoothMode ? 0.68 : 0.48)).current
  useEffect(() => {
    if (isSmoothMode) {
      opacity.setValue(0.68)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.88,
          duration: 760,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.44,
          duration: 760,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    )
    loop.start()
    return () => { loop.stop() }
  }, [isSmoothMode, opacity])
  return opacity
}

export const TVPosterShelfSkeleton = memo(({
  count = 5,
  cardWidth = tvSize(226),
  aspectRatio = 1,
}: {
  count?: number
  cardWidth?: number
  aspectRatio?: number
}) => {
  const palette = useTVTheme()
  const pulse = useSkeletonPulse()
  const blockBg = palette.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.09)'
  const subBg = palette.isLight ? 'rgba(15,23,42,0.055)' : 'rgba(255,255,255,0.06)'
  const artW = Math.max(tvSize(100), cardWidth - tvSize(16))
  const artH = Math.round(artW * aspectRatio)

  return (
    <Animated.View style={[styles.shelfRow, { opacity: pulse }]}>
      {Array.from({ length: count }, (_, idx) => (
        <View key={`sk_poster_${idx}`} style={[styles.posterCard, { width: cardWidth }]}>
          <View style={[styles.posterArt, { width: artW, height: artH, backgroundColor: blockBg }]} />
          <View style={[styles.titleBar, { backgroundColor: blockBg }]} />
          <View style={[styles.subBar, { backgroundColor: subBg }]} />
        </View>
      ))}
    </Animated.View>
  )
})

export const TVPosterGridSkeleton = memo(({
  columns = 3,
  rows = 2,
  cardWidth = tvSize(198),
  coverHeight = tvSize(146),
  gap = tvSize(14),
}: {
  columns?: number
  rows?: number
  cardWidth?: number
  coverHeight?: number
  gap?: number
}) => {
  const palette = useTVTheme()
  const pulse = useSkeletonPulse()
  const cardBg = palette.isLight ? 'rgba(15,23,42,0.045)' : 'rgba(255,255,255,0.045)'
  const blockBg = palette.isLight ? 'rgba(15,23,42,0.085)' : 'rgba(255,255,255,0.095)'
  const subBg = palette.isLight ? 'rgba(15,23,42,0.055)' : 'rgba(255,255,255,0.06)'

  return (
    <Animated.View style={[styles.gridWrap, { gap: tvSize(12), opacity: pulse }]}>
      {Array.from({ length: rows }, (_, rIdx) => (
        <View key={`sk_row_${rIdx}`} style={[styles.gridRow, { gap }]}>
          {Array.from({ length: columns }, (_, cIdx) => (
            <View
              key={`sk_cell_${rIdx}_${cIdx}`}
              style={[styles.gridCard, { width: cardWidth, backgroundColor: cardBg, borderColor: palette.line }]}
            >
              <View style={[styles.gridCover, { height: coverHeight, backgroundColor: blockBg }]} />
              <View style={[styles.gridTitleBar, { backgroundColor: blockBg }]} />
              <View style={[styles.gridMetaBar, { backgroundColor: subBg }]} />
            </View>
          ))}
        </View>
      ))}
    </Animated.View>
  )
})

export const TVRowListSkeleton = memo(({
  count = 6,
  rowHeight = tvSize(64),
  showAvatar = true,
}: {
  count?: number
  rowHeight?: number
  showAvatar?: boolean
}) => {
  const palette = useTVTheme()
  const pulse = useSkeletonPulse()
  const rowBg = palette.isLight ? 'rgba(15,23,42,0.045)' : 'rgba(255,255,255,0.048)'
  const blockBg = palette.isLight ? 'rgba(15,23,42,0.085)' : 'rgba(255,255,255,0.095)'
  const subBg = palette.isLight ? 'rgba(15,23,42,0.055)' : 'rgba(255,255,255,0.06)'

  return (
    <Animated.View style={[styles.listWrap, { opacity: pulse }]}>
      {Array.from({ length: count }, (_, idx) => (
        <View key={`sk_list_${idx}`} style={[styles.listRow, { height: rowHeight, backgroundColor: rowBg }]}>
          {showAvatar ? <View style={[styles.listThumb, { backgroundColor: blockBg }]} /> : null}
          <View style={styles.listCopy}>
            <View style={[styles.listTitleBar, { width: idx % 2 === 0 ? '48%' : '62%', backgroundColor: blockBg }]} />
            <View style={[styles.listSubBar, { width: idx % 2 === 0 ? '32%' : '40%', backgroundColor: subBg }]} />
          </View>
          <View style={[styles.listMetaPill, { backgroundColor: subBg }]} />
        </View>
      ))}
    </Animated.View>
  )
})

const styles: Record<string, ViewStyle> = {
  shelfRow: {
    flexDirection: 'row',
    gap: tvSize(18),
  },
  posterCard: {
    padding: tvSize(8),
  },
  posterArt: {
    borderRadius: tvTokens.radiusLg,
  },
  titleBar: {
    marginTop: tvSize(12),
    height: tvSize(16),
    width: '76%',
    borderRadius: tvSize(6),
  },
  subBar: {
    marginTop: tvSize(8),
    height: tvSize(12),
    width: '52%',
    borderRadius: tvSize(6),
  },
  gridWrap: {
    paddingTop: tvSize(4),
  },
  gridRow: {
    flexDirection: 'row',
  },
  gridCard: {
    borderRadius: tvTokens.radiusLg,
    padding: tvSize(7),
    borderWidth: 1,
  },
  gridCover: {
    width: '100%',
    borderRadius: tvSize(12),
  },
  gridTitleBar: {
    marginTop: tvSize(10),
    height: tvSize(14),
    width: '78%',
    borderRadius: tvSize(6),
  },
  gridMetaBar: {
    marginTop: tvSize(7),
    height: tvSize(11),
    width: '54%',
    borderRadius: tvSize(5),
  },
  listWrap: {
    gap: tvSize(8),
    paddingVertical: tvSize(4),
  },
  listRow: {
    borderRadius: tvSize(16),
    paddingHorizontal: tvSize(16),
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(14),
  },
  listThumb: {
    width: tvSize(42),
    height: tvSize(42),
    borderRadius: tvSize(10),
    flexShrink: 0,
  },
  listCopy: {
    flex: 1,
    gap: tvSize(8),
  },
  listTitleBar: {
    height: tvSize(15),
    borderRadius: tvSize(6),
  },
  listSubBar: {
    height: tvSize(11),
    borderRadius: tvSize(5),
  },
  listMetaPill: {
    width: tvSize(44),
    height: tvSize(12),
    borderRadius: tvSize(6),
    flexShrink: 0,
  },
}
