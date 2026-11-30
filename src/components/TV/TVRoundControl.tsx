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
    {iconName
      ? (
          <Icon
            name={iconName}
            rawSize={Math.round(size * (primary ? 0.42 : 0.46))}
            color={light ? (primary ? '#FFFFFF' : '#111827') : (primary ? tvColors.bgDeep : tvColors.text)}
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
              },
              light
                ? (primary ? styles.primaryTextLight : styles.textLight)
                : (primary ? styles.primaryText : null),
              textStyle,
            ]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {label}
          </Text>
        )}
  </Focusable>
))

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  normal: {
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderColor: 'rgba(255,255,255,0.16)',
  },
  primary: {
    backgroundColor: tvColors.text,
    borderColor: tvColors.text,
  },
  normalLight: {
    backgroundColor: 'rgba(15,23,42,0.08)',
    borderColor: 'rgba(15,23,42,0.16)',
  },
  primaryLight: {
    backgroundColor: '#111827',
    borderColor: '#111827',
  },
  focus: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderColor: tvColors.text,
  },
  primaryFocus: {
    backgroundColor: '#ffffff',
    borderColor: tvColors.primaryHigh,
  },
  focusLight: {
    backgroundColor: 'rgba(29,78,216,0.16)',
    borderColor: '#1D4ED8',
    borderWidth: 2,
  },
  primaryFocusLight: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1E40AF',
    borderWidth: 2,
  },
  text: {
    color: tvColors.text,
    fontWeight: '900',
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  textLight: {
    color: '#111827',
  },
  icon: {
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  primaryText: {
    color: tvColors.bgDeep,
  },
  primaryTextLight: {
    color: '#FFFFFF',
  },
}

export default memo(TVRoundControl)
