import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ComponentType, type PropsWithChildren } from 'react'
import { Animated, Easing, ScrollView, View, findNodeHandle, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import Image from '@/components/common/Image'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVHeroShelf from '@/components/TV/TVHeroShelf'
import TVShelf from '@/components/TV/TVShelf'
import TVPosterCard from '@/components/TV/TVPosterCard'
import TVButton from '@/components/TV/TVButton'
import TVText from '@/components/TV/TVText'
import { TVPosterShelfSkeleton } from '@/components/TV/TVSkeleton'
import { showTVToast } from '@/components/TV/TVToast'
import Focusable from '@/components/TV/Focusable'
import { tvColors, tvFont, tvSize } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme } from '@/theme/tvTheme'
import { exitApp, setComponentId, updateSetting } from '@/core/common'
import { COMPONENT_IDS, LIST_IDS } from '@/config/constant'
import { togglePlay } from '@/core/player/player'
import { getListMusics } from '@/core/list'
import { useIsPlay, usePlayerMusicInfo } from '@/store/player/hook'
import playerState from '@/store/player/state'
import { useMyList } from '@/store/list/hook'
import { useSettingValue } from '@/store/setting/hook'
import settingState from '@/store/setting/state'
import { getList as getSonglist } from '@/core/songlist'
import { getBoardsList } from '@/core/leaderboard'
import { getBoardMetas, getCachedBoardMetas, type BoardMeta } from '@/core/boardCovers'
import { subscribeFollowedSingers, type TVSingerSummary } from '@/core/tvSinger'
import { subscribeTVRecentPlays } from '@/core/tvPlaybackMeta'
import type { BoardItem } from '@/store/leaderboard/state'
import songlistState, { type ListInfoItem } from '@/store/songlist/state'
import { useBackHandler } from '@/utils/hooks/useBackHandler'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { getCachedIsTV } from '@/utils/tvMode'
import { markTVHomeReady, syncBootSplashPrefs } from '@/utils/nativeModules/utils'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { useNavigationComponentDidAppear, useNavigationComponentDidDisappear } from '@/navigation/hooks'
import {
  pushTVDetailScreen,
  pushTVPlayerScreen,
  pushTVQueueScreen,
} from '@/navigation/navigation'
import { createTVTabs, getSourceName } from './utils'
import { dot, tvText } from './labels'
import { getData, saveData } from '@/plugins/storage'
import { getCachedTVBoardSource, setCachedTVBoardSource } from '@/core/tvBootCache'
import { isTVDialogVisible, showTVDialog } from '@/components/TV/TVDialog'
import TVPactModal, { isTVPactModalVisible } from '@/components/TV/TVPactModal'
import {
  TVFocusActiveContext,
  focusTVTargetByRef,
  getActiveTVTargetRef,
  isActiveTVFocusScope,
  isTVDialogActive,
  isTVTargetRefFocused,
} from '@/components/TV/tvFocusManager'
import { registerTVBack } from '@/components/TV/tvBackManager'
import { checkTVUpdate, isTVUpdateDownloading, setPendingTVUpdateAction } from './update'
import { buildTVUpdateDialogMessage, resolveTVUpdateQrUrl, shouldShowAutoUpdatePrompt } from './updateUrlChain'
import {
  resolveStartupTabAction,
  resolveTVHomeQuickSlots,
  resolveTVStartupTab,
  shouldRunStartupAutoUpdate,
  shouldShowTVPactModal,
  type TVHomeQuickSlotId,
  type TVStartupTab,
} from './tvPreferences'
import {
  resolveNextMountedTabs,
  resolveTVShellBackAction,
  resolveTVTopBarPressAction,
} from './tvTabShellLogic'
import {
  isTVSettingsScreenActive,
  registerTVMainTabHost,
  requestTVMainTab,
  setPendingMusicHallTarget,
  type TVMainTabRequestOptions,
  type TVTabFocusNode,
  type TVTabPanelProps,
} from './tvTabShell'
import pkg from '../../../package.json'

type LazyTabComponent = ComponentType<TVTabPanelProps>
const lazyTabCache: Partial<Record<Exclude<TVStartupTab, 'home'>, LazyTabComponent>> = {}

const getLazyTabPanel = (tab: Exclude<TVStartupTab, 'home'>): LazyTabComponent => {
  const cached = lazyTabCache[tab]
  if (cached) return cached
  /* eslint-disable @typescript-eslint/no-var-requires */
  let loaded: LazyTabComponent
  switch (tab) {
    case 'new':
      loaded = (require('./History') as { default: LazyTabComponent }).default
      break
    case 'mylist':
      loaded = (require('./MyList') as { default: LazyTabComponent }).default
      break
    case 'search':
      loaded = (require('./Search') as { default: LazyTabComponent }).default
      break
    case 'preferences':
      loaded = (require('./Preferences') as { default: LazyTabComponent }).default
      break
    case 'settings':
      loaded = (require('./Settings') as { default: LazyTabComponent }).default
      break
  }
  /* eslint-enable @typescript-eslint/no-var-requires */
  lazyTabCache[tab] = loaded
  return loaded
}

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>

// 构建标记自动跟随 package.json（v1.9.25 教训：手工维护的版本号一定会忘——
// 226 之后连出 9 个构建标记纹丝不动，用户拿着旧包当新包测）
const BUILD_VERSION = (pkg as { version?: string }).version ?? ''
const BUILD_CODE = String((pkg as { versionCode?: number }).versionCode ?? '')
const STARTUP_UPDATE_DELAY_MS = 10_000
let startupUpdateCheckedThisSession = false
let startupTabConsumedThisSession = false

const TVTabKeepAlive = memo(({ active, children }: PropsWithChildren<{ active: boolean }>) => (
  <TVFocusActiveContext.Provider value={active}>
    <View
      style={active ? styles.tabPaneActive : styles.tabPaneHidden}
      pointerEvents={active ? 'auto' : 'none'}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </View>
  </TVFocusActiveContext.Provider>
))

interface TVHomeCardActions {
  onSonglistPress: (item: ListInfoItem) => void
  onBoardPress: (board: BoardItem) => void
}

const TVHomeSonglistCard = memo(({
  item,
  index,
  bindRef,
  actionsRef,
  onTVFocusChange,
  nextFocusUp,
  nextFocusLeft,
  nextFocusRight,
  nextFocusDown,
}: {
  item: ListInfoItem
  index: number
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<TVHomeCardActions>
  onTVFocusChange: (focused: boolean) => void
  nextFocusUp?: number
  nextFocusLeft?: number
  nextFocusRight?: number
  nextFocusDown?: number
}) => {
  const handlePress = useCallback(() => {
    actionsRef.current.onSonglistPress(item)
  }, [actionsRef, item])
  return (
    <TVPosterCard
      ref={bindRef as any}
      title={item.name}
      subtitle={item.author || tvText.songlist}
      meta={item.play_count ? `${item.play_count}` : tvText.openSonglist}
      badge={item.play_count ? `♪ ${item.play_count}` : undefined}
      image={item.img}
      size="medium"
      tint={index % 2 ? tvColors.purple : tvColors.primary}
      onTVFocusChange={onTVFocusChange}
      onPress={handlePress}
      nextFocusUp={nextFocusUp}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      nextFocusDown={nextFocusDown}
    />
  )
})

const HOME_BOARD_TINTS = ['#C43E7A', '#1F8E80', '#2E74CE', '#CC4F39', '#6D4FD1', '#B87B1E'] as const

const TVHomeBoardCard = memo(({
  board,
  index,
  sourceLabel,
  meta,
  bindRef,
  actionsRef,
  onTVFocusChange,
  nextFocusUp,
  nextFocusLeft,
  nextFocusRight,
  nextFocusDown,
}: {
  board: BoardItem
  index: number
  sourceLabel: string
  meta?: BoardMeta
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<TVHomeCardActions>
  onTVFocusChange: (focused: boolean) => void
  nextFocusUp?: number
  nextFocusLeft?: number
  nextFocusRight?: number
  nextFocusDown?: number
}) => {
  const handlePress = useCallback(() => {
    actionsRef.current.onBoardPress(board)
  }, [actionsRef, board])
  const firstTrack = meta?.tracks?.[0]
  const firstTrackLabel = firstTrack
    ? `1. ${firstTrack.name}${firstTrack.singer ? ` · ${firstTrack.singer}` : ''}`
    : '热歌风向'
  return (
    <TVPosterCard
      ref={bindRef as any}
      title={board.name}
      subtitle={meta?.updateTip ? meta.updateTip : `${sourceLabel} 官方榜`}
      meta={firstTrackLabel}
      badge={meta?.playCount ? `🎧 ${meta.playCount}` : undefined}
      image={meta?.cover ?? null}
      size="medium"
      tint={HOME_BOARD_TINTS[index % HOME_BOARD_TINTS.length]}
      onTVFocusChange={onTVFocusChange}
      onPress={handlePress}
      nextFocusUp={nextFocusUp}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      nextFocusDown={nextFocusDown}
    />
  )
})

function TVHome({ componentId }: { componentId: string }) {
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const isSmoothModeRef = useRef(isSmoothMode)
  isSmoothModeRef.current = isSmoothMode
  // 宿主是否处于导航栈顶可见态：推入播放页/详情页后暂停首页订阅与动画，避免隐藏页级联重渲染
  const [screenVisible, setScreenVisible] = useState(true)
  // ── 方案 C 单容器 6-Tab 保活主壳状态（懒挂载 + 保活缓存，回切已访问 Tab 零重建 1 帧瞬显） ──
  const [activeTab, setActiveTab] = useState<TVStartupTab>(() => {
    const decision = resolveStartupTabAction({
      pactAccepted: settingState.setting['tv.pactAccepted'],
      startupTab: resolveTVStartupTab(settingState.setting['tv.startupTab']),
      alreadyConsumedThisSession: startupTabConsumedThisSession,
    })
    if (decision.consumeSession) {
      startupTabConsumedThisSession = true
      return decision.targetTab ?? 'home'
    }
    return 'home'
  })
  const homeVisible = screenVisible && activeTab === 'home'
  const homeVisibleRef = useRef(homeVisible)
  homeVisibleRef.current = homeVisible
  const musicInfo = usePlayerMusicInfo(homeVisible || (screenVisible && !isSmoothMode))
  const isPlay = useIsPlay(homeVisible)
  const pactAccepted = useSettingValue('tv.pactAccepted')
  const pactAcceptedRef = useRef(pactAccepted)
  pactAcceptedRef.current = pactAccepted
  const autoCheckUpdate = useSettingValue('tv.autoCheckUpdate')
  const bootAnimation = useSettingValue('tv.bootAnimation')
  const startupTab = resolveTVStartupTab(useSettingValue('tv.startupTab'))
  const rawThemeMode = useSettingValue('tv.themeMode')
  const legacyLightTheme = useSettingValue('tv.playerLightTheme')
  const showHomeQuickCards = useSettingValue('tv.showHomeQuickCards')
  const rawHomeQuickSlots = useSettingValue('tv.homeQuickSlots')
  const quickSlotIds = useMemo(() => resolveTVHomeQuickSlots(rawHomeQuickSlots), [rawHomeQuickSlots])
  const allUserLists = useMyList(homeVisible)
  const myUserListCount = useMemo(
    () => allUserLists.filter(item => item.id !== LIST_IDS.DEFAULT && item.id !== LIST_IDS.LOVE).length,
    [allUserLists],
  )
  const [mountedTabs, setMountedTabs] = useState<Record<TVStartupTab, boolean>>(() => ({
    home: activeTab === 'home',
    new: activeTab === 'new',
    mylist: activeTab === 'mylist',
    search: activeTab === 'search',
    preferences: activeTab === 'preferences',
    settings: activeTab === 'settings',
  }))
  const mountedTabsRef = useRef(mountedTabs)
  mountedTabsRef.current = mountedTabs
  const activeTabRef = useRef<TVStartupTab>(activeTab)
  activeTabRef.current = activeTab

  const [pendingSearchKeyword, setPendingSearchKeyword] = useState<string | null>(null)
  const [contentPrimaryHandle, setContentPrimaryHandle] = useState<number | undefined>(undefined)

  const tabRefsMap = useRef<Record<string, FocusNode>>({})
  const activeTabFocus = useRef<FocusNode>(null)
  const focusedTabIdRef = useRef<TVStartupTab | null>(null)
  const focusRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const contentPrimaryNodeRef = useRef<FocusNode>(null)
  const lastFocusedNodeBeforeLeaveRef = useRef<FocusNode>(null)
  const scrollTopCallbackRef = useRef<(() => void) | null>(null)
  // 冷启动直接落内容首焦点；平时顶栏 ← / → 切换时置 false（焦点稳留顶栏）
  const pendingFocusContentRef = useRef<boolean>(true)

  // ── 「推荐」Tab 自身状态（保留在宿主，切走再回来零闪烁秒出） ──────────────
  const [songlists, setSonglists] = useState<ListInfoItem[]>([])
  const [songlistsLoading, setSonglistsLoading] = useState(true)
  const [songlistPage, setSonglistPage] = useState(1)
  const [hotBoards, setHotBoards] = useState<BoardItem[]>([])
  const [hotBoardsLoading, setHotBoardsLoading] = useState(true)
  const [boardMetas, setBoardMetas] = useState<Record<string, BoardMeta>>({})
  const [recentPlays, setRecentPlays] = useState<LX.Music.MusicInfoOnline[]>([])
  const [followedSingers, setFollowedSingers] = useState<TVSingerSummary[]>([])
  const [loveSummary, setLoveSummary] = useState<{ count: number, firstSongName: string, cover: string | null }>({
    count: 0,
    firstSongName: '',
    cover: null,
  })
  const playFocus = useTVFocusRef()
  const queueFocus = useTVFocusRef()
  const searchFocus = useTVFocusRef()
  const quick0Focus = useTVFocusRef()
  const quick1Focus = useTVFocusRef()
  const quick2Focus = useTVFocusRef()
  const quick3Focus = useTVFocusRef()
  const lastQuickIndexRef = useRef<number>(0)
  const switchSourceFocus = useTVFocusRef()
  const refreshBatchFocus = useTVFocusRef()
  const firstCardFocus = useTVFocusRef()
  const firstBoardFocus = useTVFocusRef()
  const songlistRetryFocus = useTVFocusRef()
  const boardRetryFocus = useTVFocusRef()
  const contentScrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const cardRefs = useRef<FocusRefMap>({})
  const boardCardRefs = useRef<FocusRefMap>({})
  const sectionOffsetRef = useRef({
    hero: 0,
    quick: 0,
    quickHeight: 0,
    songlists: 0,
    songlistsHeight: 0,
    boards: 0,
    boardsHeight: 0,
  })
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const mountedRef = useRef(true)
  const queueFocusRefresh = useTVFocusRefresh()

  const clearFocusRetryTimer = useCallback(() => {
    if (focusRetryTimerRef.current) {
      clearTimeout(focusRetryTimerRef.current)
      focusRetryTimerRef.current = null
    }
  }, [])

  const focusContentPrimary = useCallback(() => {
    clearFocusRetryTimer()
    let attempts = 0
    const tryFocus = () => {
      if (!mountedRef.current || isTVDialogActive() || isTVPactModalVisible()) return
      // 冷启动时 TVRemoteFocusController 可能尚未跑完 320ms scope 激活，排队等待而不提前放弃
      if (!isActiveTVFocusScope(componentId)) {
        if (++attempts < 16 && pendingFocusContentRef.current) {
          focusRetryTimerRef.current = setTimeout(tryFocus, 65)
        }
        return
      }
      const node = contentPrimaryNodeRef.current
      if (!node) {
        if (++attempts < 16 && pendingFocusContentRef.current) {
          focusRetryTimerRef.current = setTimeout(tryFocus, 65)
        }
        return
      }
      void focusTVTargetByRef(node).then(ok => {
        if (ok) {
          pendingFocusContentRef.current = false
        } else if (++attempts < 16 && mountedRef.current && pendingFocusContentRef.current) {
          focusRetryTimerRef.current = setTimeout(tryFocus, 70)
        }
      })
    }
    requestAnimationFrame(tryFocus)
  }, [clearFocusRetryTimer, componentId])

  const handlePrimaryFocusNodeChange = useCallback((node: TVTabFocusNode) => {
    contentPrimaryNodeRef.current = node
    const handle = node ? (findNodeHandle(node) ?? undefined) : undefined
    setContentPrimaryHandle(prev => (prev === handle ? prev : handle))
    if (node && pendingFocusContentRef.current && pactAcceptedRef.current && !isTVPactModalVisible()) {
      focusContentPrimary()
    }
  }, [focusContentPrimary])

  const handleRegisterScrollTop = useCallback((fn: (() => void) | null) => {
    scrollTopCallbackRef.current = fn
  }, [])

  const switchActiveTab = useCallback((nextTab: TVStartupTab, options?: TVMainTabRequestOptions) => {
    const focusContent = Boolean(options?.focusContent)
    if (options?.searchKeyword) {
      setPendingSearchKeyword(options.searchKeyword)
    }
    if (nextTab === activeTabRef.current) {
      if (focusContent) {
        pendingFocusContentRef.current = true
        focusContentPrimary()
      }
      return
    }
    pendingFocusContentRef.current = focusContent
    if (!focusContent) {
      clearFocusRetryTimer()
    }
    contentPrimaryNodeRef.current = null
    setContentPrimaryHandle(undefined)
    const updated = resolveNextMountedTabs({
      prev: mountedTabsRef.current,
      nextTab,
      smoothMode: isSmoothModeRef.current,
    })
    if (updated !== mountedTabsRef.current) {
      mountedTabsRef.current = updated
      setMountedTabs(updated)
    }
    activeTabRef.current = nextTab
    setActiveTab(nextTab)
  }, [clearFocusRetryTimer, focusContentPrimary])

  // 切换到流畅模式时立即清理已隐藏的非首页重 Tab，释放低端电视内存与原生视图树
  useEffect(() => {
    if (!isSmoothMode) return
    const pruned = resolveNextMountedTabs({
      prev: mountedTabsRef.current,
      nextTab: activeTabRef.current,
      smoothMode: true,
    })
    if (pruned !== mountedTabsRef.current) {
      mountedTabsRef.current = pruned
      setMountedTabs(pruned)
    }
  }, [isSmoothMode])

  // 注册主壳 Tab 切换桥（供手机扫码远程搜歌、冷启动自动更新弹窗等跨模块无缝直达）
  useEffect(() => {
    return registerTVMainTabHost({
      componentId,
      getActiveTab: () => activeTabRef.current,
      switchTab: switchActiveTab,
    })
  }, [componentId, switchActiveTab])

  useEffect(() => { setComponentId(COMPONENT_IDS.home, componentId) }, [componentId])
  useEffect(() => {
    mountedRef.current = true
    const refreshTimer = setTimeout(() => { queueFocusRefresh() }, 220)
    // 冷启动兜底：刚好晚于 TVRemoteFocusController 的 320ms 初始化窗口，确保首焦点稳落内容区
    const coldFocusTimer = setTimeout(() => {
      if (mountedRef.current && pendingFocusContentRef.current && pactAcceptedRef.current && !isTVPactModalVisible()) {
        focusContentPrimary()
      }
    }, 380)
    return () => {
      mountedRef.current = false
      clearTimeout(refreshTimer)
      clearTimeout(coldFocusTimer)
      clearFocusRetryTimer()
    }
  }, [clearFocusRetryTimer, focusContentPrimary, queueFocusRefresh])

  // 「推荐」Tab 激活时同步上报 Hero 首钮作为内容区入口焦点，并注册回顶滚动回调
  const scrollToHero = useCallback((animated = true) => {
    scrollYRef.current = 0
    contentScrollRef.current?.scrollTo({ y: 0, animated })
  }, [])

  useEffect(() => {
    if (activeTab !== 'home') return
    scrollTopCallbackRef.current = () => { scrollToHero(true) }
    const reportHomePrimary = () => {
      const node = playFocus.ref.current as FocusNode
      if (node) handlePrimaryFocusNodeChange(node)
    }
    reportHomePrimary()
    requestAnimationFrame(reportHomePrimary)
    const timer = setTimeout(() => {
      reportHomePrimary()
      queueFocusRefresh()
    }, 180)
    return () => {
      clearTimeout(timer)
      if (activeTabRef.current !== 'home') scrollTopCallbackRef.current = null
    }
  }, [activeTab, handlePrimaryFocusNodeChange, playFocus.ref, queueFocusRefresh, scrollToHero])

  const handleAcceptPact = useCallback(() => {
    pactAcceptedRef.current = true
    updateSetting({ 'tv.pactAccepted': true, 'common.isAgreePact': true })
    const decision = resolveStartupTabAction({
      pactAccepted: true,
      startupTab: resolveTVStartupTab(settingState.setting['tv.startupTab']),
      alreadyConsumedThisSession: startupTabConsumedThisSession,
    })
    if (decision.consumeSession) {
      startupTabConsumedThisSession = true
      if (decision.targetTab && decision.targetTab !== activeTabRef.current) {
        switchActiveTab(decision.targetTab, { focusContent: true })
        return
      }
    }
    pendingFocusContentRef.current = true
    requestAnimationFrame(() => {
      if (!mountedRef.current) return
      queueFocusRefresh()
      focusContentPrimary()
    })
  }, [focusContentPrimary, queueFocusRefresh, switchActiveTab])

  // 首次同意版权协议后（TVPactModal 卸载完成后的 commit），把焦点送进首屏内容首焦点
  useEffect(() => {
    if (!pactAccepted || !pendingFocusContentRef.current) return
    const timer = setTimeout(() => {
      if (mountedRef.current && pendingFocusContentRef.current && !isTVPactModalVisible()) {
        focusContentPrimary()
      }
    }, 120)
    return () => { clearTimeout(timer) }
  }, [focusContentPrimary, pactAccepted])
  useEffect(() => {
    const decision = resolveStartupTabAction({
      pactAccepted,
      startupTab,
      alreadyConsumedThisSession: startupTabConsumedThisSession,
    })
    if (!decision.consumeSession) return
    startupTabConsumedThisSession = true
    if (decision.targetTab && decision.targetTab !== activeTabRef.current) {
      switchActiveTab(decision.targetTab, { focusContent: true })
    } else if (pendingFocusContentRef.current) {
      focusContentPrimary()
    }
  }, [focusContentPrimary, pactAccepted, startupTab, switchActiveTab])

  // 切页轻淡入（仅标准流光特效启用；流畅模式直接满不透明度切换，避免 Mali-G31 整屏离屏层分配）
  const tabFadeOpacity = useRef(new Animated.Value(1)).current
  const tabFadeInitializedRef = useRef(false)
  useEffect(() => {
    if (!tabFadeInitializedRef.current) {
      tabFadeInitializedRef.current = true
      return
    }
    if (isSmoothModeRef.current) {
      tabFadeOpacity.setValue(1)
      return
    }
    tabFadeOpacity.setValue(0.84)
    Animated.timing(tabFadeOpacity, {
      toValue: 1,
      duration: 85,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start()
  }, [activeTab, tabFadeOpacity])

  useEffect(() => {
    markTVHomeReady()
  }, [])

  useEffect(() => {
    syncBootSplashPrefs(Boolean(bootAnimation), rawThemeMode, legacyLightTheme)
  }, [bootAnimation, legacyLightTheme, rawThemeMode])

  useEffect(() => {
    if (activeTab === 'home') queueFocusRefresh()
  }, [activeTab, queueFocusRefresh, quickSlotIds, showHomeQuickCards])

  // 顶栏横向移动只更新光标记录，绝不自动挂载/卸载下方页面；按 OK 键（或触屏点击）才正式切页
  const handleTopTabFocus = useCallback((tabId: string) => {
    focusedTabIdRef.current = tabId as TVStartupTab
  }, [])

  const handleTopTabBlur = useCallback((tabId: string) => {
    if (focusedTabIdRef.current === tabId) {
      focusedTabIdRef.current = null
    }
  }, [])

  const handleTopTabPress = useCallback((pressedTabId: TVStartupTab) => {
    const action = resolveTVTopBarPressAction({
      activeTab: activeTabRef.current,
      pressedTabId,
    })
    if (action.type === 'focusContent') {
      pendingFocusContentRef.current = true
      focusContentPrimary()
      return
    }
    switchActiveTab(action.targetTab, { focusContent: true })
  }, [focusContentPrimary, switchActiveTab])

  // 大厂三段式返回键：内容区 → 滚顶并回顶栏；非主 Tab 顶栏 → 回主 Tab 顶栏；主 Tab 顶栏 → 退出确认框
  const handleShellBack = useCallback((): boolean => {
    if (isTVPactModalVisible()) return true
    const isTopBarFocused = Boolean(focusedTabIdRef.current) ||
      Object.values(tabRefsMap.current).some(node => isTVTargetRefFocused(node))
    const homeTab = resolveTVStartupTab(settingState.setting['tv.startupTab'])
    const action = resolveTVShellBackAction({
      activeTab: activeTabRef.current,
      homeTab,
      isTopBarFocused,
    })

    if (action.type === 'focusTopBar') {
      clearFocusRetryTimer()
      pendingFocusContentRef.current = false
      scrollTopCallbackRef.current?.()
      const currentTabNode = tabRefsMap.current[activeTabRef.current] ?? activeTabFocus.current
      if (currentTabNode) void focusTVTargetByRef(currentTabNode)
      return true
    }

    if (action.type === 'switchHomeTab') {
      switchActiveTab(action.targetTab, { focusContent: false })
      requestAnimationFrame(() => {
        const targetTabNode = tabRefsMap.current[action.targetTab]
        if (targetTabNode) void focusTVTargetByRef(targetTabNode)
      })
      return true
    }

    showTVDialog({
      title: '退出 ZL-Music',
      message: playerState.isPlay
        ? '当前正在播放音乐，确定要退出应用吗？'
        : '确定要退出 ZL-Music 吗？',
      buttons: [
        { label: '继续使用', tone: 'dark' },
        {
          label: '退出应用',
          tone: 'primary',
          autoFocus: true,
          onPress: () => { exitApp('TV 用户确认退出应用') },
        },
      ],
    })
    return true
  }, [clearFocusRetryTimer, switchActiveTab])

  const isTV = getCachedIsTV()
  useBackHandler(useCallback(() => (isTV ? false : handleShellBack()), [handleShellBack, isTV]))
  useEffect(() => {
    if (!isTV) return
    return registerTVBack({ z: 10, componentId, handler: handleShellBack })
  }, [componentId, handleShellBack, isTV])

  // 冷启动 10 秒自动静默检查更新（v1.9.28 / v1.9.31 升级）
  useEffect(() => {
    if (!shouldRunStartupAutoUpdate({
      pactAccepted,
      autoCheckUpdate,
      alreadyCheckedThisSession: startupUpdateCheckedThisSession,
    })) return

    let cancelled = false
    let deferTimer: ReturnType<typeof setTimeout> | null = null

    const timer = setTimeout(() => {
      if (cancelled || !mountedRef.current || startupUpdateCheckedThisSession) return
      if (!settingState.setting['tv.pactAccepted'] || !settingState.setting['tv.autoCheckUpdate']) return
      if (isTVPactModalVisible() || isTVUpdateDownloading()) return

      startupUpdateCheckedThisSession = true
      void checkTVUpdate().then(result => {
        if (cancelled || !mountedRef.current || !result.hasUpdate || !result.info || isTVUpdateDownloading()) return
        const latestInfo = result.info
        if (!shouldShowAutoUpdatePrompt(latestInfo.version, settingState.setting['tv.ignoredUpdateVersion'])) return

        let tries = 0
        const presentWhenIdle = () => {
          if (cancelled || !mountedRef.current || isTVUpdateDownloading()) return
          // 不仅检查 TVDialog，也检查 isTVDialogActive()（避免在全屏歌词或二维码弹层期间叠弹）
          if (isTVDialogVisible() || isTVDialogActive() || isTVPactModalVisible()) {
            if (++tries > 10) return
            deferTimer = setTimeout(presentWhenIdle, 2000)
            return
          }
          showTVDialog({
            title: `发现新版本 v${latestInfo.version}`,
            message: buildTVUpdateDialogMessage({
              currentVersion: latestInfo.currentVersion,
              version: latestInfo.version,
              sizeBytes: latestInfo.asset.size,
              body: latestInfo.body,
              fromSettings: false,
            }),
            qrCode: {
              url: resolveTVUpdateQrUrl(latestInfo.releaseUrl),
              title: '扫码查看详细更新',
              caption: 'GitHub Releases · 项目主页',
            },
            buttons: [
              {
                label: '忽略',
                tone: 'dark',
                onPress: () => {
                  updateSetting({ 'tv.ignoredUpdateVersion': latestInfo.version })
                },
              },
              {
                label: '去更新',
                tone: 'primary',
                autoFocus: true,
                onPress: () => {
                  if (settingState.setting['tv.ignoredUpdateVersion']) {
                    updateSetting({ 'tv.ignoredUpdateVersion': '' })
                  }
                  setPendingTVUpdateAction({ info: latestInfo, autoDownload: true })
                  if (isTVSettingsScreenActive()) {
                    global.app_event.tvPendingUpdateReady()
                    return
                  }
                  requestTVMainTab('settings', { focusContent: true })
                },
              },
            ],
          })
        }
        presentWhenIdle()
      }).catch(() => { })
    }, STARTUP_UPDATE_DELAY_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
      if (deferTimer) clearTimeout(deferTimer)
    }
  }, [autoCheckUpdate, componentId, pactAccepted])

  useTVRemoteActions({
    playPause: () => {
      if (isTVPactModalVisible()) return
      if (playerState.musicInfo.id) {
        if (activeTabRef.current === 'home') togglePlay()
        pushTVPlayerScreen(componentId)
        return
      }
      switchActiveTab('search', { focusContent: true })
    },
  }, componentId)

  // 首页快捷入口实时数量订阅（隐藏/压栈期间仅暂存最新快照，回到推荐页再一次提交，避免级联重渲染）
  const pendingRecentPlaysRef = useRef<LX.Music.MusicInfoOnline[] | null>(null)
  const pendingFollowedSingersRef = useRef<TVSingerSummary[] | null>(null)
  const loveDirtyRef = useRef(false)
  const syncLoveSummaryRef = useRef<(() => Promise<void>) | null>(null)

  useEffect(() => subscribeTVRecentPlays(list => {
    if (homeVisibleRef.current) setRecentPlays(list)
    else pendingRecentPlaysRef.current = list
  }), [])
  useEffect(() => subscribeFollowedSingers(list => {
    if (homeVisibleRef.current) setFollowedSingers(list)
    else pendingFollowedSingersRef.current = list
  }), [])
  useEffect(() => {
    let alive = true
    const syncLoveSummary = async() => {
      try {
        const list = await getListMusics(LIST_IDS.LOVE)
        if (!alive) return
        const cover = list.find(m => m.meta?.picUrl)?.meta?.picUrl ?? null
        setLoveSummary({
          count: list.length,
          firstSongName: list[0]?.name ?? '',
          cover,
        })
      } catch { /* ignore */ }
    }
    syncLoveSummaryRef.current = syncLoveSummary
    void syncLoveSummary()
    const onMusicUpdate = (ids: string[]) => {
      if (!Array.isArray(ids) || !ids.includes(LIST_IDS.LOVE)) return
      if (homeVisibleRef.current) void syncLoveSummary()
      else loveDirtyRef.current = true
    }
    global.app_event.on('myListMusicUpdate', onMusicUpdate)
    return () => {
      alive = false
      if (syncLoveSummaryRef.current === syncLoveSummary) syncLoveSummaryRef.current = null
      global.app_event.off('myListMusicUpdate', onMusicUpdate)
    }
  }, [])
  useEffect(() => {
    if (!homeVisible) return
    if (pendingRecentPlaysRef.current) {
      setRecentPlays(pendingRecentPlaysRef.current)
      pendingRecentPlaysRef.current = null
    }
    if (pendingFollowedSingersRef.current) {
      setFollowedSingers(pendingFollowedSingersRef.current)
      pendingFollowedSingersRef.current = null
    }
    if (loveDirtyRef.current) {
      loveDirtyRef.current = false
      void syncLoveSummaryRef.current?.()
    }
  }, [homeVisible])

  // 排行榜推荐源跟随排行榜页选择（09-22 老板需求）：
  // 启动期已在 app.ts 单次 multiGet 预热至内存缓存，首帧同步命中彻底消除先发 'kw' 再重刷的双请求抖动
  const [boardSource, setBoardSource] = useState<LX.OnlineSource | null>(() => {
    const cached = getCachedTVBoardSource()
    return cached && songlistState.sources.includes(cached) ? cached : null
  })
  const readBoardSource = useCallback(() => {
    const cached = getCachedTVBoardSource()
    if (cached !== undefined) {
      if (cached && songlistState.sources.includes(cached)) {
        setBoardSource(prev => {
          if (prev && prev !== cached) setSonglistPage(1)
          return cached
        })
      }
      return
    }
    void getData<LX.OnlineSource>('tv_board_source').then(saved => {
      if (saved && songlistState.sources.includes(saved)) {
        setCachedTVBoardSource(saved)
        setBoardSource(prev => {
          if (prev && prev !== saved) setSonglistPage(1)
          return saved
        })
      }
    }).catch(() => { })
  }, [])
  useEffect(() => {
    if (activeTab === 'home') readBoardSource()
  }, [activeTab, readBoardSource])
  const songlistSource = boardSource ?? songlistState.sources[0]
  const sortId = songlistSource ? songlistState.sortList[songlistSource]?.[0]?.id : ''

  const [songlistsError, setSonglistsError] = useState(false)
  const [hotBoardsError, setHotBoardsError] = useState(false)
  const [songlistRetryNonce, setSonglistRetryNonce] = useState(0)
  const [boardsRetryNonce, setBoardsRetryNonce] = useState(0)
  const pendingRefreshToastRef = useRef(false)

  useEffect(() => {
    let mounted = true
    setSonglistsLoading(true)
    setSonglistsError(false)
    const load = async() => {
      try {
        if (!songlistSource || !sortId) {
          if (mounted) setSonglists([])
          return
        }
        const songlistResult = await getSonglist(songlistSource, '', sortId, songlistPage)
        if (!mounted) return
        if (!songlistResult.list.length && songlistPage > 1) {
          setSonglistPage(1)
          return
        }
        setSonglists(songlistResult.list.slice(0, 12))
        if (pendingRefreshToastRef.current) {
          pendingRefreshToastRef.current = false
          showTVToast('已为你换一批推荐歌单')
        }
      } catch {
        if (!mounted) return
        setSonglists([])
        setSonglistsError(true)
        if (pendingRefreshToastRef.current) {
          pendingRefreshToastRef.current = false
          showTVToast('推荐歌单加载失败，请重试', { tone: 'warn' })
        }
      } finally {
        if (mounted) setSonglistsLoading(false)
      }
    }
    void load()
    return () => { mounted = false }
  }, [songlistPage, songlistRetryNonce, songlistSource, sortId])

  // 首页底部「热门榜单精选」：跟随当前推荐音源拉取官方榜 + 官方封面/热歌预览
  useEffect(() => {
    let mounted = true
    if (!songlistSource) return
    setHotBoardsLoading(true)
    setHotBoardsError(false)
    setBoardMetas(getCachedBoardMetas(songlistSource))
    void getBoardsList(songlistSource).then(list => {
      if (!mounted) return
      setHotBoards(list.slice(0, 8))
    }).catch(() => {
      if (mounted) {
        setHotBoards([])
        setHotBoardsError(true)
      }
    }).finally(() => {
      if (mounted) setHotBoardsLoading(false)
    })
    void getBoardMetas(songlistSource).then(metas => {
      if (mounted && metas) setBoardMetas(metas)
    }).catch(() => { })
    return () => { mounted = false }
  }, [boardsRetryNonce, songlistSource])

  const handleCycleHomeSource = useCallback(() => {
    const sources = songlistState.sources
    if (!sources.length) return
    const curIdx = sources.indexOf(songlistSource)
    const nextSource = sources[(curIdx + 1) % sources.length]
    pendingRefreshToastRef.current = false
    setBoardSource(nextSource)
    setSonglistPage(1)
    setCachedTVBoardSource(nextSource)
    void saveData('tv_board_source', nextSource).catch(() => { })
    showTVToast(`推荐源已切换为 ${getSourceName(nextSource)}`)
  }, [songlistSource])

  const handleRefreshHomeSonglists = useCallback(() => {
    pendingRefreshToastRef.current = true
    setSonglistPage(prev => (prev >= 4 ? 1 : prev + 1))
  }, [])

  // 性能关键：ref 回调必须保持稳定引用，并且只在「节点真的换了」时才触发刷新。
  const cardRefCallbacks = useRef<Record<string, (node: FocusNode) => void>>({})
  const notifiedCardNodes = useRef<Record<string, FocusNode>>({})
  const boardCardRefCallbacks = useRef<Record<string, (node: FocusNode) => void>>({})
  const notifiedBoardCardNodes = useRef<Record<string, FocusNode>>({})

  const getCardRefCallback = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let callback = cardRefCallbacks.current[cacheKey]
    if (!callback) {
      callback = (node: FocusNode) => {
        cardRefs.current[key] = node
        if (!node) return
        const needSyncFirst = syncFirst && firstCardFocus.ref.current !== node
        if (needSyncFirst) firstCardFocus.ref.current = node as any
        const freshNode = notifiedCardNodes.current[key] !== node
        if (freshNode) notifiedCardNodes.current[key] = node
        if (freshNode || needSyncFirst) queueFocusRefresh()
      }
      cardRefCallbacks.current[cacheKey] = callback
    }
    return callback
  }

  const getBoardCardRefCallback = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let callback = boardCardRefCallbacks.current[cacheKey]
    if (!callback) {
      callback = (node: FocusNode) => {
        boardCardRefs.current[key] = node
        if (!node) return
        const needSyncFirst = syncFirst && firstBoardFocus.ref.current !== node
        if (needSyncFirst) firstBoardFocus.ref.current = node as any
        const freshNode = notifiedBoardCardNodes.current[key] !== node
        if (freshNode) notifiedBoardCardNodes.current[key] = node
        if (freshNode || needSyncFirst) queueFocusRefresh()
      }
      boardCardRefCallbacks.current[cacheKey] = callback
    }
    return callback
  }

  const getActiveTabHandle = () => (activeTabFocus.current ? findNodeHandle(activeTabFocus.current) : null)
  const getCardHandle = (key?: string | null) => (key && cardRefs.current[key] ? findNodeHandle(cardRefs.current[key]) : null)
  const getBoardCardHandle = (key?: string | null) => (key && boardCardRefs.current[key] ? findNodeHandle(boardCardRefs.current[key]) : null)

  const scrollToSection = useCallback((section: 'quick' | 'songlists' | 'boards', animated = true) => {
    const scroller = contentScrollRef.current
    if (!scroller) return
    const top = section === 'quick'
      ? sectionOffsetRef.current.quick
      : section === 'songlists'
        ? sectionOffsetRef.current.songlists
        : sectionOffsetRef.current.boards
    const height = section === 'quick'
      ? sectionOffsetRef.current.quickHeight
      : section === 'songlists'
        ? sectionOffsetRef.current.songlistsHeight
        : sectionOffsetRef.current.boardsHeight
    const viewport = viewportHRef.current
    const margin = tvSize(18)
    if (viewport > 0 && height > 0) {
      const bottom = top + height
      const y = scrollYRef.current
      if (bottom > y + viewport - margin) {
        const targetY = Math.min(Math.max(0, top - margin), Math.max(0, bottom - viewport + margin))
        scrollYRef.current = targetY
        scroller.scrollTo({ y: targetY, animated })
      } else if (top < y + margin) {
        const targetY = Math.max(0, top - margin)
        scrollYRef.current = targetY
        scroller.scrollTo({ y: targetY, animated })
      }
      return
    }
    const targetY = Math.max(0, top - margin)
    scrollYRef.current = targetY
    scroller.scrollTo({ y: targetY, animated })
  }, [])
  const handleHeroFocusChange = useCallback((focused: boolean) => {
    if (focused) scrollToHero()
  }, [scrollToHero])
  const handleQuickFocusChange = useCallback((focused: boolean) => {
    if (focused) scrollToSection('quick')
  }, [scrollToSection])
  const handleSonglistFocusChange = useCallback((focused: boolean) => {
    if (focused) scrollToSection('songlists')
  }, [scrollToSection])
  const handleBoardFocusChange = useCallback((focused: boolean) => {
    if (focused) scrollToSection('boards')
  }, [scrollToSection])

  // 进入二级页（播放页 / 详情页 / 歌手页 / 播放列表 / 改名页）前记住原焦点，退回主壳时原位无损恢复
  useNavigationComponentDidDisappear(componentId, useCallback(() => {
    setScreenVisible(false)
    const current = getActiveTVTargetRef() as FocusNode
    if (current) lastFocusedNodeBeforeLeaveRef.current = current
  }, []))

  // 从二级页返回主壳时保留当前 Tab，并按优先级恢复焦点：待落内容首焦点 > 离屏前原位焦点 > 内容首焦点
  useNavigationComponentDidAppear(componentId, useCallback(() => {
    setScreenVisible(true)
    if (activeTabRef.current === 'home') {
      readBoardSource()
    }
    queueFocusRefresh()
    if (!pactAcceptedRef.current || isTVPactModalVisible()) return
    if (pendingFocusContentRef.current) {
      focusContentPrimary()
      return
    }
    const savedNode = lastFocusedNodeBeforeLeaveRef.current
    if (!savedNode) return
    requestAnimationFrame(() => {
      if (!mountedRef.current || !isActiveTVFocusScope(componentId) || isTVDialogActive()) return
      void focusTVTargetByRef(savedNode).then(ok => {
        if (!ok && mountedRef.current && isActiveTVFocusScope(componentId) && !isTVDialogActive()) {
          const fallback = contentPrimaryNodeRef.current ?? tabRefsMap.current[activeTabRef.current]
          if (fallback) void focusTVTargetByRef(fallback)
        }
      })
    })
  }, [componentId, focusContentPrimary, queueFocusRefresh, readBoardSource]))

  const openSonglist = (songlist: ListInfoItem) => {
    pushTVDetailScreen(componentId, { type: 'songlist', id: songlist.id, source: songlist.source, title: songlist.name, subtitle: songlist.desc ?? songlist.author, songlist })
  }

  const openBoard = useCallback((board: BoardItem) => {
    const meta = boardMetas[String(board.bangid)]
    pushTVDetailScreen(componentId, {
      type: 'board',
      id: board.id,
      source: songlistSource,
      title: board.name,
      subtitle: meta?.updateTip ? meta.updateTip : `${getSourceName(songlistSource)} 官方榜`,
      cover: meta?.cover ?? null,
      playCount: meta?.playCount,
      board,
    })
  }, [boardMetas, componentId, songlistSource])
  const homeCardActionsRef = useRef<TVHomeCardActions>({
    onSonglistPress: openSonglist,
    onBoardPress: openBoard,
  })
  homeCardActionsRef.current.onSonglistPress = openSonglist
  homeCardActionsRef.current.onBoardPress = openBoard

  const tabs = useMemo(
    () => createTVTabs(componentId, activeTab, handleTopTabPress),
    [activeTab, componentId, handleTopTabPress],
  )

  const heroTitle = musicInfo.name || tvText.livingRoom
  const heroSubtitle = musicInfo.id
    ? `${musicInfo.singer || tvText.unknownSinger}${dot}${isPlay ? tvText.playing : tvText.paused}`
    : tvText.allMusicDesc
  const topRisingBoard = useMemo(
    () => hotBoards.find(b => /飙升|热歌|流行|新歌/.test(b.name)) ?? hotBoards[0] ?? null,
    [hotBoards],
  )
  const hasSonglists = songlists.length > 0
  const hasHotBoards = hotBoards.length > 0
  const playHandle = playFocus.getNodeHandle() ?? undefined
  const queueHandle = queueFocus.getNodeHandle() ?? undefined
  const searchHandle = searchFocus.getNodeHandle() ?? undefined
  const quick0Handle = quick0Focus.getNodeHandle() ?? undefined
  const quick1Handle = quick1Focus.getNodeHandle() ?? undefined
  const quick2Handle = quick2Focus.getNodeHandle() ?? undefined
  const quick3Handle = quick3Focus.getNodeHandle() ?? undefined
  const switchSourceHandle = switchSourceFocus.getNodeHandle() ?? undefined
  const refreshBatchHandle = refreshBatchFocus.getNodeHandle() ?? undefined
  const firstSonglistHandle = hasSonglists ? (firstCardFocus.getNodeHandle() ?? undefined) : undefined
  const firstBoardHandle = hasHotBoards ? (firstBoardFocus.getNodeHandle() ?? undefined) : undefined
  const songlistRetryHandle = songlistRetryFocus.getNodeHandle() ?? undefined
  const boardRetryHandle = boardRetryFocus.getNodeHandle() ?? undefined
  const songlistSourceLabel = getSourceName(songlistSource)

  const handlePendingSearchConsumed = useCallback(() => {
    setPendingSearchKeyword(null)
  }, [])

  const handleOpenPlayer = useCallback(() => {
    pushTVPlayerScreen(componentId)
  }, [componentId])

  const risingBoardMeta = topRisingBoard ? boardMetas[String(topRisingBoard.bangid)] : undefined
  const quickRefsBySlot = useMemo(
    () => [quick0Focus.ref, quick1Focus.ref, quick2Focus.ref, quick3Focus.ref],
    [quick0Focus.ref, quick1Focus.ref, quick2Focus.ref, quick3Focus.ref],
  )
  const quickHandlesBySlot = useMemo(
    () => (showHomeQuickCards ? [quick0Handle, quick1Handle, quick2Handle, quick3Handle] : []),
    [quick0Handle, quick1Handle, quick2Handle, quick3Handle, showHomeQuickCards],
  )
  const quickEntries = useMemo(() => {
    const latestRecent = recentPlays[0]
    const recentSub = recentPlays.length > 0
      ? (latestRecent?.name ? `${latestRecent.name} · ${recentPlays.length} 首` : `${recentPlays.length} 首历史`)
      : '记录最近听过的歌'
    const loveSub = loveSummary.count > 0
      ? (loveSummary.firstSongName ? `${loveSummary.firstSongName} · ${loveSummary.count} 首` : `${loveSummary.count} 首收藏`)
      : '点亮红心珍藏旋律'
    const singerSub = followedSingers.length > 0
      ? `${followedSingers[0].name}${followedSingers.length > 1 ? ` 等 ${followedSingers.length} 位` : ''}`
      : '发现喜欢的歌手'
    const risingFirstTrack = risingBoardMeta?.tracks?.[0]?.name ?? ''
    const risingSub = topRisingBoard
      ? (risingFirstTrack ? `${topRisingBoard.name} · ${risingFirstTrack}` : topRisingBoard.name)
      : '实时流行风向'
    const firstBoardMeta = hotBoards[0] ? boardMetas[String(hotBoards[0].bangid)] : undefined
    const sourceLabel = getSourceName(songlistSource)
    const upHandles = [playHandle, playHandle, queueHandle ?? playHandle, searchHandle ?? queueHandle ?? playHandle]

    const buildSlot = (slotId: TVHomeQuickSlotId, slotIndex: number) => {
      const base = {
        id: slotId,
        ref: quickRefsBySlot[slotIndex],
        handle: quickHandlesBySlot[slotIndex],
        upHandle: upHandles[slotIndex],
      }
      switch (slotId) {
        case 'recent':
          return {
            ...base,
            title: '最近播放',
            subtitle: recentSub,
            cover: latestRecent?.meta?.picUrl ? latestRecent.meta.picUrl : null,
            onPress: () => {
              pushTVDetailScreen(componentId, {
                type: 'recent',
                id: 'tv_recent_plays',
                title: '最近播放',
                subtitle: '最近听过的歌曲',
              })
            },
          }
        case 'love':
          return {
            ...base,
            title: '我的收藏',
            subtitle: loveSub,
            cover: loveSummary.cover,
            onPress: () => {
              pushTVDetailScreen(componentId, {
                type: 'userlist',
                id: LIST_IDS.LOVE,
                title: '我的收藏',
                subtitle: '收藏',
                userlist: { id: LIST_IDS.LOVE, name: '我的收藏', locationUpdateTime: null } as unknown as LX.List.UserListInfo,
              })
            },
          }
        case 'followed_singers':
          return {
            ...base,
            title: '关注歌手',
            subtitle: singerSub,
            cover: followedSingers[0]?.avatar ? followedSingers[0].avatar : null,
            onPress: () => {
              setPendingMusicHallTarget({ tab: 'singer', singerFilter: followedSingers.length > 0 ? 'followed' : 'hot' })
              switchActiveTab('new', { focusContent: true })
            },
          }
        case 'rising_chart':
          return {
            ...base,
            title: '飙升热榜',
            subtitle: risingSub,
            cover: risingBoardMeta?.cover ? risingBoardMeta.cover : null,
            onPress: () => {
              if (topRisingBoard) {
                openBoard(topRisingBoard)
                return
              }
              setPendingMusicHallTarget({ tab: 'rank' })
              switchActiveTab('new', { focusContent: true })
            },
          }
        case 'music_rank':
          return {
            ...base,
            title: '官方排行',
            subtitle: hotBoards.length > 0 ? `${sourceLabel} · ${hotBoards.length} 个热门榜` : `${sourceLabel} 官方榜单`,
            cover: firstBoardMeta?.cover ? firstBoardMeta.cover : null,
            onPress: () => {
              setPendingMusicHallTarget({ tab: 'rank' })
              switchActiveTab('new', { focusContent: true })
            },
          }
        case 'music_singer':
          return {
            ...base,
            title: '热门歌手',
            subtitle: followedSingers.length > 0 ? `已关注 ${followedSingers.length} 位 · 发现更多` : '华语 / 欧美 / 日韩歌手',
            cover: followedSingers[0]?.avatar ? followedSingers[0].avatar : null,
            onPress: () => {
              setPendingMusicHallTarget({ tab: 'singer', singerFilter: 'hot' })
              switchActiveTab('new', { focusContent: true })
            },
          }
        case 'music_songlist':
          return {
            ...base,
            title: '分类歌单',
            subtitle: songlists[0]?.name ? `${sourceLabel} · ${songlists[0].name}` : `${sourceLabel} 精选歌单`,
            cover: songlists[0]?.img ? songlists[0].img : null,
            onPress: () => {
              setPendingMusicHallTarget({ tab: 'songlist' })
              switchActiveTab('new', { focusContent: true })
            },
          }
        case 'mylist':
          return {
            ...base,
            title: '我的歌单',
            subtitle: myUserListCount > 0 ? `${myUserListCount} 个自建歌单` : '管理与导入个人歌单',
            cover: loveSummary.cover,
            onPress: () => {
              switchActiveTab('mylist', { focusContent: true })
            },
          }
        case 'search':
          return {
            ...base,
            title: '搜索音乐',
            subtitle: '搜歌曲 · 歌手 · 歌单',
            cover: null,
            onPress: () => {
              switchActiveTab('search', { focusContent: true })
            },
          }
        case 'queue':
        default:
          return {
            ...base,
            title: '播放列表',
            subtitle: musicInfo.name ? `当前：${musicInfo.name}` : '查看待播队列',
            cover: musicInfo.pic ? musicInfo.pic : null,
            onPress: () => {
              pushTVQueueScreen(componentId)
            },
          }
      }
    }

    return quickSlotIds.map((slotId, slotIndex) => buildSlot(slotId, slotIndex))
  }, [
    boardMetas,
    componentId,
    followedSingers,
    hotBoards,
    loveSummary,
    musicInfo.name,
    musicInfo.pic,
    myUserListCount,
    openBoard,
    playHandle,
    queueHandle,
    quickHandlesBySlot,
    quickRefsBySlot,
    quickSlotIds,
    recentPlays,
    risingBoardMeta,
    searchHandle,
    songlistSource,
    songlists,
    switchActiveTab,
    topRisingBoard,
  ])

  const activeQuickUpHandle = showHomeQuickCards
    ? (quickHandlesBySlot[lastQuickIndexRef.current] ?? quick0Handle ?? playHandle)
    : playHandle

  return (
    <View style={styles.screenRoot}>
      <TVAppleScaffold image={isSmoothMode ? null : musicInfo.pic}>
        <TVTopTabs
          items={tabs}
          activeId={activeTab}
          nextFocusDown={contentPrimaryHandle ?? (activeTab === 'home' ? playHandle : undefined)}
          activeTabRef={activeTabFocus as any}
          tabRefsMap={tabRefsMap as any}
          onActiveTabReady={queueFocusRefresh}
          onTabFocus={handleTopTabFocus}
          onTabBlur={handleTopTabBlur}
          onOpenPlayer={handleOpenPlayer}
          screenVisible={screenVisible}
          disablePressBlur
          jsPreferredActiveTab
        />

        <Animated.View style={[styles.tabStage, { opacity: tabFadeOpacity }]}>
        {mountedTabs.home ? (
          <TVTabKeepAlive active={activeTab === 'home'}>
          <ScrollView
            ref={contentScrollRef}
            style={styles.homeScroll}
            contentContainerStyle={styles.homeScrollContent}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={80}
            onScroll={event => { scrollYRef.current = event.nativeEvent.contentOffset.y }}
            onLayout={event => { viewportHRef.current = event.nativeEvent.layout.height }}
          >
            <View onLayout={event => { sectionOffsetRef.current.hero = event.nativeEvent.layout.y }}>
              <TVHeroShelf
                kicker={musicInfo.id ? (isPlay ? '正在播放' : '已暂停') : tvText.todayRecommend}
                title={heroTitle}
                subtitle={heroSubtitle}
                image={musicInfo.pic}
                isPlaying={isPlay && screenVisible && activeTab === 'home'}
                liveProgress={Boolean(musicInfo.id)}
                liveProgressActive={screenVisible && activeTab === 'home' && Boolean(musicInfo.id)}
              >
                <TVButton ref={playFocus.ref as any} label={musicInfo.id ? '进入播放页' : tvText.viewSonglists} tone="dark" onTVFocusChange={handleHeroFocusChange} onPress={() => {
                  if (musicInfo.id) { pushTVPlayerScreen(componentId); return }
                  switchActiveTab('mylist', { focusContent: true })
                }} nextFocusUp={getActiveTabHandle() ?? playHandle} nextFocusLeft={playHandle} nextFocusRight={queueHandle ?? searchHandle ?? playHandle} nextFocusDown={(showHomeQuickCards ? quick0Handle : undefined) ?? switchSourceHandle ?? firstSonglistHandle ?? firstBoardHandle ?? playHandle} />
                <TVButton ref={queueFocus.ref as any} label={tvText.playlist} tone="dark" onTVFocusChange={handleHeroFocusChange} onPress={() => { pushTVQueueScreen(componentId) }} nextFocusUp={getActiveTabHandle() ?? queueHandle} nextFocusLeft={playHandle ?? queueHandle} nextFocusRight={searchHandle ?? queueHandle} nextFocusDown={(showHomeQuickCards ? (quick1Handle ?? quick0Handle) : undefined) ?? switchSourceHandle ?? firstSonglistHandle ?? firstBoardHandle ?? queueHandle} />
                <TVButton ref={searchFocus.ref as any} label={tvText.searchSong} tone="dark" onTVFocusChange={handleHeroFocusChange} onPress={() => { switchActiveTab('search', { focusContent: true }) }} nextFocusUp={getActiveTabHandle() ?? searchHandle} nextFocusLeft={queueHandle ?? playHandle ?? searchHandle} nextFocusRight={searchHandle} nextFocusDown={(showHomeQuickCards ? (quick2Handle ?? quick0Handle) : undefined) ?? switchSourceHandle ?? firstSonglistHandle ?? firstBoardHandle ?? searchHandle} />
              </TVHeroShelf>
            </View>

            {showHomeQuickCards ? (
            <View
              style={styles.quickRow}
              onLayout={event => {
                sectionOffsetRef.current.quick = event.nativeEvent.layout.y
                sectionOffsetRef.current.quickHeight = event.nativeEvent.layout.height
              }}
            >
              {quickEntries.map((entry, idx) => {
                const selfHandle = entry.handle
                const leftHandle = idx > 0 ? (quickEntries[idx - 1].handle ?? selfHandle) : selfHandle
                const rightHandle = idx < quickEntries.length - 1 ? (quickEntries[idx + 1].handle ?? selfHandle) : selfHandle
                // 全行严格逐层下行：任意快捷卡按 ↓ 都直达「音源切换 / 换一批」行，绝不跨行漏焦
                const downHandle = idx === quickEntries.length - 1
                  ? (refreshBatchHandle ?? switchSourceHandle ?? firstSonglistHandle ?? firstBoardHandle ?? selfHandle)
                  : (switchSourceHandle ?? refreshBatchHandle ?? firstSonglistHandle ?? firstBoardHandle ?? selfHandle)
                return (
                  <Focusable
                    key={`${idx}_${entry.id}`}
                    ref={entry.ref as any}
                    style={[
                      styles.quickCard,
                      {
                        backgroundColor: palette.isLight ? 'rgba(255,255,255,0.66)' : 'rgba(255,255,255,0.075)',
                        borderColor: palette.isLight ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.13)',
                      },
                    ]}
                    focusStyle={[
                      isSmoothMode ? null : styles.quickCardFocused,
                      {
                        backgroundColor: palette.focusSurfaceBg,
                        borderColor: palette.focusSurfaceBorder,
                      },
                    ]}
                    onTVFocusChange={focused => {
                      if (focused) lastQuickIndexRef.current = idx
                      handleQuickFocusChange(focused)
                    }}
                    onPress={entry.onPress}
                    nextFocusUp={entry.upHandle ?? getActiveTabHandle() ?? selfHandle}
                    nextFocusLeft={leftHandle}
                    nextFocusRight={rightHandle}
                    nextFocusDown={downHandle}
                  >
                    {focused => (
                      <>
                        <View
                          style={[
                            styles.quickArt,
                            entry.id === 'love'
                              ? styles.quickArtLove
                              : entry.id === 'recent'
                                ? styles.quickArtRecent
                                : entry.id === 'followed_singers' || entry.id === 'music_singer'
                                  ? styles.quickArtSinger
                                  : entry.id === 'rising_chart'
                                    ? styles.quickArtChart
                                    : entry.id === 'music_rank'
                                      ? styles.quickArtRank
                                      : entry.id === 'music_songlist'
                                        ? styles.quickArtSonglist
                                        : entry.id === 'mylist'
                                          ? styles.quickArtMyList
                                          : entry.id === 'search'
                                            ? styles.quickArtSearch
                                            : styles.quickArtQueue,
                          ]}
                        >
                          {entry.id === 'love' ? (
                            <>
                              {entry.cover ? (
                                <Image url={entry.cover} preferredSize={150} style={[styles.quickArtImg as ImageStyle, styles.quickArtLoveImg as ImageStyle]} resizeMode="cover" />
                              ) : null}
                              <View pointerEvents="none" style={styles.quickArtLoveGlowTop} />
                              <View pointerEvents="none" style={styles.quickArtLoveGlowBottom} />
                              <TVText style={styles.quickArtLoveHeart}>♥</TVText>
                            </>
                          ) : entry.cover ? (
                            <Image url={entry.cover} preferredSize={150} style={styles.quickArtImg as ImageStyle} resizeMode="cover" />
                          ) : entry.id === 'recent' ? (
                            <View pointerEvents="none" style={styles.quickVinylDisc}>
                              <View style={styles.quickVinylRing} />
                              <View style={styles.quickVinylCore} />
                            </View>
                          ) : entry.id === 'followed_singers' || entry.id === 'music_singer' ? (
                            <View pointerEvents="none" style={styles.quickSingerArt}>
                              <View style={styles.quickSingerGlow} />
                              <View style={styles.quickSingerHead} />
                              <View style={styles.quickSingerShoulders} />
                            </View>
                          ) : entry.id === 'search' ? (
                            <View pointerEvents="none" style={styles.quickSearchArt}>
                              <View style={styles.quickSearchLens} />
                              <View style={styles.quickSearchHandle} />
                            </View>
                          ) : entry.id === 'queue' || entry.id === 'mylist' || entry.id === 'music_songlist' ? (
                            <View pointerEvents="none" style={styles.quickLinesArt}>
                              <View style={[styles.quickLineBar, styles.quickLineBarLong]} />
                              <View style={[styles.quickLineBar, styles.quickLineBarMid]} />
                              <View style={[styles.quickLineBar, styles.quickLineBarShort]} />
                            </View>
                          ) : (
                            <View pointerEvents="none" style={styles.quickChartArt}>
                              <View style={styles.quickChartGlow} />
                              <View style={styles.quickChartBars}>
                                <View style={[styles.quickChartBar, styles.quickChartBar1]} />
                                <View style={[styles.quickChartBar, styles.quickChartBar2]} />
                                <View style={[styles.quickChartBar, styles.quickChartBar3]} />
                              </View>
                            </View>
                          )}
                        </View>
                        <View style={styles.quickCopy}>
                          <TVText
                            variant="cardTitle"
                            color={focused ? palette.focusSurfaceText : palette.text}
                            style={[styles.quickTitle, focused ? styles.quickTitleFocused : null]}
                            numberOfLines={1}
                          >
                            {entry.title}
                          </TVText>
                          <TVText
                            variant="caption"
                            color={focused ? palette.focusSurfaceSubtext : palette.subtext}
                            style={styles.quickSubtitle}
                            numberOfLines={1}
                          >
                            {entry.subtitle}
                          </TVText>
                        </View>
                        <TVText
                          variant="body"
                          color={focused ? palette.focusSurfaceAccent : palette.dimText}
                          style={[styles.quickChevron, focused ? styles.quickChevronFocused : null]}
                          allowFontScaling={false}
                        >
                          ›
                        </TVText>
                      </>
                    )}
                  </Focusable>
                )
              })}
            </View>
            ) : null}

            <View onLayout={event => {
              sectionOffsetRef.current.songlists = event.nativeEvent.layout.y
              sectionOffsetRef.current.songlistsHeight = event.nativeEvent.layout.height
            }}
            >
              <TVShelf
                title={tvText.recommendSonglist}
                subtitle={songlistSource ? `${getSourceName(songlistSource)} · 第 ${songlistPage} 批` : tvText.loading}
                headerRight={(
                  <>
                    <Focusable
                      ref={switchSourceFocus.ref as any}
                      style={[styles.shelfPill, { backgroundColor: palette.pillBg, borderColor: palette.border }]}
                      focusStyle={[isSmoothMode ? null : styles.shelfPillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                      onTVFocusChange={handleSonglistFocusChange}
                      onPress={handleCycleHomeSource}
                      nextFocusUp={activeQuickUpHandle ?? switchSourceHandle}
                      nextFocusLeft={switchSourceHandle}
                      nextFocusRight={refreshBatchHandle ?? switchSourceHandle}
                      nextFocusDown={firstSonglistHandle ?? firstBoardHandle ?? switchSourceHandle}
                    >
                      {focused => (
                        <TVText
                          variant="caption"
                          color={focused ? palette.focusText : palette.accentText}
                          style={[styles.shelfPillText, focused ? styles.quickTitleFocused : null]}
                        >
                          {`音源：${getSourceName(songlistSource)} ⇄`}
                        </TVText>
                      )}
                    </Focusable>
                    <Focusable
                      ref={refreshBatchFocus.ref as any}
                      style={[styles.shelfPill, { backgroundColor: palette.pillBg, borderColor: palette.border }]}
                      focusStyle={[isSmoothMode ? null : styles.shelfPillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                      onTVFocusChange={handleSonglistFocusChange}
                      onPress={handleRefreshHomeSonglists}
                      nextFocusUp={activeQuickUpHandle ?? refreshBatchHandle}
                      nextFocusLeft={switchSourceHandle ?? refreshBatchHandle}
                      nextFocusRight={refreshBatchHandle}
                      nextFocusDown={firstSonglistHandle ?? firstBoardHandle ?? refreshBatchHandle}
                    >
                      {focused => (
                        <TVText
                          variant="caption"
                          color={focused ? palette.focusText : palette.text}
                          style={[styles.shelfPillText, focused ? styles.quickTitleFocused : null]}
                        >
                          ↻ 换一批
                        </TVText>
                      )}
                    </Focusable>
                  </>
                )}
              >
                {songlistsLoading && !songlists.length ? (
                  <TVPosterShelfSkeleton count={5} />
                ) : songlistsError && !songlists.length ? (
                  <View style={styles.shelfRetryRow}>
                    <TVText variant="caption" color={palette.subtext}>推荐歌单加载失败，网络波动或音源暂时不可用</TVText>
                    <TVButton
                      ref={songlistRetryFocus.ref as any}
                      label="↻ 重新加载"
                      tone="dark"
                      onTVFocusChange={handleSonglistFocusChange}
                      onPress={() => { setSonglistRetryNonce(n => n + 1) }}
                      nextFocusUp={switchSourceHandle ?? refreshBatchHandle ?? activeQuickUpHandle ?? songlistRetryHandle}
                      nextFocusLeft={songlistRetryHandle}
                      nextFocusRight={songlistRetryHandle}
                      nextFocusDown={firstBoardHandle ?? boardRetryHandle ?? songlistRetryHandle}
                    />
                  </View>
                ) : (
                  songlists.map((item, index) => {
                    const key = `songlist_${item.source}_${item.id}`
                    const nextKey = songlists[index + 1] ? `songlist_${songlists[index + 1].source}_${songlists[index + 1].id}` : null
                    const prevKey = songlists[index - 1] ? `songlist_${songlists[index - 1].source}_${songlists[index - 1].id}` : null
                    const selfHandle = getCardHandle(key) ?? undefined
                    // 任意推荐歌单卡片按 ↑ 均先落到「音源切换 / 换一批」行，保证绝不绕过
                    const upHandle = index >= 3
                      ? (refreshBatchHandle ?? switchSourceHandle ?? activeQuickUpHandle ?? selfHandle)
                      : (switchSourceHandle ?? refreshBatchHandle ?? activeQuickUpHandle ?? selfHandle)
                    return (
                      <TVHomeSonglistCard
                        key={key}
                        item={item}
                        index={index}
                        bindRef={getCardRefCallback(key, index === 0)}
                        actionsRef={homeCardActionsRef}
                        onTVFocusChange={handleSonglistFocusChange}
                        nextFocusUp={upHandle}
                        nextFocusLeft={getCardHandle(prevKey) ?? selfHandle}
                        nextFocusRight={getCardHandle(nextKey) ?? selfHandle}
                        nextFocusDown={firstBoardHandle ?? boardRetryHandle ?? selfHandle}
                      />
                    )
                  })
                )}
              </TVShelf>
            </View>

            <View onLayout={event => {
              sectionOffsetRef.current.boards = event.nativeEvent.layout.y
              sectionOffsetRef.current.boardsHeight = event.nativeEvent.layout.height
            }}
            >
              <TVShelf
                title="热门榜单精选"
                subtitle={songlistSource ? `${getSourceName(songlistSource)} 官方实时榜` : tvText.loading}
              >
                {hotBoardsLoading && !hotBoards.length ? (
                  <TVPosterShelfSkeleton count={5} />
                ) : hotBoardsError && !hotBoards.length ? (
                  <View style={styles.shelfRetryRow}>
                    <TVText variant="caption" color={palette.subtext}>热门榜单加载失败，请稍后重试</TVText>
                    <TVButton
                      ref={boardRetryFocus.ref as any}
                      label="↻ 重新加载"
                      tone="dark"
                      onTVFocusChange={handleBoardFocusChange}
                      onPress={() => { setBoardsRetryNonce(n => n + 1) }}
                      nextFocusUp={firstSonglistHandle ?? songlistRetryHandle ?? switchSourceHandle ?? activeQuickUpHandle ?? boardRetryHandle}
                      nextFocusLeft={boardRetryHandle}
                      nextFocusRight={boardRetryHandle}
                      nextFocusDown={boardRetryHandle}
                    />
                  </View>
                ) : (
                  hotBoards.map((board, index) => {
                    const key = `home_board_${songlistSource}_${board.id}`
                    const prevKey = hotBoards[index - 1] ? `home_board_${songlistSource}_${hotBoards[index - 1].id}` : null
                    const nextKey = hotBoards[index + 1] ? `home_board_${songlistSource}_${hotBoards[index + 1].id}` : null
                    const selfHandle = getBoardCardHandle(key) ?? undefined
                    const meta = boardMetas[String(board.bangid)]
                    return (
                      <TVHomeBoardCard
                        key={key}
                        board={board}
                        index={index}
                        sourceLabel={songlistSourceLabel}
                        meta={meta}
                        bindRef={getBoardCardRefCallback(key, index === 0)}
                        actionsRef={homeCardActionsRef}
                        onTVFocusChange={handleBoardFocusChange}
                        nextFocusUp={firstSonglistHandle ?? songlistRetryHandle ?? switchSourceHandle ?? quick0Handle ?? selfHandle}
                        nextFocusLeft={getBoardCardHandle(prevKey) ?? selfHandle}
                        nextFocusRight={getBoardCardHandle(nextKey) ?? selfHandle}
                        nextFocusDown={selfHandle}
                      />
                    )
                  })
                )}
              </TVShelf>
            </View>
            <View style={styles.bottomSpace} />
          </ScrollView>
          </TVTabKeepAlive>
        ) : null}

        {mountedTabs.new ? (() => {
          const Panel = getLazyTabPanel('new')
          return (
            <TVTabKeepAlive active={activeTab === 'new'}>
              <Panel
                componentId={componentId}
                embedded
                tabActive={activeTab === 'new'}
                topTabRef={activeTabFocus}
                onPrimaryFocusNodeChange={handlePrimaryFocusNodeChange}
                onRegisterScrollTop={handleRegisterScrollTop}
              />
            </TVTabKeepAlive>
          )
        })() : null}

        {mountedTabs.mylist ? (() => {
          const Panel = getLazyTabPanel('mylist')
          return (
            <TVTabKeepAlive active={activeTab === 'mylist'}>
              <Panel
                componentId={componentId}
                embedded
                tabActive={activeTab === 'mylist'}
                topTabRef={activeTabFocus}
                onPrimaryFocusNodeChange={handlePrimaryFocusNodeChange}
                onRegisterScrollTop={handleRegisterScrollTop}
              />
            </TVTabKeepAlive>
          )
        })() : null}

        {mountedTabs.search ? (() => {
          const Panel = getLazyTabPanel('search')
          return (
            <TVTabKeepAlive active={activeTab === 'search'}>
              <Panel
                componentId={componentId}
                embedded
                tabActive={activeTab === 'search'}
                topTabRef={activeTabFocus}
                onPrimaryFocusNodeChange={handlePrimaryFocusNodeChange}
                onRegisterScrollTop={handleRegisterScrollTop}
                pendingSearchKeyword={pendingSearchKeyword}
                onPendingSearchKeywordConsumed={handlePendingSearchConsumed}
              />
            </TVTabKeepAlive>
          )
        })() : null}

        {mountedTabs.preferences ? (() => {
          const Panel = getLazyTabPanel('preferences')
          return (
            <TVTabKeepAlive active={activeTab === 'preferences'}>
              <Panel
                componentId={componentId}
                embedded
                tabActive={activeTab === 'preferences'}
                topTabRef={activeTabFocus}
                onPrimaryFocusNodeChange={handlePrimaryFocusNodeChange}
                onRegisterScrollTop={handleRegisterScrollTop}
              />
            </TVTabKeepAlive>
          )
        })() : null}

        {mountedTabs.settings ? (() => {
          const Panel = getLazyTabPanel('settings')
          return (
            <TVTabKeepAlive active={activeTab === 'settings'}>
              <Panel
                componentId={componentId}
                embedded
                tabActive={activeTab === 'settings'}
                topTabRef={activeTabFocus}
                onPrimaryFocusNodeChange={handlePrimaryFocusNodeChange}
                onRegisterScrollTop={handleRegisterScrollTop}
              />
            </TVTabKeepAlive>
          )
        })() : null}
        </Animated.View>

        {/* 版本构建标记（仅在推荐主页展示，避免遮挡其他页右下角控件） */}
        {activeTab === 'home' ? (
          <View style={styles.buildMark} pointerEvents="none">
            <TVText variant="caption" color={palette.dimText}>{`v${BUILD_VERSION} · ${BUILD_CODE}`}</TVText>
          </View>
        ) : null}
      </TVAppleScaffold>
      <TVPactModal visible={shouldShowTVPactModal(pactAccepted)} onAccept={handleAcceptPact} />
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  screenRoot: { flex: 1 },
  tabStage: { flex: 1 },
  tabPaneActive: { flex: 1 },
  tabPaneHidden: { display: 'none' },
  // 12dp 安全出血槽：与顶栏左/右边保持 0dp 对齐，同时彻底杜绝卡片获焦微放大时左右边缘被 ScrollView 裁切
  homeScroll: {
    marginHorizontal: -tvSize(12),
  },
  homeScrollContent: {
    paddingHorizontal: tvSize(12),
  },
  shelfRetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(16),
    paddingVertical: tvSize(18),
    paddingHorizontal: tvSize(4),
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: tvSize(14),
    marginTop: tvSize(16),
    paddingVertical: tvSize(6),
  },
  quickCard: {
    flex: 1,
    minHeight: tvSize(74),
    borderRadius: tvSize(16),
    paddingLeft: tvSize(9),
    paddingRight: tvSize(12),
    paddingVertical: tvSize(9),
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(12),
  },
  quickCardFocused: {
    transform: [{ scale: 1.024 }],
  },
  quickArt: {
    width: tvSize(54),
    height: tvSize(54),
    borderRadius: tvSize(11),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    position: 'relative',
  },
  quickArtImg: {
    width: '100%',
    height: '100%',
  },
  quickArtRecent: {
    backgroundColor: '#1E2538',
  },
  quickArtLove: {
    backgroundColor: '#C81E5A',
  },
  quickArtLoveImg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0.24,
  },
  quickArtLoveGlowTop: {
    position: 'absolute',
    width: tvSize(48),
    height: tvSize(48),
    borderRadius: tvSize(24),
    top: -tvSize(16),
    left: -tvSize(14),
    backgroundColor: 'rgba(255,156,192,0.40)',
  },
  quickArtLoveGlowBottom: {
    position: 'absolute',
    width: tvSize(48),
    height: tvSize(48),
    borderRadius: tvSize(24),
    bottom: -tvSize(18),
    right: -tvSize(14),
    backgroundColor: 'rgba(84,10,46,0.44)',
  },
  quickArtLoveHeart: {
    fontSize: tvFont(24),
    lineHeight: tvFont(28),
    color: '#FFFFFF',
    fontWeight: '900',
  },
  quickVinylDisc: {
    width: tvSize(36),
    height: tvSize(36),
    borderRadius: tvSize(18),
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickVinylRing: {
    width: tvSize(22),
    height: tvSize(22),
    borderRadius: tvSize(11),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    position: 'absolute',
  },
  quickVinylCore: {
    width: tvSize(9),
    height: tvSize(9),
    borderRadius: tvSize(4.5),
    backgroundColor: '#93C5FD',
  },
  quickArtSinger: {
    backgroundColor: '#1B3B5C',
  },
  quickSingerArt: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  quickSingerGlow: {
    position: 'absolute',
    width: tvSize(44),
    height: tvSize(44),
    borderRadius: tvSize(22),
    top: -tvSize(14),
    right: -tvSize(14),
    backgroundColor: 'rgba(125,211,252,0.26)',
  },
  quickSingerHead: {
    width: tvSize(16),
    height: tvSize(16),
    borderRadius: tvSize(8),
    backgroundColor: 'rgba(255,255,255,0.88)',
    marginBottom: tvSize(4),
  },
  quickSingerShoulders: {
    width: tvSize(34),
    height: tvSize(18),
    borderTopLeftRadius: tvSize(17),
    borderTopRightRadius: tvSize(17),
    backgroundColor: 'rgba(255,255,255,0.72)',
    marginBottom: -tvSize(2),
  },
  quickArtChart: {
    backgroundColor: '#B93815',
  },
  quickArtRank: {
    backgroundColor: '#3730A3',
  },
  quickArtSonglist: {
    backgroundColor: '#6D28D9',
  },
  quickArtMyList: {
    backgroundColor: '#0F766E',
  },
  quickArtSearch: {
    backgroundColor: '#0369A1',
  },
  quickArtQueue: {
    backgroundColor: '#334155',
  },
  quickSearchArt: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSearchLens: {
    width: tvSize(20),
    height: tvSize(20),
    borderRadius: tvSize(10),
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    transform: [{ translateX: -2 }, { translateY: -2 }],
  },
  quickSearchHandle: {
    width: tvSize(9),
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    transform: [{ translateX: 7 }, { translateY: -1 }, { rotate: '45deg' }],
  },
  quickLinesArt: {
    width: '100%',
    height: '100%',
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: tvSize(12),
    gap: tvSize(5),
  },
  quickLineBar: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.90)',
  },
  quickLineBarLong: {
    width: '100%',
  },
  quickLineBarMid: {
    width: '76%',
    opacity: 0.82,
  },
  quickLineBarShort: {
    width: '54%',
    opacity: 0.65,
  },
  quickChartArt: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChartGlow: {
    position: 'absolute',
    width: tvSize(46),
    height: tvSize(46),
    borderRadius: tvSize(23),
    top: -tvSize(14),
    left: -tvSize(14),
    backgroundColor: 'rgba(253,186,116,0.34)',
  },
  quickChartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: tvSize(4),
    height: tvSize(24),
  },
  quickChartBar: {
    width: tvSize(5),
    borderRadius: tvSize(2.5),
    backgroundColor: '#FFFFFF',
  },
  quickChartBar1: {
    height: tvSize(11),
    opacity: 0.72,
  },
  quickChartBar2: {
    height: tvSize(17),
    opacity: 0.88,
  },
  quickChartBar3: {
    height: tvSize(24),
  },
  quickCopy: {
    flex: 1,
    minWidth: 0,
    gap: tvSize(3),
  },
  quickTitle: {
    fontSize: tvFont(16.5),
    fontWeight: '800',
  },
  quickTitleFocused: {},
  quickSubtitle: {
    fontSize: tvFont(12.5),
  },
  quickChevron: {
    fontSize: tvFont(19),
    fontWeight: '700',
    opacity: 0.45,
    flexShrink: 0,
  },
  quickChevronFocused: {
    opacity: 0.95,
  },
  shelfPill: {
    minHeight: tvSize(34),
    paddingHorizontal: tvSize(14),
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shelfPillFocused: {
    transform: [{ scale: 1.04 }],
  },
  shelfPillText: {
    fontSize: tvFont(13),
    fontWeight: '800',
  },
  bottomSpace: { height: 60 },
  buildMark: { position: 'absolute', right: tvSize(10), bottom: tvSize(6) },
}

export default memo(TVHome)
