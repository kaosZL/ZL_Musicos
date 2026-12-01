import { memo, useEffect, useMemo, useRef } from 'react'
import { Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native'
import { buildAuroraPalette } from '@/screens/TV/playerAurora'

interface Props {
  dominantColor?: string | null
  isLight?: boolean
  isPlaying?: boolean
  /** 全屏歌词模式下适当增强流光层次，呈现 Coda 式纯净光影舞台 */
  intensity?: 'normal' | 'fullscreen'
}

/**
 * 借鉴 Coda / Apple Music 的 GPU 原生驱动流光背景：
 * - 使用 256×256 抖动径向柔光 PNG + Android 硬件 tintColor，零色带断层；
 * - 全部位移/缩放/呼吸动画 100% 走 useNativeDriver: true，绝不占用 JS 线程或导致电视遥控按键掉帧。
 */
const TVAuroraBackdrop = ({ dominantColor, isLight = false, isPlaying = true, intensity = 'normal' }: Props) => {
  const { width, height } = useWindowDimensions()
  const palette = useMemo(
    () => buildAuroraPalette(dominantColor, isLight),
    [dominantColor, isLight],
  )

  const driftA = useRef(new Animated.Value(0)).current
  const driftB = useRef(new Animated.Value(0)).current
  const driftC = useRef(new Animated.Value(0)).current
  const driftD = useRef(new Animated.Value(0)).current
  const paletteFade = useRef(new Animated.Value(1)).current
  const mountedPaletteRef = useRef(false)

  // 换歌更新主色时平滑淡入新色板（首次挂载直接满亮度展示，不做闪暗）
  useEffect(() => {
    if (!mountedPaletteRef.current) {
      mountedPaletteRef.current = true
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
  }, [dominantColor, isLight, paletteFade])

  // 四颗光球按互质周期缓慢流动，播放时流动、暂停时静谧停驻省 GPU
  useEffect(() => {
    if (!isPlaying) return
    const makeLoop = (val: Animated.Value, duration: number) => Animated.loop(
      Animated.sequence([
        Animated.timing(val, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(val, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    )
    const loops = [
      makeLoop(driftA, 13000),
      makeLoop(driftB, 17500),
      makeLoop(driftC, 21000),
      makeLoop(driftD, 25500),
    ]
    loops.forEach(loop => { loop.start() })
    return () => {
      loops.forEach(loop => { loop.stop() })
    }
  }, [driftA, driftB, driftC, driftD, isPlaying])

  const longEdge = Math.max(width, height, 960)
  const orbLarge = Math.round(longEdge * 0.86)
  const orbMedium = Math.round(longEdge * 0.72)
  const boost = intensity === 'fullscreen' ? 1.18 : 1
  const scaleOpacity = (base: number) => Math.min(0.88, base * palette.orbOpacityScale * boost)

  const tx1 = driftA.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.14, width * 0.16] })
  const ty1 = driftA.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.12, height * 0.10] })
  const sc1 = driftA.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.96, 1.12, 0.98] })

  const tx2 = driftB.interpolate({ inputRange: [0, 1], outputRange: [width * 0.24, -width * 0.08] })
  const ty2 = driftB.interpolate({ inputRange: [0, 1], outputRange: [height * 0.14, -height * 0.14] })
  const sc2 = driftB.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1.06, 0.92, 1.08] })

  const tx3 = driftC.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.04, width * 0.26] })
  const ty3 = driftC.interpolate({ inputRange: [0, 1], outputRange: [height * 0.26, -height * 0.04] })
  const sc3 = driftC.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.92, 1.14, 0.95] })

  const tx4 = driftD.interpolate({ inputRange: [0, 1], outputRange: [width * 0.06, -width * 0.18] })
  const ty4 = driftD.interpolate({ inputRange: [0, 1], outputRange: [-height * 0.16, height * 0.22] })
  const sc4 = driftD.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1.0, 1.15, 0.94] })

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.container, { opacity: paletteFade }]}
    >
      <Animated.Image
        source={require('@/resources/images/aurora_orb.png')}
        resizeMode="contain"
        style={[
          styles.orb,
          {
            width: orbLarge,
            height: orbLarge,
            left: -orbLarge * 0.28,
            top: -orbLarge * 0.30,
            tintColor: palette.orb1,
            opacity: scaleOpacity(0.56),
            transform: [{ translateX: tx1 }, { translateY: ty1 }, { scale: sc1 }],
          },
        ]}
      />
      <Animated.Image
        source={require('@/resources/images/aurora_orb.png')}
        resizeMode="contain"
        style={[
          styles.orb,
          {
            width: orbLarge,
            height: orbLarge,
            right: -orbLarge * 0.26,
            top: -orbLarge * 0.16,
            tintColor: palette.orb2,
            opacity: scaleOpacity(0.50),
            transform: [{ translateX: tx2 }, { translateY: ty2 }, { scale: sc2 }],
          },
        ]}
      />
      <Animated.Image
        source={require('@/resources/images/aurora_orb.png')}
        resizeMode="contain"
        style={[
          styles.orb,
          {
            width: orbMedium,
            height: orbMedium,
            left: width * 0.14,
            bottom: -orbMedium * 0.36,
            tintColor: palette.orb3,
            opacity: scaleOpacity(0.46),
            transform: [{ translateX: tx3 }, { translateY: ty3 }, { scale: sc3 }],
          },
        ]}
      />
      <Animated.Image
        source={require('@/resources/images/aurora_orb.png')}
        resizeMode="contain"
        style={[
          styles.orb,
          {
            width: orbMedium,
            height: orbMedium,
            right: width * 0.08,
            bottom: -orbMedium * 0.32,
            tintColor: palette.orb4,
            opacity: scaleOpacity(0.40),
            transform: [{ translateX: tx4 }, { translateY: ty4 }, { scale: sc4 }],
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
