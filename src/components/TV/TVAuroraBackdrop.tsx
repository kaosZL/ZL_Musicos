import { memo, useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native'
import { buildAuroraPalette } from '@/screens/TV/playerAurora'

// eslint-disable-next-line @typescript-eslint/no-var-requires
const AURORA_ORB_SOURCE = require('@/resources/images/aurora_orb.png')

interface Props {
  dominantColor?: string | null
  isLight?: boolean
  isPlaying?: boolean
  /** 全屏歌词模式下适当增强流光层次，呈现 Coda 式纯净光影舞台 */
  intensity?: 'normal' | 'fullscreen'
  /**
   * 是否开启动态流光漂移：
   * - false（电视流畅模式默认）：渲染 2 颗静态主色氛围光晕，零持续 60fps 合成开销，彻底释放 Mali-G31 GPU 带宽；
   * - true（标准流光特效）：3 颗互质周期柔光光球缓慢呼吸漂移，全程 useNativeDriver: true。
   */
  animated?: boolean
}

/**
 * 借鉴 Coda / Apple Music 的 GPU 氛围流光背景：
 * - 使用 256×256 抖动径向柔光 PNG + Android 硬件 tintColor，零色带断层；
 * - 流畅模式下采用 2 颗静态氛围光晕保住主色质感且 GPU 合成开销近零；
 * - 标准模式下 3 颗光球原生驱动缓慢流动，暂停自动静驻。
 */
const TVAuroraBackdrop = ({
  dominantColor,
  isLight = false,
  isPlaying = true,
  intensity = 'normal',
  animated = true,
}: Props) => {
  const { width, height } = useWindowDimensions()
  const palette = useMemo(
    () => buildAuroraPalette(dominantColor, isLight),
    [dominantColor, isLight],
  )

  const driftA = useRef(new Animated.Value(0)).current
  const driftB = useRef(new Animated.Value(0)).current
  const driftC = useRef(new Animated.Value(0)).current
  const paletteFade = useRef(new Animated.Value(1)).current
  const mountedPaletteRef = useRef(false)

  // 换歌更新主色时平滑淡入新色板（流畅模式直接切换，省去整屏 Alpha 离屏合成）
  useEffect(() => {
    if (!mountedPaletteRef.current) {
      mountedPaletteRef.current = true
      return
    }
    if (!animated) {
      paletteFade.setValue(1)
      return
    }
    paletteFade.setValue(0.35)
    const anim = Animated.timing(paletteFade, {
      toValue: 1,
      duration: 950,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    })
    anim.start()
    return () => { anim.stop() }
  }, [animated, dominantColor, isLight, paletteFade])

  // 标准流光模式下 3 颗光球按互质周期缓慢流动，播放时流动、暂停或流畅模式时零动画开销
  useEffect(() => {
    if (!animated || !isPlaying) return
    const makeLoop = (val: Animated.Value, duration: number) => Animated.loop(
      Animated.sequence([
        Animated.timing(val, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(val, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    )
    const loops = [
      makeLoop(driftA, 14000),
      makeLoop(driftB, 18500),
      makeLoop(driftC, 22500),
    ]
    loops.forEach(loop => { loop.start() })
    return () => {
      loops.forEach(loop => { loop.stop() })
    }
  }, [animated, driftA, driftB, driftC, isPlaying])

  const orbTransforms = useMemo(() => ({
    tx1: driftA.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.12, width * 0.14] }),
    ty1: driftA.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.10, height * 0.08] }),
    sc1: driftA.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.96, 1.10, 0.98] }),
    tx2: driftB.interpolate({ inputRange: [0, 1], outputRange: [width * 0.20, -width * 0.08] }),
    ty2: driftB.interpolate({ inputRange: [0, 1], outputRange: [height * 0.12, -height * 0.12] }),
    sc2: driftB.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1.05, 0.93, 1.06] }),
    tx3: driftC.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.04, width * 0.22] }),
    ty3: driftC.interpolate({ inputRange: [0, 1], outputRange: [height * 0.20, -height * 0.04] }),
    sc3: driftC.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.94, 1.12, 0.96] }),
  }), [driftA, driftB, driftC, height, width])

  if (!animated) {
    // 流畅模式由外层直接渲染 auroraPalette.smoothBg 纯色氛围底，跳过超大双光球半透明混合过绘
    return null
  }

  const longEdge = Math.max(width, height, 960)
  const boost = intensity === 'fullscreen' ? 1.18 : 1
  const scaleOpacity = (base: number) => Math.min(0.88, base * palette.orbOpacityScale * boost)

  const orbLarge = Math.round(longEdge * 0.76)
  const orbMedium = Math.round(longEdge * 0.64)
  const { tx1, ty1, sc1, tx2, ty2, sc2, tx3, ty3, sc3 } = orbTransforms

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.container, { opacity: paletteFade }]}
    >
      <Animated.Image
        source={AURORA_ORB_SOURCE}
        resizeMode="contain"
        fadeDuration={0}
        style={[
          styles.orb,
          {
            width: orbLarge,
            height: orbLarge,
            left: -orbLarge * 0.26,
            top: -orbLarge * 0.28,
            tintColor: palette.orb1,
            opacity: scaleOpacity(0.56),
            transform: [{ translateX: tx1 }, { translateY: ty1 }, { scale: sc1 }],
          },
        ]}
      />
      <Animated.Image
        source={AURORA_ORB_SOURCE}
        resizeMode="contain"
        fadeDuration={0}
        style={[
          styles.orb,
          {
            width: orbLarge,
            height: orbLarge,
            right: -orbLarge * 0.24,
            top: -orbLarge * 0.14,
            tintColor: palette.orb2,
            opacity: scaleOpacity(0.50),
            transform: [{ translateX: tx2 }, { translateY: ty2 }, { scale: sc2 }],
          },
        ]}
      />
      <Animated.Image
        source={AURORA_ORB_SOURCE}
        resizeMode="contain"
        fadeDuration={0}
        style={[
          styles.orb,
          {
            width: orbMedium,
            height: orbMedium,
            left: width * 0.18,
            bottom: -orbMedium * 0.34,
            tintColor: palette.orb3,
            opacity: scaleOpacity(0.46),
            transform: [{ translateX: tx3 }, { translateY: ty3 }, { scale: sc3 }],
          },
        ]}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
  },
})

export default memo(TVAuroraBackdrop)
