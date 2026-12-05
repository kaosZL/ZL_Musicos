import { forwardRef, memo, type ComponentProps } from 'react'
import { Text, type TextStyle, type ViewStyle } from 'react-native'
import Focusable from './Focusable'
import { Icon } from '@/components/common/Icon'
import { tvColors } from '@/theme/tv'

interface Props extends Omit<ComponentProps<typeof Focusable>, 'children'> {
  label: string
  iconName?: ComponentProps<typeof Icon>['name']
  primary?: boolean
  /** 激活强调态（如播放页已收藏红心按钮） */
  active?: boolean
  activeColor?: string
  light?: boolean
  size?: number
  style?: ViewStyle | ViewStyle[]
  textStyle?: TextStyle | TextStyle[]
  iconStyle?: TextStyle | TextStyle[]
}

const TVRoundControl = forwardRef<any, Props>(({ label, iconName, primary, active = false, activeColor = '#FF4D6D', light = false, size = 64, style, textStyle, iconStyle, ...props }, ref) => (
  <Focusable
    ref={ref}
    style={[
      styles.root,
      { width: size, height: size, borderRadius: size / 2 },
      light
        ? (primary ? styles.primaryLight : (active ? styles.activeLight : styles.normalLight))
        : (primary ? styles.primary : (active ? styles.activeDark : styles.normal)),
      style,
    ]}
    focusStyle={light
      ? (primary ? styles.primaryFocusLight : styles.focusLight)
      : (primary ? styles.primaryFocus : styles.focus)}
    {...props}
  >
    {focused => {
      const iconColor = active
        ? (focused
            ? (light ? '#FFFFFF' : activeColor)
            : activeColor)
        : light
          ? (primary
              ? (focused ? '#007AFF' : '#FFFFFF')
              : (focused ? '#FFFFFF' : '#141824'))
          : (primary
              ? (focused ? '#0066E6' : '#0B101B')
              : (focused ? '#0B101B' : tvColors.text))
      return iconName
        ? (
            <Icon
              name={iconName}
              rawSize={Math.round(size * (primary ? 0.42 : 0.46))}
              color={iconColor}
              style={[styles.icon, { width: size, height: size, lineHeight: size }, iconStyle]}
            />
          )
        : (
            <Text
              style={[
                styles.text,
                {
                  width: size,
                  height: size,
                  lineHeight: size,
                  fontSize: Math.round(size * (primary ? 0.44 : 0.48)),
                  color: iconColor,
                },
                textStyle,
              ]}
              numberOfLines={1}
              allowFontScaling={false}
            >
              {label}
            </Text>
          )
    }}
  </Focusable>
))

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  normal: {
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderColor: 'rgba(255,255,255,0.16)',
  },
  primary: {
    backgroundColor: 'rgba(247,249,252,0.90)',
    borderColor: 'rgba(255,255,255,0.94)',
  },
  normalLight: {
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderColor: 'rgba(15,23,42,0.10)',
  },
  activeDark: {
    backgroundColor: 'rgba(255,77,109,0.20)',
    borderColor: 'rgba(255,77,109,0.56)',
  },
  activeLight: {
    backgroundColor: 'rgba(255,59,92,0.12)',
    borderColor: 'rgba(255,59,92,0.42)',
  },
  primaryLight: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  // Apple Music TV 播放控制圆钮：深色纯白抬升，浅色苹果蓝/悬浮纯白高对比
  focus: {
    backgroundColor: '#F7F9FC',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.08 }],
  },
  primaryFocus: {
    backgroundColor: '#FFFFFF',
    borderColor: '#4DA3FF',
    transform: [{ scale: 1.08 }],
  },
  focusLight: {
    backgroundColor: '#007AFF',
    borderColor: '#66B2FF',
    transform: [{ scale: 1.08 }],
  },
  primaryFocusLight: {
    backgroundColor: '#FFFFFF',
    borderColor: '#007AFF',
    borderWidth: 3,
    transform: [{ scale: 1.08 }],
  },
  text: {
    color: tvColors.text,
    fontWeight: '900',
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  icon: {
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
}

export default memo(TVRoundControl)
