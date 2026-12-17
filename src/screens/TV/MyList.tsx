import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { ScrollView, View, findNodeHandle, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native'
import TVStandaloneTabScaffold from '@/components/TV/TVStandaloneTabScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVPosterCard from '@/components/TV/TVPosterCard'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import type Focusable from '@/components/TV/Focusable'
import { tvColors, tvSize, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { useMyList } from '@/store/list/hook'
import { getListMusics } from '@/core/list'
import { getPicUrl } from '@/core/music/online'
import { getTVUserListCovers, resolvePlaylistCover, saveTVUserListCover, subscribeTVUserListCovers } from '@/core/tvListCovers'
import { debugLog } from '@/utils/nativeModules/utils'
import { LIST_IDS } from '@/config/constant'
import playerState from '@/store/player/state'
import { pushTVDetailScreen, pushTVPlayerScreen, pushTVRenameScreen } from '@/navigation/navigation'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { tvText } from './labels'
import { createTVTabs, getSourceName } from './utils'
import { computeResponsiveGridMetrics, estimateGridContainerWidth } from './tvGridLayoutLogic'
import { TV_TAB_NETWORK_DEFER_MS } from './tvTabShellLogic'
import { shallowEqualRecord } from './tvListScrollLogic'
import type { TVTabPanelProps } from './tvTabShell'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
interface SonglistResult { ok: boolean, message: string }

// 手机端导入/改名/删除的结果缓存在模块级：本页被切走再回来时组件会重新挂载、
// state 会被重置，这里留一份，保证用户回到本页仍能看到「上次的结果」。
let lastSonglistResultCache: SonglistResult | null = null
// 按窗口宽度缓存实测网格宽度与最近曲目数/封面快照，切换顶栏重进本页首帧 0 闪烁、0 尺寸跳变
const measuredMyListGridByWinW = new Map<number, number>()
let lastMyListCountsCache: Record<string, number> = {}
let lastMyListCoversCache: Record<string, string> = {}

// 面板内边距。抽成常量是为了让「聚焦滚动」的坐标换算与 styles.panel 用同一个值，不会各写一份。
const PANEL_PADDING = tvSize(28)
const MYLIST_GRID_MIN_CARD_W = tvSize(188)
const MYLIST_GRID_GAP = tvSize(18)
const MYLIST_GRID_CHROME = tvTokens.pagePadX * 2 + PANEL_PADDING * 2 + 2

function TVMyList({
  componentId,
  embedded,
  tabActive = true,
  topTabRef,
  onPrimaryFocusNodeChange,
  onRegisterScrollTop,
}: TVTabPanelProps) {
  const palette = useTVTheme()
  const { width: windowWidth } = useWindowDimensions()
  const allLists = useMyList()
  // 「我的歌单」只展示用户自己建的（含手机导入的）列表，试听列表/我的收藏不在这里重复出现
  const userSonglists = useMemo(
    () => allLists.filter((item): item is LX.List.UserListInfo => item.id !== LIST_IDS.DEFAULT && item.id !== LIST_IDS.LOVE),
    [allLists],
  )
  // 卡片带歌曲数：自动命名的歌单名几乎一样，没数量分不出哪张是哪张（09-19 实测：加完歌不知道加到哪张了）；
  // 歌单内容/列表结构变化时实时重算，从播放列表加完歌回本页，数量立刻更新；初始值从模块快照直出防切页闪占位符
  const [songCounts, setSongCounts] = useState<Record<string, number>>(() => lastMyListCountsCache)
  // 卡片封面：优先取收藏时保存的歌单封面 → 歌单内第一首带封面的歌曲 → 异步向平台补拉首曲封面并持久化
  const [cardCovers, setCardCovers] = useState<Record<string, string>>(() => lastMyListCoversCache)
  const [savedCovers, setSavedCovers] = useState<Record<string, string>>({})
  useEffect(() => subscribeTVUserListCovers(setSavedCovers), [])

  const isListSyncActiveRef = useRef(!embedded || tabActive)
  isListSyncActiveRef.current = !embedded || tabActive
  const pendingDirtyIdsRef = useRef<Set<string> | null>(null)
  const pendingFullReloadRef = useRef(false)
  const loadListsRef = useRef<((onlyIds?: readonly string[]) => Promise<void>) | null>(null)

  useEffect(() => {
    let mounted = true
    const validIdSet = new Set([LIST_IDS.LOVE, ...userSonglists.map(list => list.id)])
    const load = async(onlyIds?: readonly string[]) => {
      const targetIds = onlyIds
        ? Array.from(new Set(onlyIds.filter(id => validIdSet.has(id))))
        : Array.from(validIdSet)
      if (!targetIds.length) return
      const storedCovers = await getTVUserListCovers()
      const missingOnline: Array<{ listId: string, music: LX.Music.MusicInfoOnline }> = []
      const results = await Promise.all(targetIds.map(async(id): Promise<[string, number, string]> => {
        const musics = await getListMusics(id)
        // 「我的收藏」不读持久化封面，始终跟随当前收藏歌曲（清空后自动回退音符图标）
        const savedForId = id === LIST_IDS.LOVE ? undefined : storedCovers[id]
        const pic = resolvePlaylistCover(
          savedForId,
          musics as unknown as ReadonlyArray<{ meta?: { picUrl?: string | null }, pic?: string | null }>,
        )
        if (!pic && musics.length) {
          const firstOnline = musics.find((m): m is LX.Music.MusicInfoOnline => m.source !== 'local')
          if (firstOnline) missingOnline.push({ listId: id, music: firstOnline })
        }
        return [id, musics.length, pic]
      }))
      if (!mounted) return
      const patchCounts = Object.fromEntries(results.map(([id, count]) => [id, count]))
      const patchCovers = Object.fromEntries(results.map(([id, , pic]) => [id, pic]))
      setSongCounts(prev => {
        const next = onlyIds ? { ...prev, ...patchCounts } : patchCounts
        lastMyListCountsCache = next
        return shallowEqualRecord(prev, next) ? prev : next
      })
      setCardCovers(prev => {
        const next = onlyIds ? { ...prev, ...patchCovers } : patchCovers
        lastMyListCoversCache = next
        return shallowEqualRecord(prev, next) ? prev : next
      })
      // 对歌单内歌曲不自带 picUrl 的平台（如部分 KW/KG 收藏歌单），静默补拉首曲真实专辑图并缓存
      for (const entry of missingOnline.slice(0, 6)) {
        void getPicUrl({ musicInfo: entry.music, listId: entry.listId, isRefresh: false, allowToggleSource: false })
          .then(url => {
            if (!mounted || !url) return
            setCardCovers(prev => {
              if (prev[entry.listId]) return prev
              const updated = { ...prev, [entry.listId]: url }
              lastMyListCoversCache = updated
              return updated
            })
            if (entry.listId !== LIST_IDS.LOVE) {
              void saveTVUserListCover(entry.listId, url)
            }
          })
          .catch(() => {})
      }
    }
    loadListsRef.current = load
    // 首次挂载延后 160ms 再批量读 SQLite 歌单数组，避免 JSON.parse 与按 OK 切入首帧渲染争抢 JS 线程
    const deferTimer = setTimeout(() => {
      if (!mounted) return
      if (isListSyncActiveRef.current) void load()
      else pendingFullReloadRef.current = true
    }, embedded ? TV_TAB_NETWORK_DEFER_MS : 0)
    const handleMusicUpdate = (ids: string[]) => {
      const matched = Array.isArray(ids) ? ids.filter(id => validIdSet.has(id)) : []
      if (!matched.length) return
      if (!isListSyncActiveRef.current) {
        if (!pendingDirtyIdsRef.current) pendingDirtyIdsRef.current = new Set()
        for (const id of matched) pendingDirtyIdsRef.current.add(id)
        return
      }
      void load(matched)
    }
    const handleListsChanged = () => {
      if (!isListSyncActiveRef.current) {
        pendingFullReloadRef.current = true
        return
      }
      void load()
    }
    global.app_event.on('myListMusicUpdate', handleMusicUpdate)
    global.state_event.on('mylistUpdated', handleListsChanged)
    return () => {
      mounted = false
      if (loadListsRef.current === load) loadListsRef.current = null
      clearTimeout(deferTimer)
      global.app_event.off('myListMusicUpdate', handleMusicUpdate)
      global.state_event.off('mylistUpdated', handleListsChanged)
    }
  }, [embedded, userSonglists])

  useEffect(() => {
    if (!isListSyncActiveRef.current) return
    if (pendingFullReloadRef.current) {
      pendingFullReloadRef.current = false
      pendingDirtyIdsRef.current = null
      void loadListsRef.current?.()
    } else if (pendingDirtyIdsRef.current?.size) {
      const ids = Array.from(pendingDirtyIdsRef.current)
      pendingDirtyIdsRef.current = null
      void loadListsRef.current?.(ids)
    }
  }, [embedded, tabActive])
  // 手机端操作歌单的结果（由设置页广播），直接显示在本页
  const [importResult, setImportResult] = useState<SonglistResult | null>(() => lastSonglistResultCache)
  const firstCardFocus = useTVFocusRef()
  const cardRefs = useRef<FocusRefMap>({})
  const listRefresh = useTVFocusRefresh()
  // 顶部导航接线契约：首排卡片按上直达导航栏（不接的话靠几何回退兜底，布局一变就脆）
  const activeTabFocus = useRef<FocusNode>(null)
  const getActiveTabHandle = () => {
    const node = embedded ? topTabRef?.current : activeTabFocus.current
    return node ? findNodeHandle(node) : null
  }

  // ── 「聚焦即滚动」 ──────────────────────────────────────────────
  // 本页 ScrollView 原先没有任何滚动管理：卡片换行到第二排及以后时，整排在屏幕外，
  // 但焦点引擎用 measureInWindow 仍量得到（rect 只是 y 越界）→ 焦点能移过去、用户却看不见。
  // Home.tsx 已有同款做法；这里按「聚焦到哪张卡，就把那张卡所在的【整排】露出来」实现，
  // 比 Home 多一步：Home 每屏只有一排（shelf），本页是 flexWrap 多排网格，只滚到面板顶不够
  // （实测 960x540dp 6 张卡时仍有 5 张在屏外）。
  const contentScrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const scrollYRef = useRef(0) // 当前滚动位移（onScroll，仅写 ref → 不触发重渲染）
  const viewportHRef = useRef(0) // ScrollView 可视高度（onLayout）
  const panelTopRef = useRef(0) // 面板在「滚动内容」坐标系里的 y（onLayout 挂在 ScrollView 直接子节点）
  const cardBoxes = useRef<Record<string, { y: number, height: number }>>({})
  const computeInitialGrid = useCallback((winW: number) => {
    const cachedW = measuredMyListGridByWinW.get(Math.round(winW))
    const containerW = cachedW ?? estimateGridContainerWidth(winW, MYLIST_GRID_CHROME)
    return computeResponsiveGridMetrics({
      containerWidth: containerW,
      minCardWidth: MYLIST_GRID_MIN_CARD_W,
      gap: MYLIST_GRID_GAP,
    })
  }, [])
  const [gridMetrics, setGridMetrics] = useState(() => computeInitialGrid(windowWidth))
  const gridCols = gridMetrics.cols
  const gridCardWidth = gridMetrics.cardWidth
  useEffect(() => {
    const next = computeInitialGrid(windowWidth)
    setGridMetrics(prev => (
      prev.cols === next.cols && Math.abs(prev.cardWidth - next.cardWidth) <= 1 ? prev : next
    ))
  }, [computeInitialGrid, windowWidth])

  const recordCardBox = (key: string, y: number, height: number) => {
    const prev = cardBoxes.current[key]
    if (prev && prev.y === y && prev.height === height) return
    cardBoxes.current[key] = { y, height }
  }

  const allCardKeys = useMemo(
    () => ['mylist_love', ...userSonglists.map(item => `mylist_${item.id}`)],
    [userSonglists],
  )
  const getCardHandle = (key?: string | null) => (key && cardRefs.current[key] ? findNodeHandle(cardRefs.current[key]) : null)

  // 首排卡片获焦时回滚 y=0 完整露出页头；其余排仅在未完整入屏时滚最小距离
  const revealCardRow = useCallback((key: string) => {
    const scroller = contentScrollRef.current
    const idx = allCardKeys.indexOf(key)
    if (!scroller) return
    if (idx >= 0 && idx < gridCols) {
      if (scrollYRef.current > 0) {
        scrollYRef.current = 0
        scroller.scrollTo({ y: 0, animated: true })
      }
      return
    }
    const box = cardBoxes.current[key]
    const viewport = viewportHRef.current
    if (!box || viewport <= 0) return
    const margin = tvSize(12)
    // 卡片是 grid 的直接子节点，onLayout.y 相对 grid；grid 又在面板内、距面板顶一个 PANEL_PADDING
    const rowTop = panelTopRef.current + PANEL_PADDING + box.y
    const rowBottom = rowTop + box.height
    const y = scrollYRef.current
    if (rowBottom > y + viewport - margin) {
      const targetY = Math.max(0, rowBottom - viewport + margin)
      scrollYRef.current = targetY
      scroller.scrollTo({ y: targetY, animated: true })
    } else if (rowTop < y + margin) {
      const targetY = Math.max(0, rowTop - margin)
      scrollYRef.current = targetY
      scroller.scrollTo({ y: targetY, animated: true })
    }
  }, [allCardKeys, gridCols])

  useEffect(() => {
    const handleImportResult = (result: SonglistResult) => {
      lastSonglistResultCache = result
      setImportResult(result)
    }
    global.app_event.on('songlistImportResult', handleImportResult)
    return () => { global.app_event.off('songlistImportResult', handleImportResult) }
  }, [])

  // 页面挂载后补一次延迟刷新：首次渲染时卡片 ref 为空 → 顶部 Tab 的 nextFocusDown 拿不到句柄，
  // 引擎找不到「下」的目标，焦点会「悬空」。
  const mountRefreshRef = useRef(false)
  useEffect(() => {
    if (mountRefreshRef.current) return
    mountRefreshRef.current = true
    const timer = setTimeout(() => { listRefresh() }, 350)
    return () => { clearTimeout(timer) }
  }, [listRefresh])

  useTVNavigationBack(embedded ? undefined : componentId)
  useTVRemoteActions({
    playPause: () => { if (playerState.musicInfo.id) pushTVPlayerScreen(componentId) },
  }, componentId, { enabled: !embedded })

  const primaryFocusCbRef = useRef(onPrimaryFocusNodeChange)
  primaryFocusCbRef.current = onPrimaryFocusNodeChange
  const tabActiveRef = useRef(tabActive)
  tabActiveRef.current = tabActive
  useEffect(() => {
    if (!tabActive) return
    const report = () => {
      const node = firstCardFocus.ref.current as FocusNode
      if (node) primaryFocusCbRef.current?.(node)
    }
    requestAnimationFrame(report)
  }, [firstCardFocus.ref, tabActive])
  useEffect(() => {
    return () => { primaryFocusCbRef.current?.(null) }
  }, [])
  useEffect(() => {
    if (!onRegisterScrollTop || !tabActive) return
    onRegisterScrollTop(() => {
      scrollYRef.current = 0
      contentScrollRef.current?.scrollTo({ y: 0, animated: true })
    })
    return () => { onRegisterScrollTop(null) }
  }, [onRegisterScrollTop, tabActive])

  // 性能关键：ref 回调必须保持稳定引用，并且只在「节点真的换了」时才触发刷新。
  // 若每次渲染都新建箭头函数，React 会在每次提交时先以 null、再以节点调用它，
  // cardRefs 里的引用随之看似变化 → listRefresh() → setState → 再渲染，
  // 于是形成每帧一次的重渲染死循环，遥控器移动焦点会明显卡顿。
  const cardRefCallbacks = useRef<Record<string, (node: FocusNode) => void>>({})
  const notifiedCardNodes = useRef<Record<string, FocusNode>>({})

  const getCardRefCallback = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let callback = cardRefCallbacks.current[cacheKey]
    if (!callback) {
      callback = (node: FocusNode) => {
        cardRefs.current[key] = node
        if (!node) return
        const needSyncFirst = syncFirst && firstCardFocus.ref.current !== node
        if (needSyncFirst) {
          firstCardFocus.ref.current = node as any
          if (tabActiveRef.current) primaryFocusCbRef.current?.(node)
        }
        const freshNode = notifiedCardNodes.current[key] !== node
        if (freshNode) notifiedCardNodes.current[key] = node
        if (freshNode || needSyncFirst) listRefresh()
      }
      cardRefCallbacks.current[cacheKey] = callback
    }
    return callback
  }

  const openMySonglist = (list: LX.List.UserListInfo) => {
    pushTVDetailScreen(componentId, { type: 'userlist', id: list.id, title: list.name, subtitle: list.source ? getSourceName(list.source) : undefined, source: list.source, userlist: list })
  }

  // 长按链路埋点：手机页运行日志可查，长按失灵时日志缺哪一环问题就在哪一环
  // （v1.9.25 老板拍板：歌单增删全部集中在手机页——电视端长按只保留「改名」，
  //  屏上键盘可输入，输不了中文时引导去手机页）
  const handleManageSonglistLogged = (list: LX.List.UserListInfo) => {
    debugLog(`长按改名: ${list.name}`)
    pushTVRenameScreen(componentId, { id: list.id, name: list.name })
  }

  const hasLists = userSonglists.length > 0

  const contentBody = (
    <ScrollView
      ref={contentScrollRef}
      style={styles.scroll}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.content}
      scrollEventThrottle={80}
      onScroll={(e) => { scrollYRef.current = e.nativeEvent.contentOffset.y }}
      onLayout={(e) => { viewportHRef.current = e.nativeEvent.layout.height }}
    >
      <View style={styles.header}>
        <TVText variant="pageTitle">{tvText.mySonglists}</TVText>
        <TVText variant="body" color={palette.subtext} style={styles.subtitle}>{hasLists ? `${userSonglists.length} ${tvText.songlist}` : tvText.emptyMySonglists}</TVText>
        <TVText variant="caption" color={palette.dimText} style={styles.hint}>{tvText.myListHint}</TVText>
        <TVText variant="caption" color={palette.dimText} style={styles.hint}>歌单的新建 / 导入 / 删除 / 改名请在手机页操作：设置 → 手机扫码导入</TVText>
      </View>
      {/* TVGlassPanel 只透传 style/accent、不接受 onLayout，量不到面板在【滚动内容坐标系】里的 y；
          这里外套一层透明 View 专门取这个 y，作为 revealCardRow 的坐标基准 */}
      <View onLayout={(e) => { panelTopRef.current = e.nativeEvent.layout.y }}>
        <TVGlassPanel style={styles.panel}>
          <View
            style={styles.grid}
            onLayout={(e) => {
              const layoutW = e.nativeEvent.layout.width
              if (layoutW <= 0) return
              measuredMyListGridByWinW.set(Math.round(windowWidth), layoutW)
              const next = computeResponsiveGridMetrics({
                containerWidth: layoutW,
                minCardWidth: MYLIST_GRID_MIN_CARD_W,
                gap: MYLIST_GRID_GAP,
              })
              setGridMetrics(prev => (
                prev.cols === next.cols && Math.abs(prev.cardWidth - next.cardWidth) <= 1 ? prev : next
              ))
            }}
          >
            {/* 「我的收藏」常驻卡（v1.9.25 起是本页第一张卡，接管首卡焦点同步）：
                歌单的新建/导入/删除/改名全部集中在手机页（老板拍板），本页不再放导入入口卡 */}
            {(() => {
              const cardNav = (cardIndex: number, key: string) => {
                const total = allCardKeys.length
                const cols = Math.max(1, gridCols)
                const row = Math.floor(cardIndex / cols)
                const col = cardIndex % cols
                const lastRow = Math.floor((total - 1) / cols)
                const selfHandle = getCardHandle(key) ?? undefined
                const upKey = row === 0 ? null : allCardKeys[cardIndex - cols]
                const downKey = cardIndex + cols < total
                  ? allCardKeys[cardIndex + cols]
                  : (row < lastRow ? allCardKeys[total - 1] : null)
                const leftKey = col === 0 ? null : allCardKeys[cardIndex - 1]
                const rightKey = (col === cols - 1 || cardIndex === total - 1) ? null : allCardKeys[cardIndex + 1]
                return {
                  nextFocusUp: row === 0 ? (getActiveTabHandle() ?? selfHandle) : (getCardHandle(upKey) ?? selfHandle),
                  nextFocusDown: downKey ? (getCardHandle(downKey) ?? selfHandle) : selfHandle,
                  nextFocusLeft: leftKey ? (getCardHandle(leftKey) ?? selfHandle) : selfHandle,
                  nextFocusRight: rightKey ? (getCardHandle(rightKey) ?? selfHandle) : selfHandle,
                }
              }
              return (
                <>
                  <TVPosterCard
                    key="mylist_love"
                    ref={getCardRefCallback('mylist_love', true) as any}
                    title="我的收藏"
                    subtitle={`红心精选 · ${songCounts[LIST_IDS.LOVE] ?? '…'} 首`}
                    badge={songCounts[LIST_IDS.LOVE] != null ? `♪ ${songCounts[LIST_IDS.LOVE]}` : undefined}
                    variant="love"
                    size="medium"
                    cardWidth={gridCardWidth}
                    tint={tvColors.warn}
                    coverFallback="music"
                    image={cardCovers[LIST_IDS.LOVE] || undefined}
                    onPress={() => {
                      pushTVDetailScreen(componentId, { type: 'userlist', id: LIST_IDS.LOVE, title: '我的收藏', subtitle: '收藏', userlist: { id: LIST_IDS.LOVE, name: '我的收藏', locationUpdateTime: null } as unknown as LX.List.UserListInfo })
                    }}
                    onTVFocusChange={focused => { if (focused) revealCardRow('mylist_love') }}
                    onLayout={(e) => { recordCardBox('mylist_love', e.nativeEvent.layout.y, e.nativeEvent.layout.height) }}
                    {...cardNav(0, 'mylist_love')}
                  />
                  {userSonglists.map((item, index) => {
                    const key = `mylist_${item.id}`
                    return (
                      <TVPosterCard
                        key={key}
                        ref={getCardRefCallback(key) as any}
                        title={item.name}
                        subtitle={`${item.source ? getSourceName(item.source) : tvText.songlist} · ${songCounts[item.id] ?? '…'} 首`}
                        meta={tvText.longPressManage}
                        badge={songCounts[item.id] != null ? `♪ ${songCounts[item.id]}` : undefined}
                        size="medium"
                        cardWidth={gridCardWidth}
                        tint={index % 2 ? tvColors.primary : tvColors.purple}
                        coverFallback="music"
                        image={(savedCovers[item.id] || cardCovers[item.id]) || undefined}
                        onPress={() => { openMySonglist(item) }}
                        onLongPress={() => { handleManageSonglistLogged(item) }}
                        onTVFocusChange={focused => { if (focused) revealCardRow(key) }}
                        onLayout={(e) => { recordCardBox(key, e.nativeEvent.layout.y, e.nativeEvent.layout.height) }}
                        {...cardNav(index + 1, key)}
                      />
                    )
                  })}
                </>
              )
            })()}
          </View>
          {importResult
            ? <TVText variant="caption" color={importResult.ok ? palette.accentText : palette.warnText} style={styles.resultLine}>{`${tvText.lastImportResult}${importResult.message}`}</TVText>
            : null}
        </TVGlassPanel>
      </View>
    </ScrollView>
  )

  if (embedded) return contentBody

  return (
    <TVStandaloneTabScaffold>
      <TVTopTabs items={createTVTabs(componentId, 'mylist')} activeId="mylist" backComponentId={componentId} hasTVPreferredFocus nextFocusDown={firstCardFocus.getNodeHandle() ?? undefined} activeTabRef={activeTabFocus} onActiveTabReady={listRefresh} />
      {contentBody}
    </TVStandaloneTabScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  scroll: { marginHorizontal: -tvSize(8) },
  content: { paddingHorizontal: tvSize(8), paddingBottom: tvSize(40) },
  header: { marginBottom: tvSize(20) },
  subtitle: { marginTop: tvSize(8) },
  hint: { marginTop: tvSize(10) },
  panel: { padding: PANEL_PADDING },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tvSize(18) },
  // 入口卡：与歌单卡同排的方形卡（宽度沿用原来的 460），用「虚线边框 + ＋ 号」与歌单卡区分，
  // 刻意不改成独占整行的横幅 —— 横幅会造成明显布局位移，而焦点可达性已由引擎「同带优先」解决，
  // 卡片换行后的可见性由本页新补的「聚焦即滚动」保证。
  importCard: {
    width: tvSize(460),
    borderRadius: tvSize(18),
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tvColors.border,
    backgroundColor: 'rgba(255,255,255,0.04)',
    padding: tvSize(18),
    gap: tvSize(8),
  },
  importCardFocus: { borderColor: tvColors.primaryHigh, borderStyle: 'solid', backgroundColor: 'rgba(255,255,255,0.08)' },
  importHead: { flexDirection: 'row', alignItems: 'center', gap: tvSize(10) },
  importPlus: { color: tvColors.primaryHigh },
  emptyHint: { lineHeight: tvSize(22) },
  resultLine: { marginTop: tvSize(16), lineHeight: tvSize(22) },
}

export default memo(TVMyList)
