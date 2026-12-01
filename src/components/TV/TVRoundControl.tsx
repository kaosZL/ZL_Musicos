import { forwardRef, memo, type ComponentProps } from 'react'
import { Text, type TextStyle, type ViewStyle } from 'react-native'
import Focusable from './Focusable'
import { Icon } from '@/components/common/Icon'
import { tvColors } from '@/theme/tv'

interface Props extends Omit<ComponentProps<typeof Focusable>, 'children'> {
  label: string
  iconName?: ComponentProps<typeof Icon>['name']
  primary?: boolean
  light?: boolean
  size?: number
  style?: ViewStyle | ViewStyle[]
  textStyle?: TextStyle | TextStyle[]
  iconStyle?: TextStyle | TextStyle[]
}

const TVRoundControl = forwardRef<any, Props>(({ label, iconName, primary, light = false, size = 64, style, textStyle, iconStyle, ...props }, ref) => (
  <Focusable
    ref={ref}
    style={[
      styles.root,
      { width: size, height: size, borderRadius: size / 2 },
      light
        ? (primary ? styles.primaryLight : styles.normalLight)
        : (primary ? styles.primary : styles.normal),
      style,
    ]}
    focusStyle={light
      ? (primary ? styles.primaryFocusLight : styles.focusLight)
      : (primary ? styles.primaryFocus : styles.focus)}
    {...props}
  >
    {focused => {
      const iconColor = light
        ? (focused || primary ? '#FFFFFF' : '#111827')
        : (focused || primary ? tvColors.focusText : tvColors.text)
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
    backgroundColor: 'rgba(247,248,251,0.88)',
    borderColor: 'rgba(255,255,255,0.92)',
  },
  normalLight: {
    backgroundColor: 'rgba(15,23,42,0.08)',
    borderColor: 'rgba(15,23,42,0.16)',
  },
  primaryLight: {
    backgroundColor: '#111827',
    borderColor: '#111827',
  },
  // Apple Music TV 播放控制圆钮：获焦实心反色 + 轻微放大
  focus: {
    backgroundColor: tvColors.focusBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.08 }],
  },
  primaryFocus: {
    backgroundColor: '#FFFFFF',
    borderColor: tvColors.primary,
    transform: [{ scale: 1.08 }],
  },
  focusLight: {
    backgroundColor: '#111827',
    borderColor: '#1D4ED8',
    transform: [{ scale: 1.08 }],
  },
  primaryFocusLight: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1E40AF',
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
