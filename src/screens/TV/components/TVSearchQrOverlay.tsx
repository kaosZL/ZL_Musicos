import { memo } from 'react'
import { Image, Pressable, View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import TVText from '@/components/TV/TVText'
import { TVOverlayPortal } from '@/components/TV/TVOverlayPortal'
import { tvColors, tvSize } from '@/theme/tv'

interface Props {
  qrImage: string
  qrUrl: string
  onClose: () => void
}

const TVSearchQrOverlay = ({ qrImage, qrUrl, onClose }: Props) => {
  if (!qrImage) return null
  return (
    <TVOverlayPortal>
      <Pressable focusable={false} onPress={onClose} style={styles.overlay}>
        <View style={styles.card}>
          <Image source={{ uri: qrImage }} style={styles.image as ImageStyle} />
        </View>
        <TVText variant="body" color="#F7F8FB" style={styles.hint}>
          手机扫码打开页面，在「远程搜歌」输入中文歌名即可推到电视搜索
        </TVText>
        <TVText variant="caption" color="rgba(247,248,251,0.72)" style={styles.urlText} numberOfLines={2}>
          {qrUrl}
        </TVText>
        <TVText variant="caption" color={tvColors.warn} style={styles.hint}>
          ⚠ 手机与电视需同一局域网 · 按 OK / 返回键或轻点屏幕关闭二维码
        </TVText>
      </Pressable>
    </TVOverlayPortal>
  )
}

const styles: Record<string, ViewStyle | TextStyle | ImageStyle> = {
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(2,3,8,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 900,
    elevation: 24,
    shadowColor: 'transparent',
    gap: tvSize(18),
    paddingHorizontal: tvSize(80),
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: tvSize(24),
    padding: tvSize(28),
    elevation: 26,
  },
  image: {
    width: tvSize(420),
    height: tvSize(420),
  },
  hint: {
    textAlign: 'center',
  },
  urlText: {
    textAlign: 'center',
    marginTop: tvSize(6),
  },
}

export default memo(TVSearchQrOverlay)
