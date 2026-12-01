import { forwardRef, memo, type ComponentProps } from 'react'
import { Text, View, type TextStyle, type ViewStyle } from 'react-native'
import Focusable from './Focusable'
import { tvColors, tvFont, tvSize, tvTokens } from '@/theme/tv'

interface Props extends Omit<ComponentProps<typeof Focusable>, 'children'> {
  label: string
  tone?: 'primary' | 'dark' | 'ghost' | 'danger' | 'warning'
  style?: ViewStyle | ViewStyle[]
  focusStyle?: ViewStyle | ViewStyle[]
}

const getToneStyle = (tone: Props['tone']) => {
  switch (tone) {
    case 'dark': return styles.dark
    case 'ghost': return styles.ghost
    case 'danger': return styles.danger
    case 'warning': return styles.warning
    case 'primary':
    default: return styles.primary
  }
}

const getFocusToneStyle = (tone: Props['tone']) => {
  switch (tone) {
    case 'danger': return styles.focusDanger
    case 'warning': return styles.focusWarning
    case 'primary':
    case 'dark':
    case 'ghost':
    default: return styles.focusDefault
  }
}

const getTextStyle = (tone: Props['tone'], focused: boolean) => {
  if (focused) {
    return tone === 'danger' ? styles.focusedLightText : styles.focusedDarkText
  }
  switch (tone) {
    case 'danger': return styles.dangerText
    case 'warning': return styles.warningText
    case 'primary': return styles.primaryText
    default: return styles.lightText
  }
}

const TVButtonBase = forwardRef<any, Props>(({ label, tone = 'primary', style, focusStyle, onPress, hasTVPreferredFocus, ...rest }, ref) => (
  <Focusable
    ref={ref}
    style={[styles.root, getToneStyle(tone), style]}
    focusStyle={focusStyle ?? getFocusToneStyle(tone)}
    onPress={onPress}
    hasTVPreferredFocus={hasTVPreferredFocus}
    {...rest}
  >
    {focused => (
      <View style={styles.inner}>
        <Text style={[styles.text, getTextStyle(tone, focused)]} numberOfLines={1}>{label}</Text>
      </View>
    )}
  </Focusable>
))

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    minHeight: tvSize(52),
    paddingHorizontal: tvSize(24),
    paddingVertical: tvSize(12),
    borderRadius: tvTokens.radiusPill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: 'rgba(138,173,255,0.22)',
    borderColor: 'rgba(138,173,255,0.56)',
  },
  dark: {
    backgroundColor: 'rgba(255,255,255,0.11)',
    borderColor: 'rgba(255,255,255,0.18)',
  },
  ghost: {
    backgroundColor: 'rgba(255,255,255,0.055)',
    borderColor: 'rgba(255,255,255,0.13)',
  },
  danger: {
    backgroundColor: 'rgba(255,107,107,0.16)',
    borderColor: 'rgba(255,107,107,0.42)',
  },
  warning: {
    backgroundColor: 'rgba(241,195,109,0.16)',
    borderColor: 'rgba(241,195,109,0.42)',
  },
  // Apple tvOS / Material 3 TV 焦点态：实心纯白胶囊 + 深墨黑字 + 轻微弹性凸起，远距一眼锁定
  focusDefault: {
    backgroundColor: tvColors.focusBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.03 }],
  },
  focusDanger: {
    backgroundColor: tvColors.focusDangerBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.03 }],
  },
  focusWarning: {
    backgroundColor: tvColors.focusWarnBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.03 }],
  },
  text: {
    fontWeight: '800',
    fontSize: tvFont(18),
  },
  primaryText: {
    color: tvColors.primaryHigh,
  },
  lightText: {
    color: tvColors.text,
  },
  dangerText: {
    color: '#FFD2D2',
  },
  warningText: {
    color: '#FFE7B3',
  },
  focusedDarkText: {
    color: tvColors.focusText,
    fontWeight: '900',
  },
  focusedLightText: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
}

export default memo(TVButtonBase)
