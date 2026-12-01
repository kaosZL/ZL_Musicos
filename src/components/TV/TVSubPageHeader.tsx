import { forwardRef, memo, useCallback, useEffect, useRef, type ComponentRef } from 'react'
import { View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import Focusable from './Focusable'
import TVText from './TVText'
import { useTVFocusRefresh } from './useTVFocusRefresh'
import { useSettingValue } from '@/store/setting/hook'
import { pop } from '@/navigation'
import { tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

type FocusNode = ComponentRef<typeof Focusable> | null

interface Props {
  componentId: string
  breadcrumb?: string
  onBack?: () => void
  backButtonRef?: React.MutableRefObject<FocusNode>
  onReady?: () => void
  nextFocusDown?: number
}

/**
 * 二级沉浸页专用顶栏（歌单/榜单/专辑详情页、歌手详情页、改名页）：
 * - 隐藏 7-Tab 主导航栏与右上角「正在播放」按钮，释放更多纵向空间；
 * - 左上角「← 返回」胶囊仅在「偏好 → 触屏返回按钮（平板 / 车机模式）」开启时显示，
 *   标准电视遥控器模式直接使用实体返回键，顶部仅保留轻盈的面包屑层级提示。
 */
const TVSubPageHeader = forwardRef<any, Props>(({
  componentId,
  breadcrumb,
  onBack,
  backButtonRef,
  onReady,
  nextFocusDown,
}, _ref) => {
  const showTouchBack = !!useSettingValue('tv.showTouchBackButton')
  const palette = useTVTheme()
  const localBackRef = useRef<FocusNode>(null)
  const notifiedBackRef = useRef<FocusNode>(null)
  const poppingRef = useRef(false)
  const queueLocalRefresh = useTVFocusRefresh()

  useEffect(() => {
    if (!showTouchBack) {
      localBackRef.current = null
      notifiedBackRef.current = null
      if (backButtonRef) backButtonRef.current = null
      onReady?.()
    }
  }, [backButtonRef, onReady, showTouchBack])

  const handleBack = useCallback(() => {
    if (onBack) {
      onBack()
      return
    }
    if (poppingRef.current) return
    poppingRef.current = true
    void pop(componentId).catch(() => { }).finally(() => { poppingRef.current = false })
  }, [componentId, onBack])

  const bindBack = useCallback((node: FocusNode) => {
    localBackRef.current = node
    if (backButtonRef) backButtonRef.current = node
    if (node && notifiedBackRef.current !== node) {
      notifiedBackRef.current = node
      queueLocalRefresh()
      onReady?.()
    }
  }, [backButtonRef, onReady, queueLocalRefresh])

  if (!showTouchBack && !breadcrumb) return null

  const backHandle = showTouchBack && localBackRef.current
    ? (findNodeHandle(localBackRef.current) ?? undefined)
    : undefined

  return (
    <View style={[styles.root, !showTouchBack ? styles.rootCompact : null]}>
      <View style={styles.leftGroup}>
        {showTouchBack ? (
          <Focusable
            ref={bindBack as any}
            style={[
              styles.backBtn,
              {
                backgroundColor: palette.pillBg,
                borderColor: palette.border,
              },
            ]}
            focusStyle={[
              styles.pillFocused,
              {
                backgroundColor: palette.focusBg,
                borderColor: palette.focusBorder,
              },
            ]}
            onPress={handleBack}
            nextFocusUp={backHandle}
            nextFocusLeft={backHandle}
            nextFocusRight={backHandle}
            nextFocusDown={nextFocusDown}
          >
            {focused => (
              <TVText
                variant="body"
                numberOfLines={1}
                allowFontScaling={false}
                color={focused ? palette.focusText : palette.text}
                style={[styles.btnText, focused ? styles.btnTextFocused : null]}
              >
                ← 返回
              </TVText>
            )}
          </Focusable>
        ) : null}
        {breadcrumb ? (
          <TVText variant="caption" color={palette.dimText} numberOfLines={1} style={styles.breadcrumb}>
            {breadcrumb}
          </TVText>
        ) : null}
      </View>
    </View>
  )
})

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    minHeight: tvSize(46),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: tvSize(12),
    paddingVertical: tvSize(2),
  },
  rootCompact: {
    minHeight: tvSize(24),
    marginBottom: tvSize(8),
  },
  leftGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(14),
  },
  backBtn: {
    minHeight: tvSize(40),
    paddingHorizontal: tvSize(18),
    paddingVertical: tvSize(7),
    borderRadius: tvTokens.radiusPill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillFocused: {
    transform: [{ scale: 1.04 }],
  },
  btnText: {
    fontSize: tvFont(16),
    fontWeight: '800',
  },
  btnTextFocused: {
    fontWeight: '900',
  },
  breadcrumb: {
    fontSize: tvFont(15),
    flexShrink: 1,
  },
}

export default memo(TVSubPageHeader)
