import { memo, useRef } from 'react'
import { Pressable, type TextStyle, type ViewStyle } from 'react-native'
import TVText from './TVText'
import { useSettingValue } from '@/store/setting/hook'
import { pop } from '@/navigation'
import { tvColors, tvFont, tvSize } from '@/theme/tv'

interface Props {
  componentId: string
  /** 浅色主题样式（如播放页白底黑字模式） */
  light?: boolean
  /** 自定义点击行为（例如播放页全屏歌词时优先退全屏，再退页） */
  onPress?: () => void
  style?: ViewStyle | ViewStyle[]
}

/**
 * 触屏辅助返回按钮（Issue #18：平板 / 车机无遥控器返回键时使用）。
 *
 * 刻意直接使用原生 Pressable 而非 Focusable：不注册进自研 TV 焦点引擎，
 * 确保开启后不会抢占或打乱遥控器方向键焦点链路，纯触屏点击零干扰。
 */
const TVTouchBackButton = ({ componentId, light = false, onPress, style }: Props) => {
  const showBack = useSettingValue('tv.showTouchBackButton')
  const poppingRef = useRef(false)
  if (!showBack) return null

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="返回上一页"
      focusable={false}
      onPress={() => {
        if (onPress) {
          onPress()
          return
        }
        if (poppingRef.current) return
        poppingRef.current = true
        void pop(componentId).catch(() => { }).finally(() => { poppingRef.current = false })
      }}
      style={({ pressed }) => [
        styles.button,
        light ? styles.buttonLight : styles.buttonDark,
        pressed ? (light ? styles.pressedLight : styles.pressedDark) : null,
        style,
      ]}
    >
      <TVText
        variant="body"
        numberOfLines={1}
        allowFontScaling={false}
        style={[styles.label, light ? styles.labelLight : styles.labelDark]}
      >
        ← 返回
      </TVText>
    </Pressable>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  button: {
    minHeight: tvSize(42),
    paddingHorizontal: tvSize(15),
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  buttonDark: {
    backgroundColor: 'rgba(18,22,34,0.72)',
    borderColor: 'rgba(255,255,255,0.22)',
  },
  buttonLight: {
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderColor: 'rgba(15,23,42,0.16)',
  },
  pressedDark: {
    backgroundColor: 'rgba(255,255,255,0.20)',
  },
  pressedLight: {
    backgroundColor: 'rgba(15,23,42,0.10)',
  },
  label: {
    fontSize: tvFont(16),
    fontWeight: '800',
  },
  labelDark: {
    color: tvColors.text,
  },
  labelLight: {
    color: '#111827',
  },
}

export default memo(TVTouchBackButton)
