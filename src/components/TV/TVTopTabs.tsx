import { forwardRef, memo, useCallback, useEffect, useRef, type ComponentProps, type ComponentRef, type MutableRefObject } from 'react'
import { View, findNodeHandle, useWindowDimensions, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import Focusable from './Focusable'
import TVText from './TVText'
import TVTouchBackButton from './TVTouchBackButton'
import TVEqualizerBars from './TVEqualizerBars'
import { useSettingValue } from '@/store/setting/hook'
import { useIsPlay, usePlayerMusicInfo } from '@/store/player/hook'
import { blurActiveTVTarget } from './tvFocusManager'
import { tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme, type TVPalette } from '@/theme/tvTheme'

export interface TVTabItem {
  id: string
  label: string
  onPress: () => void
  /** 当前屏自己的 tab：按了不跳转也不 blur（blur 了焦点会悬空，观感是「按键失灵」） */
  noop?: boolean
}

interface Props {
  items: TVTabItem[]
  activeId: string
  subtitle?: string
  /** 非首页二级屏传入 componentId：开启「触屏返回按钮」时在左侧显示返回胶囊 */
  backComponentId?: string
  hasTVPreferredFocus?: boolean
  nextFocusDown?: number
  activeTabRef?: MutableRefObject<ComponentRef<typeof Focusable> | null>
  onActiveTabReady?: () => void
  /** 单容器方案 C：焦点移到某个顶栏 Tab 时回调（挂在 onTVFocusChange，双路可靠触发） */
  onTabFocus?: (tabId: string) => void
  onTabBlur?: (tabId: string) => void
  /** 导出所有顶栏 Tab 的 ref 映射，供宿主精准回焦指定 Tab 与同步判定焦点是否在顶栏 */
  tabRefsMap?: MutableRefObject<Record<string, ComponentRef<typeof Focusable> | null>>
  /** 单容器模式下点击顶栏 Tab 不提前 blur，防止切页或直进内容瞬间焦点闪断 */
  disablePressBlur?: boolean
  /** 仅允许当前已激活 Tab 按 ↓ 进入下方内容，未生效的防抖态 Tab 按 ↓ 锁定自身防踩进旧页面 */
  blockDownOnInactiveTabs?: boolean
  /** 将当前激活 Tab 标记为 JS 焦点引擎安全兜底 preferred（防止空焦时误落第 0 项「推荐」） */
  jsPreferredActiveTab?: boolean
  /** 顶栏右侧常驻「迷你正在播放胶囊」点击回调（有在播曲目时自动显现，任意主页面一键直达播放页） */
  onOpenPlayer?: () => void
  /** 宿主屏是否处于栈顶可见态：被压入导航栈底时暂停音波动画，避免隐藏屏持续合成 */
  screenVisible?: boolean
}

const TabButton = memo(forwardRef<any, Omit<ComponentProps<typeof Focusable>, 'children' | 'onTVFocusChange'> & { item: TVTabItem, active?: boolean, compact?: boolean, disablePressBlur?: boolean, isSmoothMode?: boolean, palette: TVPalette, onTabFocus?: (tabId: string) => void, onTabBlur?: (tabId: string) => void }>(({ item, active, compact, disablePressBlur, isSmoothMode, palette, onTabFocus, onTabBlur, ...props }, ref) => {
  const handlePress = useCallback(() => {
    if (item.noop) return
    if (!disablePressBlur) blurActiveTVTarget()
    item.onPress()
  }, [disablePressBlur, item])
  const handleFocusChange = useCallback((focused: boolean) => {
    if (focused) onTabFocus?.(item.id)
    else onTabBlur?.(item.id)
  }, [item.id, onTabBlur, onTabFocus])
  return (
    <Focusable
      ref={ref}
      style={[
        styles.tab,
        active ? { backgroundColor: palette.tabActiveBg, borderColor: palette.tabActiveBorder } : null,
        compact ? styles.tabCompact : null,
      ]}
      focusStyle={[isSmoothMode ? null : styles.tabFocus, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
      onPress={handlePress}
      onTVFocusChange={handleFocusChange}
      {...props}
    >
      {focused => (
        <>
          <TVText
            variant="body"
            numberOfLines={1}
            allowFontScaling={false}
            style={[
              styles.tabText,
              { color: focused ? palette.focusText : (active ? palette.text : palette.tabInactiveText) },
            ]}
          >
            {item.label}
          </TVText>
          {/* 底部极细指示条：光标移到其他未确认栏目时，一眼分辨「当前显示页」与「遥控光标悬停项」 */}
          <View
            pointerEvents="none"
            style={[
              styles.tabActiveIndicator,
              { backgroundColor: palette.accent, opacity: active && !focused ? 1 : 0 },
            ]}
          />
        </>
      )}
    </Focusable>
  )
}))

type TabNode = ComponentRef<typeof Focusable> | null

const TVTopTabs = ({
  items,
  activeId,
  subtitle,
  backComponentId,
  hasTVPreferredFocus,
  nextFocusDown,
  activeTabRef,
  onActiveTabReady,
  onTabFocus,
  onTabBlur,
  tabRefsMap,
  disablePressBlur,
  blockDownOnInactiveTabs,
  jsPreferredActiveTab,
  onOpenPlayer,
  screenVisible = true,
}: Props) => {
  const showTouchBack = useSettingValue('tv.showTouchBackButton')
  const musicInfo = usePlayerMusicInfo(screenVisible)
  const isPlay = useIsPlay(screenVisible)
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const { width: screenWidth } = useWindowDimensions()
  const compactNav = screenWidth < 960
  const showNowPlayingPill = Boolean(onOpenPlayer && musicInfo.id)
  const compactNowPlaying = screenWidth < 1080
  const iconOnlyNowPlaying = screenWidth < 860
  const hideBrandForBack = !!backComponentId && showTouchBack && screenWidth < 900
  const tabRefs = useRef<Record<string, TabNode>>({})
  const tabRefCallbacks = useRef<Record<string, (node: TabNode) => void>>({})
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  const activeTabRefRef = useRef(activeTabRef)
  activeTabRefRef.current = activeTabRef
  const tabRefsMapRef = useRef(tabRefsMap)
  tabRefsMapRef.current = tabRefsMap
  const onActiveTabReadyRef = useRef(onActiveTabReady)
  onActiveTabReadyRef.current = onActiveTabReady
  const nowPlayingRef = useRef<TabNode>(null)
  const readyNowPlayingRef = useRef<TabNode>(null)
  // 已通知过 onActiveTabReady 的节点，用于去重，配合稳定缓存的 ref 回调彻底避免重渲染抖动。
  const readyNodeRef = useRef<TabNode>(null)

  const getTabRefCallback = useCallback((id: string) => {
    let cb = tabRefCallbacks.current[id]
    if (!cb) {
      cb = (node: TabNode) => {
        tabRefs.current[id] = node
        if (tabRefsMapRef.current) tabRefsMapRef.current.current[id] = node
        if (activeIdRef.current === id && activeTabRefRef.current) {
          activeTabRefRef.current.current = node
          if (node && readyNodeRef.current !== node) {
            readyNodeRef.current = node
            onActiveTabReadyRef.current?.()
          }
        }
      }
      tabRefCallbacks.current[id] = cb
    }
    return cb
  }, [])

  const bindNowPlayingRef = useCallback((node: TabNode) => {
    nowPlayingRef.current = node
    if (tabRefsMapRef.current) tabRefsMapRef.current.current.__nowPlaying__ = node
    if (node && readyNowPlayingRef.current !== node) {
      readyNowPlayingRef.current = node
      onActiveTabReadyRef.current?.()
    }
  }, [])
  const activeIndex = Math.max(0, items.findIndex(item => item.id === activeId))
  useEffect(() => {
    if (!activeTabRef) return
    const node = tabRefs.current[activeId] ?? null
    if (node) {
      activeTabRef.current = node
      if (readyNodeRef.current !== node) {
        readyNodeRef.current = node
        onActiveTabReady?.()
      }
    }
  }, [activeId, activeTabRef, onActiveTabReady])
  const getHandle = (index: number) => {
    const item = items[index]
    if (!item) return null
    const node = tabRefs.current[item.id]
    return node ? findNodeHandle(node) : null
  }
  const nowPlayingHandle = showNowPlayingPill && nowPlayingRef.current
    ? (findNodeHandle(nowPlayingRef.current) ?? undefined)
    : undefined
  const lastTabHandle = getHandle(items.length - 1) ?? undefined

  useEffect(() => {
    if (!showNowPlayingPill && readyNowPlayingRef.current) {
      readyNowPlayingRef.current = null
      nowPlayingRef.current = null
      if (tabRefsMap) delete tabRefsMap.current.__nowPlaying__
      onActiveTabReady?.()
    }
  }, [onActiveTabReady, showNowPlayingPill, tabRefsMap])

  return (
    <View style={[styles.root, compactNav ? styles.rootCompact : null]}>
      <View style={[styles.brandWrap, backComponentId && showTouchBack ? styles.brandWrapWithBack : null]}>
        {backComponentId ? <TVTouchBackButton componentId={backComponentId} light={palette.isLight} /> : null}
        {!hideBrandForBack ? (
          <View style={styles.brandTitleWrap}>
            <TVText variant="brand" numberOfLines={1} allowFontScaling={false}>ZL-Music</TVText>
            {subtitle ? <TVText variant="caption" color={palette.dimText} numberOfLines={1} allowFontScaling={false} style={styles.subtitle}>{subtitle}</TVText> : null}
          </View>
        ) : null}
      </View>
      <View style={[styles.tabs, compactNav ? styles.tabsCompact : null]}>
        {items.map((item, index) => {
          const selfHandle = getHandle(index) ?? undefined
          const isActive = item.id === activeId
          return (
            <TabButton
              key={item.id}
              active={isActive}
              compact={compactNav}
              disablePressBlur={disablePressBlur}
              isSmoothMode={isSmoothMode}
              palette={palette}
              ref={getTabRefCallback(item.id) as any}
              item={item}
              hasTVPreferredFocus={hasTVPreferredFocus && index === activeIndex}
              tvPreferredFallback={Boolean(jsPreferredActiveTab && isActive)}
              onTabFocus={onTabFocus}
              onTabBlur={onTabBlur}
              nextFocusUp={selfHandle}
              nextFocusLeft={getHandle(index - 1) ?? selfHandle}
              nextFocusRight={getHandle(index + 1) ?? (index === items.length - 1 ? nowPlayingHandle : undefined) ?? selfHandle}
              nextFocusDown={blockDownOnInactiveTabs && !isActive ? selfHandle : nextFocusDown}
            />
          )
        })}
        {showNowPlayingPill ? (
          <Focusable
            ref={bindNowPlayingRef as any}
            style={[
              styles.nowPlayingPill,
              compactNowPlaying ? styles.nowPlayingPillCompact : null,
              iconOnlyNowPlaying ? styles.nowPlayingPillIconOnly : null,
              {
                backgroundColor: palette.isLight ? 'rgba(0,122,255,0.10)' : 'rgba(255,255,255,0.10)',
                borderColor: palette.isLight ? 'rgba(0,122,255,0.28)' : 'rgba(255,255,255,0.20)',
              },
            ]}
            focusStyle={[
              isSmoothMode ? null : styles.nowPlayingPillFocused,
              { backgroundColor: palette.focusBg, borderColor: palette.focusBorder },
            ]}
            onPress={() => {
              if (!disablePressBlur) blurActiveTVTarget()
              onOpenPlayer?.()
            }}
            nextFocusUp={nowPlayingHandle}
            nextFocusLeft={lastTabHandle ?? nowPlayingHandle}
            nextFocusRight={nowPlayingHandle}
            nextFocusDown={nextFocusDown ?? nowPlayingHandle}
          >
            {focused => (
              <>
                <View style={[styles.nowPlayingCoverWrap, { backgroundColor: palette.coverSurface, borderColor: focused ? palette.focusBorder : palette.border }]}>
                  {musicInfo.pic
                    ? <Image url={musicInfo.pic} style={styles.nowPlayingCover as ImageStyle} resizeMode="cover" preferredSize={120} />
                    : <TVText variant="caption" color={focused ? palette.focusText : palette.accentText} style={styles.nowPlayingGlyph}>♪</TVText>}
                </View>
                {!iconOnlyNowPlaying ? (
                  <TVText
                    variant="caption"
                    color={focused ? palette.focusText : palette.text}
                    style={styles.nowPlayingTitle}
                    numberOfLines={1}
                    allowFontScaling={false}
                  >
                    {musicInfo.name || '正在播放'}
                  </TVText>
                ) : null}
                <TVEqualizerBars
                  playing={isPlay && screenVisible && !isSmoothMode}
                  color={focused ? palette.focusText : palette.accent}
                  height={tvSize(13)}
                />
              </>
            )}
          </Focusable>
        ) : null}
      </View>
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    height: tvSize(74),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(16),
    marginBottom: tvSize(26),
  },
  rootCompact: {
    gap: tvSize(10),
  },
  brandWrap: {
    minWidth: tvSize(132),
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
  },
  brandWrapWithBack: {
    minWidth: 0,
  },
  brandTitleWrap: {
    justifyContent: 'center',
  },
  subtitle: {
    marginTop: tvSize(4),
  },
  tabs: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: tvSize(6),
    paddingHorizontal: tvSize(4),
    paddingVertical: tvSize(4),
  },
  tabsCompact: {
    gap: tvSize(4),
  },
  tab: {
    position: 'relative',
    height: tvSize(46),
    paddingHorizontal: tvSize(14),
    borderRadius: tvTokens.radiusPill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  tabActiveIndicator: {
    position: 'absolute',
    bottom: tvSize(4),
    width: tvSize(18),
    height: 3,
    borderRadius: 999,
  },
  tabCompact: {
    paddingHorizontal: tvSize(9),
  },
  // Apple tvOS 顶栏聚焦态：高对比实心胶囊 + 轻弹突出（颜色随暗/亮主题自动反色）
  tabFocus: {
    transform: [{ scale: 1.04 }],
  },
  tabText: {
    fontSize: tvTokens.nav,
    fontWeight: '800',
  },
  nowPlayingPill: {
    height: tvSize(44),
    maxWidth: tvSize(224),
    marginLeft: tvSize(8),
    paddingLeft: tvSize(6),
    paddingRight: tvSize(13),
    borderRadius: tvTokens.radiusPill,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(8),
    flexShrink: 1,
  },
  nowPlayingPillCompact: {
    maxWidth: tvSize(184),
    marginLeft: tvSize(4),
  },
  nowPlayingPillIconOnly: {
    maxWidth: tvSize(78),
    paddingRight: tvSize(10),
  },
  nowPlayingPillFocused: {
    transform: [{ scale: 1.05 }],
  },
  nowPlayingCoverWrap: {
    width: tvSize(30),
    height: tvSize(30),
    borderRadius: tvSize(15),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexShrink: 0,
  },
  nowPlayingCover: {
    width: '100%',
    height: '100%',
    borderRadius: tvSize(14),
  },
  nowPlayingGlyph: {
    fontSize: tvFont(13),
    fontWeight: '900',
  },
  nowPlayingTitle: {
    fontSize: tvFont(14),
    fontWeight: '700',
    flexShrink: 1,
  },
}

export default memo(TVTopTabs)
