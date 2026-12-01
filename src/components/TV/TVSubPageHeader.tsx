import { forwardRef, memo, useCallback, useRef, type ComponentRef } from 'react'
import { View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import Focusable from './Focusable'
import TVText from './TVText'
import { useTVFocusRefresh } from './useTVFocusRefresh'
import { pop } from '@/navigation'
import { pushTVPlayerScreen } from '@/navigation/navigation'
import { tvColors, tvFont, tvSize, tvTokens } from '@/theme/tv'

type FocusNode = ComponentRef<typeof Focusable> | null

interface Props {
  componentId: string
  breadcrumb?: string
  showNowPlaying?: boolean
  onBack?: () => void
  backButtonRef?: React.MutableRefObject<FocusNode>
  playerButtonRef?: React.MutableRefObject<FocusNode>
  onReady?: () => void
  nextFocusDown?: number
}

/**
 * 二级沉浸页专用顶栏（歌单/榜单/专辑详情页、歌手详情页）：
 * 隐藏 7-Tab 主导航栏，释放约 100px 纵向空间给「上详情 + 下全宽歌曲表」；
 * 左上角常驻「← 返回」胶囊，同时支持遥控器聚焦按 OK、触屏/鼠标点击与实体返回键。
 */
const TVSubPageHeader = forwardRef<any, Props>(({
  componentId,
  breadcrumb,
  showNowPlaying = true,
  onBack,
  backButtonRef,
  playerButtonRef,
  onReady,
  nextFocusDown,
}, _ref) => {
  const localBackRef = useRef<FocusNode>(null)
  const localPlayerRef = useRef<FocusNode>(null)
  const notifiedBackRef = useRef<FocusNode>(null)
  const notifiedPlayerRef = useRef<FocusNode>(null)
  const poppingRef = useRef(false)
  const queueLocalRefresh = useTVFocusRefresh()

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

  const bindPlayer = useCallback((node: FocusNode) => {
    localPlayerRef.current = node
    if (playerButtonRef) playerButtonRef.current = node
    if (node && notifiedPlayerRef.current !== node) {
      notifiedPlayerRef.current = node
      queueLocalRefresh()
      onReady?.()
    }
  }, [onReady, playerButtonRef, queueLocalRefresh])

  const backHandle = localBackRef.current ? (findNodeHandle(localBackRef.current) ?? undefined) : undefined
  const playerHandle = localPlayerRef.current ? (findNodeHandle(localPlayerRef.current) ?? undefined) : undefined

  return (
    <View style={styles.root}>
      <View style={styles.leftGroup}>
        <Focusable
          ref={bindBack as any}
          style={styles.backBtn}
          focusStyle={styles.pillFocused}
          onPress={handleBack}
          nextFocusUp={backHandle}
          nextFocusLeft={backHandle}
          nextFocusRight={showNowPlaying ? playerHandle : backHandle}
          nextFocusDown={nextFocusDown}
        >
          {focused => (
            <TVText
              variant="body"
              numberOfLines={1}
              allowFontScaling={false}
              style={[styles.btnText, focused ? styles.btnTextFocused : null]}
            >
              ← 返回
            </TVText>
          )}
        </Focusable>
        {breadcrumb ? (
          <TVText variant="caption" color={tvColors.dimText} numberOfLines={1} style={styles.breadcrumb}>
            {breadcrumb}
          </TVText>
        ) : null}
      </View>

      {showNowPlaying ? (
        <Focusable
          ref={bindPlayer as any}
          style={styles.playerBtn}
          focusStyle={styles.pillFocused}
          onPress={() => { pushTVPlayerScreen(componentId) }}
          nextFocusUp={playerHandle}
          nextFocusLeft={backHandle}
          nextFocusRight={playerHandle}
          nextFocusDown={nextFocusDown}
        >
          {focused => (
            <TVText
              variant="body"
              numberOfLines={1}
              allowFontScaling={false}
              style={[styles.btnText, styles.playerText, focused ? styles.btnTextFocused : null]}
            >
              ♪ 正在播放
            </TVText>
          )}
        </Focusable>
      ) : null}
    </View>
  )
})

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    minHeight: tvSize(50),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(16),
    marginBottom: tvSize(14),
    paddingVertical: tvSize(2),
  },
  leftGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(16),
  },
  backBtn: {
    minHeight: tvSize(42),
    paddingHorizontal: tvSize(18),
    paddingVertical: tvSize(8),
    borderRadius: tvTokens.radiusPill,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.20)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerBtn: {
    minHeight: tvSize(42),
    paddingHorizontal: tvSize(18),
    paddingVertical: tvSize(8),
    borderRadius: tvTokens.radiusPill,
    backgroundColor: 'rgba(255,255,255,0.075)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pillFocused: {
    backgroundColor: tvColors.focusBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.04 }],
  },
  btnText: {
    fontSize: tvFont(16),
    fontWeight: '800',
    color: tvColors.text,
  },
  playerText: {
    color: tvColors.subtext,
  },
  btnTextFocused: {
    color: tvColors.focusText,
    fontWeight: '900',
  },
  breadcrumb: {
    fontSize: tvFont(15),
    flexShrink: 1,
  },
}

export default memo(TVSubPageHeader)
