import { memo, useEffect, useRef, useState } from 'react'
import { Animated, Easing, View, type TextStyle, type ViewStyle } from 'react-native'
import TVText from './TVText'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

export type TVToastTone = 'default' | 'success' | 'love' | 'warn'

export interface TVToastOptions {
  tone?: TVToastTone
  icon?: string
  durationMs?: number
}

interface TVToastPayload {
  id: number
  message: string
  tone: TVToastTone
  icon?: string
  durationMs: number
}

type TVToastListener = (payload: TVToastPayload | null) => void

// 与 TVDialogHost 同款多宿主注册表：始终在最顶层活动屏显示，绝不抢焦点（pointerEvents="none"）
const toastHosts = new Set<TVToastListener>()
let activeToastListener: TVToastListener | null = null
let toastSeq = 0

export const showTVToast = (message: string, options?: TVToastOptions) => {
  const cleaned = message.trim()
  if (!cleaned || !activeToastListener) return
  activeToastListener({
    id: ++toastSeq,
    message: cleaned,
    tone: options?.tone ?? 'default',
    icon: options?.icon,
    durationMs: options?.durationMs ?? 1900,
  })
}

const registerTVToastHost = (listener: TVToastListener) => {
  toastHosts.add(listener)
  activeToastListener = listener
  return () => {
    toastHosts.delete(listener)
    if (activeToastListener === listener) {
      const remaining = [...toastHosts]
      activeToastListener = remaining.length ? remaining[remaining.length - 1] : null
    }
  }
}

const getDefaultIcon = (tone: TVToastTone) => {
  switch (tone) {
    case 'love': return '♥'
    case 'success': return '✓'
    case 'warn': return '!'
    default: return '♪'
  }
}

export const TVToastHost = memo(() => {
  const palette = useTVTheme()
  const [payload, setPayload] = useState<TVToastPayload | null>(null)
  const opacityAnim = useRef(new Animated.Value(0)).current
  const translateYAnim = useRef(new Animated.Value(-14)).current
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => registerTVToastHost(setPayload), [])

  useEffect(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    if (!payload) return

    opacityAnim.setValue(0)
    translateYAnim.setValue(-14)
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateYAnim, {
        toValue: 0,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start()

    const currentId = payload.id
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null
      Animated.parallel([
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(translateYAnim, {
          toValue: -10,
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setPayload(prev => (prev?.id === currentId ? null : prev))
        }
      })
    }, payload.durationMs)

    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current)
        hideTimerRef.current = null
      }
    }
  }, [opacityAnim, payload, translateYAnim])

  if (!payload) return null

  const badgeColor = payload.tone === 'love'
    ? '#FF4D6D'
    : payload.tone === 'success'
      ? (palette.isLight ? '#059669' : '#34D399')
      : payload.tone === 'warn'
        ? (palette.isLight ? '#D97706' : '#F5C451')
        : palette.accent
  const badgeBg = payload.tone === 'love'
    ? 'rgba(255,77,109,0.18)'
    : payload.tone === 'success'
      ? (palette.isLight ? 'rgba(5,150,105,0.14)' : 'rgba(52,211,153,0.18)')
      : payload.tone === 'warn'
        ? 'rgba(245,196,81,0.18)'
        : palette.accentBg

  return (
    <View pointerEvents="none" style={styles.host}>
      <Animated.View
        style={[
          styles.pill,
          palette.isLight ? styles.pillLight : styles.pillDark,
          { opacity: opacityAnim, transform: [{ translateY: translateYAnim }] },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: badgeBg }]}>
          <TVText variant="caption" color={badgeColor} style={styles.iconText}>
            {payload.icon ?? getDefaultIcon(payload.tone)}
          </TVText>
        </View>
        <TVText
          variant="body"
          color={palette.isLight ? '#0F172A' : '#F5F7FA'}
          style={styles.message}
          numberOfLines={1}
        >
          {payload.message}
        </TVText>
      </Animated.View>
    </View>
  )
})

const styles: Record<string, ViewStyle | TextStyle> = {
  host: {
    position: 'absolute',
    top: tvSize(26),
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1050,
    elevation: 54,
  },
  pill: {
    maxWidth: '72%',
    minHeight: tvSize(46),
    paddingLeft: tvSize(10),
    paddingRight: tvSize(20),
    paddingVertical: tvSize(8),
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
  },
  pillDark: {
    backgroundColor: 'rgba(16,20,32,0.92)',
    borderColor: 'rgba(255,255,255,0.20)',
  },
  pillLight: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderColor: 'rgba(15,23,42,0.12)',
  },
  iconCircle: {
    width: tvSize(28),
    height: tvSize(28),
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconText: {
    fontSize: tvFont(14),
    fontWeight: '900',
  },
  message: {
    fontSize: tvFont(16),
    fontWeight: '700',
    flexShrink: 1,
  },
}

export default TVToastHost
