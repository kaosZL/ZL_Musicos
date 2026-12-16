import { memo, useEffect, useRef } from 'react'
import { Animated, Easing, View, type TextStyle, type ViewStyle } from 'react-native'
import TVText from '@/components/TV/TVText'
import { useStatusText } from '@/store/player/hook'
import { classifyTVPlaybackStatus } from '@/screens/TV/playerLyricStyle'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVSmoothMode } from '@/theme/tvTheme'

interface Props {
  isLight: boolean
  compact?: boolean
  style?: ViewStyle
}

/**
 * 播放页实时加载 / 换源 / 缓冲 / 报错状态胶囊（独立 memo 叶子组件）：
 * 仅在 statusText 变化时局部重渲染，绝不拖累播放页或歌词舞台重绘。
 */
const TVPlaybackStatusPill = ({ isLight, compact = false, style }: Props) => {
  const isSmoothMode = useTVSmoothMode()
  const statusText = useStatusText()
  const display = classifyTVPlaybackStatus(statusText)
  const pulseAnim = useRef(new Animated.Value(1)).current

  useEffect(() => {
    if (isSmoothMode || !display || display.tone !== 'loading') {
      pulseAnim.setValue(1)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.35,
          duration: 620,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 620,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    )
    loop.start()
    return () => { loop.stop() }
  }, [display, isSmoothMode, pulseAnim])

  if (!display) return null

  const isWarn = display.tone === 'warn'
  const pillSurface: ViewStyle = isWarn
    ? (isLight ? styles.pillWarnLight : styles.pillWarnDark)
    : (isLight ? styles.pillLoadingLight : styles.pillLoadingDark)
  const dotColor = isWarn
    ? (isLight ? '#D97706' : '#FBBF24')
    : (isLight ? '#007AFF' : '#7DD3FC')
  const textColor = isWarn
    ? (isLight ? '#92400E' : '#FDE68A')
    : (isLight ? '#0F172A' : '#F5F7FA')

  return (
    <View pointerEvents="none" style={[styles.pill, compact ? styles.pillCompact : null, pillSurface, style]}>
      <Animated.View
        style={[
          styles.dot,
          { backgroundColor: dotColor, opacity: isWarn ? 1 : pulseAnim },
        ]}
      />
      <TVText
        variant="caption"
        color={textColor}
        style={[styles.text, compact ? styles.textCompact : null]}
        numberOfLines={1}
      >
        {display.text}
      </TVText>
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(7),
    paddingHorizontal: tvSize(12),
    paddingVertical: tvSize(6),
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '92%',
  },
  pillCompact: {
    paddingHorizontal: tvSize(10),
    paddingVertical: tvSize(4),
    gap: tvSize(6),
  },
  pillLoadingDark: {
    backgroundColor: 'rgba(8,12,22,0.76)',
    borderColor: 'rgba(125,211,252,0.34)',
  },
  pillLoadingLight: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderColor: 'rgba(0,122,255,0.28)',
  },
  pillWarnDark: {
    backgroundColor: 'rgba(32,20,8,0.84)',
    borderColor: 'rgba(251,191,36,0.48)',
  },
  pillWarnLight: {
    backgroundColor: 'rgba(255,251,235,0.95)',
    borderColor: 'rgba(217,119,6,0.38)',
  },
  dot: {
    width: tvSize(7),
    height: tvSize(7),
    borderRadius: 999,
    flexShrink: 0,
  },
  text: {
    fontSize: tvFont(13),
    fontWeight: '700',
    flexShrink: 1,
  },
  textCompact: {
    fontSize: tvFont(12),
  },
}

export default memo(TVPlaybackStatusPill)
