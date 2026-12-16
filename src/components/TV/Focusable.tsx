import { forwardRef, memo, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Pressable, type NativeSyntheticEvent, type PressableProps, type StyleProp, type TargetedEvent, type ViewStyle } from 'react-native'
import { tvColors, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { notifyTVTargetBlurred, notifyTVTargetFocused, registerTVFocusTarget, subscribeTVTargetFocusState, TVFocusActiveContext, TVFocusScopeContext, unregisterTVFocusTarget, updateTVFocusTarget } from './tvFocusManager'

export interface FocusableProps extends Omit<PressableProps, 'children'> {
  children?: ReactNode | ((focused: boolean) => ReactNode)
  focusStyle?: StyleProp<ViewStyle>
  onPress?: PressableProps['onPress']
  onLongPress?: PressableProps['onLongPress']
  onTVFocusChange?: (focused: boolean) => void
  hasTVPreferredFocus?: boolean
  /** 仅标记为 JS 焦点引擎兜底 preferred（不下发原生 hasTVPreferredFocus，避免切 Tab 时原生抢焦） */
  tvPreferredFallback?: boolean
  /** 已由 JS 显式控制滚屏的列表项跳过原生 requestFocus，避免与 scrollToOffset 冲突及回传 onFocus/onBlur 回声 */
  skipNativeFocus?: boolean
  forceFocused?: boolean
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
}

type FocusEvent = NativeSyntheticEvent<TargetedEvent>

const Focusable = forwardRef<ComponentRef<typeof Pressable>, FocusableProps>(({
  style,
  focusStyle,
  children,
  onPress,
  onLongPress,
  hasTVPreferredFocus,
  tvPreferredFallback,
  skipNativeFocus,
  forceFocused,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  nextFocusRight,
  onFocus,
  onBlur,
  onTVFocusChange,
  ...rest
}, ref) => {
  const [focused, setFocused] = useState(false)
  const nativeRef = useRef<ComponentRef<typeof Pressable> | null>(null)
  const targetIdRef = useRef<number | null>(null)
  const focusScopeId = useContext(TVFocusScopeContext)
  const isFocusSubtreeActive = useContext(TVFocusActiveContext)
  const palette = useTVTheme()
  const isFocusSubtreeActiveRef = useRef(isFocusSubtreeActive)
  isFocusSubtreeActiveRef.current = isFocusSubtreeActive
  const initialPreferredRef = useRef(Boolean(hasTVPreferredFocus) || Boolean(tvPreferredFallback))
  initialPreferredRef.current = Boolean(hasTVPreferredFocus) || Boolean(tvPreferredFallback)
  const focusedRef = useRef(false)
  const focusChangeRef = useRef(onTVFocusChange)
  const onPressRef = useRef(onPress)
  const onLongPressRef = useRef(onLongPress)
  onPressRef.current = onPress
  onLongPressRef.current = onLongPress
  const hasOnPress = Boolean(onPress)
  const hasOnLongPress = Boolean(onLongPress)
  const longPressFiredRef = useRef(false)

  useImperativeHandle(ref, () => nativeRef.current!, [])

  useEffect(() => {
    focusChangeRef.current = onTVFocusChange
  }, [onTVFocusChange])

  const setTVFocused = useCallback((nextFocused: boolean) => {
    if (focusedRef.current === nextFocused) return
    focusedRef.current = nextFocused
    setFocused(nextFocused)
    focusChangeRef.current?.(nextFocused)
  }, [])

  const triggerTVPress = useCallback(() => {
    const pressFn = onPressRef.current
    if (!pressFn) return
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false
      return
    }
    // 长按检测已由 TVRemoteFocusController 通过 repeat 事件处理
    // 这里直接触发短按（无延迟）
    ;(pressFn as unknown as () => void)()
  }, [])

  const handleLongPress = useCallback(() => {
    const longPressFn = onLongPressRef.current
    if (!longPressFn) return
    longPressFiredRef.current = true
    // TV 侧长按回调均不消费手势事件参数（类型来自 PressableProps，签名要求一个 event）
    ;(longPressFn as unknown as () => void)()
  }, [])

  const handlePressIn = useCallback(() => {
    longPressFiredRef.current = false
  }, [])

  const handleFocus = useCallback((event: FocusEvent) => {
    if (targetIdRef.current && !notifyTVTargetFocused(targetIdRef.current)) return
    setTVFocused(true)
    onFocus?.(event)
  }, [onFocus, setTVFocused])

  const handleBlur = useCallback((event: FocusEvent) => {
    if (targetIdRef.current && !notifyTVTargetBlurred(targetIdRef.current)) return
    setTVFocused(false)
    onBlur?.(event)
  }, [onBlur, setTVFocused])

  // 外部直接控制视觉焦点状态：不走 useEffect（会被引擎回调覆盖），
  // 直接在样式计算里用 focused || forceFocused，React 渲染 100% 可靠

  useEffect(() => {
    const node = nativeRef.current
    // 注册时即携带 preferred：挂载路径的初始焦点调度由 registerTVFocusTarget 内部触发。
    // 旧版性在 update effect 里重复调度，导致【任何父组件重渲染】都会把焦点抢回
    // preferred 项——设置页睡眠定时的每秒重渲染让焦点在音源列表前两项间来回跳
    // （09-22 老板实测）。初始焦点只该在挂载时发生一次，不随重渲染发生。
    const id = registerTVFocusTarget(
      focusScopeId,
      node,
      initialPreferredRef.current,
      undefined,
      isFocusSubtreeActiveRef.current,
    )
    targetIdRef.current = id
    const unsubscribe = subscribeTVTargetFocusState(id, setTVFocused)

    return () => {
      unsubscribe()
      unregisterTVFocusTarget(id)
      targetIdRef.current = null
    }
  }, [focusScopeId, setTVFocused])

  useEffect(() => {
    const id = targetIdRef.current
    if (!id) return
    updateTVFocusTarget(id, {
      scopeId: focusScopeId,
      ref: nativeRef.current,
      preferred: Boolean(hasTVPreferredFocus) || Boolean(tvPreferredFallback),
      active: isFocusSubtreeActive,
      skipNativeFocus: Boolean(skipNativeFocus),
      nextFocusUp,
      nextFocusDown,
      nextFocusLeft,
      nextFocusRight,
      onPress: hasOnPress ? triggerTVPress : undefined,
      onLongPress: hasOnLongPress ? handleLongPress : undefined,
    })
  }, [focusScopeId, hasTVPreferredFocus, tvPreferredFallback, isFocusSubtreeActive, skipNativeFocus, nextFocusDown, nextFocusLeft, nextFocusRight, nextFocusUp, hasOnPress, hasOnLongPress, triggerTVPress, handleLongPress])

  // RN 0.73 的 PressableProps 类型未收录 TV 焦点属性（hasTVPreferredFocus / nextFocus*，
  // 运行时有效——原生 View 层支持），这里整体断言绕过类型缺口
  const tvFocusProps = { hasTVPreferredFocus: isFocusSubtreeActive ? hasTVPreferredFocus : false, nextFocusDown, nextFocusLeft, nextFocusRight, nextFocusUp } as unknown as PressableProps

  const isFocused = (focused || !!forceFocused) && isFocusSubtreeActive
  const resolvedStyle = useMemo<PressableProps['style']>(() => {
    const focusBase = isFocused ? (palette.isLight ? styles.focusedLight : styles.focused) : null
    const focusExtra = isFocused ? focusStyle : null
    if (typeof style === 'function') {
      return state => [styles.base, style(state), focusBase, focusExtra]
    }
    return [styles.base, style, focusBase, focusExtra]
  }, [focusStyle, isFocused, palette.isLight, style])

  return (
    <Pressable
      ref={nativeRef}
      focusable={isFocusSubtreeActive && !skipNativeFocus}
      accessible={isFocusSubtreeActive}
      accessibilityRole="button"
      {...tvFocusProps}
      onPress={hasOnPress ? triggerTVPress : undefined}
      onLongPress={hasOnLongPress ? handleLongPress : undefined}
      onPressIn={handlePressIn}
      onFocus={handleFocus}
      onBlur={handleBlur}
      style={resolvedStyle}
      {...rest}
    >
      {typeof children === 'function' ? children(isFocused) : children}
    </Pressable>
  )
})

const styles: Record<string, ViewStyle> = {
  base: {
    borderRadius: tvTokens.radius,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  // 焦点态对齐 Apple tvOS / Material 3 TV（单层高对比，拒绝 Android 硬边灰块 elevation）：
  // 纯白高光描边 + 明亮表面提亮，10 英尺外一眼锁定当前焦点
  focused: {
    borderColor: tvColors.focusRing,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  focusedLight: {
    borderColor: '#007AFF',
    backgroundColor: 'rgba(0,122,255,0.12)',
  },
}

export default memo(Focusable)
