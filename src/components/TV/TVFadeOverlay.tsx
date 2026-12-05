import { memo } from 'react'
import { Image, type ImageStyle, type StyleProp } from 'react-native'

interface Props {
  height: number
  /** 最浓一端的透明度（叠加在渐变 PNG 的 alpha 之上） */
  peak?: number
  /** down = 顶部最浓向下淡出；up = 底部最浓向上淡出 */
  direction?: 'down' | 'up'
  style?: StyleProp<ImageStyle>
}

// 512 级水平均匀渐变 PNG + stretch 双线性插值：
// 1. 切片堆叠方案会在电视大屏上显形为「条条」（v1.9.21 实测），必须用连续渐变；
// 2. React Native Android 的 Image 会把静态资源固有 { width, height } 合并在 props.style 前面，
//    Yoga 下显式固有 width 会压过 left: 0 + right: 0，导致遮罩被锁死在左侧极窄一条（Issue #25），
//    因此必须显式声明 width: '100%' 覆盖固有宽度，使渐变横跨整屏。
const TVFadeOverlay = ({ height, peak = 0.4, direction = 'up', style }: Props) => (
  <Image
    source={direction === 'up' ? require('@/resources/images/fade_up.png') : require('@/resources/images/fade_down.png')}
    resizeMode="stretch"
    style={[
      { position: 'absolute', left: 0, right: 0, width: '100%', height, opacity: peak },
      direction === 'up' ? { bottom: 0 } : { top: 0 },
      style,
    ]}
  />
)

export default memo(TVFadeOverlay)
