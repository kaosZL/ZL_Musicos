import { memo, useEffect, useRef } from 'react'
import { Animated, Easing, View, type ViewStyle } from 'react-native'
import { tvSize } from '@/theme/tv'

interface Props {
  playing: boolean
  color: string
  height?: number
  barWidth?: number
  gap?: number
}

/**
 * 3 条微动律动音波（100% useNativeDriver: true，暂停态零动画开销），
 * 供顶栏「迷你正在播放胶囊」与首页动态 Hero 大卡共用。
 */
const TVEqualizerBars = ({
  playing,
  color,
  height = tvSize(14),
  barWidth = Math.max(2, Math.round(tvSize(3))),
  gap = Math.max(2, Math.round(tvSize(2.5))),
}: Props) => {
  const b1 = useRef(new Animated.Value(0.38)).current
  const b2 = useRef(new Animated.Value(0.75)).current
  const b3 = useRef(new Animated.Value(0.5)).current

  useEffect(() => {
    if (!playing) {
      b1.setValue(0.32)
      b2.setValue(0.54)
      b3.setValue(0.38)
      return
    }
    const makeWave = (val: Animated.Value, peaks: [number, number], durations: [number, number]) => (
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, { toValue: peaks[0], duration: durations[0], easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(val, { toValue: peaks[1], duration: durations[1], easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      )
    )
    const a1 = makeWave(b1, [0.95, 0.28], [420, 380])
    const a2 = makeWave(b2, [0.32, 1.0], [340, 460])
    const a3 = makeWave(b3, [0.88, 0.25], [480, 360])
    a1.start()
    a2.start()
    a3.start()
    return () => {
      a1.stop()
      a2.stop()
      a3.stop()
    }
  }, [b1, b2, b3, playing])

  const barStyle = (anim: Animated.Value) => ([
    styles.bar,
    {
      width: barWidth,
      height,
      backgroundColor: color,
      transform: [{ scaleY: anim }],
    },
  ])

  return (
    <View pointerEvents="none" style={[styles.wrap, { height, gap }]}>
      <Animated.View style={barStyle(b1)} />
      <Animated.View style={barStyle(b2)} />
      <Animated.View style={barStyle(b3)} />
    </View>
  )
}

const styles: Record<string, ViewStyle> = {
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: {
    borderRadius: 999,
  },
}

export default memo(TVEqualizerBars)
