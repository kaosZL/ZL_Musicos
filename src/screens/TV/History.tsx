import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { FlatList, ScrollView, View, findNodeHandle, useWindowDimensions, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import TVStandaloneTabScaffold from '@/components/TV/TVStandaloneTabScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVPosterCard from '@/components/TV/TVPosterCard'
import Focusable from '@/components/TV/Focusable'
import { showTVDialog } from '@/components/TV/TVDialog'
import { TVPosterGridSkeleton } from '@/components/TV/TVSkeleton'
import { showTVToast } from '@/components/TV/TVToast'
import Image from '@/components/common/Image'
import searchMusicState from '@/store/search/music/state'
import leaderboardState, { type BoardItem } from '@/store/leaderboard/state'
import songlistState, { type ListInfoItem } from '@/store/songlist/state'
import { getBoardsList, getListDetail as getBoardListDetail } from '@/core/leaderboard'
import {
  getBoardMetas,
  getCachedBoardMetas,
  patchCachedBoardPreviewTracks,
  type BoardMeta,
} from '@/core/boardCovers'
import { getList as getSonglistList, getTags as getSonglistTags } from '@/core/songlist'
import {
  getTVSingersPage,
  isTVSingerFollowed,
  normalizeSingerNameKey,
  subscribeFollowedSingers,
  toggleFollowSinger,
  type TVSingerArea,
  type TVSingerGender,
  type TVSingerSource,
  type TVSingerSummary,
} from '@/core/tvSinger'
import { pushTVDetailScreen, pushTVPlayerScreen, pushTVSingerScreen } from '@/navigation/navigation'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { focusTVTargetByRef } from '@/components/TV/tvFocusManager'
import playerState from '@/store/player/state'
import { getData, saveData } from '@/plugins/storage'
import { getCachedTVBoardSource, setCachedTVBoardSource } from '@/core/tvBootCache'
import { tvColors, tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme, type TVPalette } from '@/theme/tvTheme'
import { dot, tvText } from './labels'
import { createTVTabs, getSourceName } from './utils'
import { computeResponsiveGridMetrics, estimateGridContainerWidth } from './tvGridLayoutLogic'
import { TV_TAB_NETWORK_DEFER_MS } from './tvTabShellLogic'
import {
  consumePendingMusicHallTarget,
  peekPendingMusicHallTarget,
  type TVTabPanelProps,
} from './tvTabShell'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
type MusicHallTab = 'rank' | 'singer' | 'songlist'
type SingerFilterId = 'hot' | 'followed' | 'zh' | 'ea' | 'jp' | 'kr' | 'male' | 'female' | 'group'

interface SingerFilterConfig {
  id: SingerFilterId
  label: string
  area?: TVSingerArea
  gender?: TVSingerGender
}

const SINGER_FILTERS: SingerFilterConfig[] = [
  { id: 'hot', label: '热门', area: 'all', gender: 'all' },
  { id: 'followed', label: '我的关注' },
  { id: 'zh', label: '华语', area: 'zh', gender: 'all' },
  { id: 'ea', label: '欧美', area: 'ea', gender: 'all' },
  { id: 'jp', label: '日本', area: 'jp', gender: 'all' },
  { id: 'kr', label: '韩国', area: 'kr', gender: 'all' },
  { id: 'male', label: '男歌手', area: 'all', gender: 'male' },
  { id: 'female', label: '女歌手', area: 'all', gender: 'female' },
  { id: 'group', label: '组合', area: 'all', gender: 'group' },
]

// 图 1 同款官方榜主题色板（深调高对比度，确保无封面时白字清晰可读 ≥ 4.5:1）
const BOARD_CARD_TINTS = [
  '#C43E7A',
  '#1F8E80',
  '#2E74CE',
  '#CC4F39',
  '#6D4FD1',
  '#B87B1E',
]

const calcSonglistHasMore = (
  res: { page?: number, maxPage?: number, total?: number, limit?: number, list: ListInfoItem[] },
  expectedPage?: number,
  freshCount?: number,
): boolean => {
  const count = freshCount ?? res.list.length
  if (count <= 0) return false
  const curPage = Number(expectedPage ?? res.page ?? 1)
  const explicitMax = typeof res.maxPage === 'number' && Number.isFinite(res.maxPage) && res.maxPage > 0
    ? res.maxPage
    : 0
  const limit = Number(res.limit)
  const total = Number(res.total)
  const derivedMax = explicitMax || (limit > 0 && total > 0 ? Math.ceil(total / limit) : 0)
  return derivedMax > 0 ? curPage < derivedMax : false
}

interface TagOption {
  id: string
  name: string
}

// 记住上次在音乐馆浏览的子分类与数据快照：顶栏方案 A 0ms 瞬切回来立即零闪烁出图，网络请求延后 160ms 刷新
let lastHallTabCache: MusicHallTab = 'rank'
let lastBoardSourceCache: string | null = null
const cachedBoardsBySource = new Map<string, BoardItem[]>()
const cachedSingersByKey = new Map<string, { list: TVSingerSummary[], hasMore: boolean, resolvedSource: TVSingerSource }>()
const cachedTagsBySource = new Map<string, TagOption[]>()
const cachedSonglistsByKey = new Map<string, { list: ListInfoItem[], hasMore: boolean }>()
const measuredSingerGridByWinW = new Map<number, number>()
const measuredSonglistGridByWinW = new Map<number, number>()

const HISTORY_GRID_CHROME = tvTokens.pagePadX * 2
const SINGER_GRID_MIN_CARD_W = tvSize(166)
const SONGLIST_GRID_MIN_CARD_W = tvSize(196)
const HISTORY_GRID_GAP = tvSize(18)
const SINGER_GRID_INSET = tvSize(12) + 2
const SINGER_CARD_HEIGHT = tvSize(214)
const SINGER_ROW_STRIDE = SINGER_CARD_HEIGHT + HISTORY_GRID_GAP

interface HistoryGridActions {
  onSingerRowFocus: (row: number) => void
  onSingerPress: (singer: TVSingerSummary) => void
  onSingerLongPress: (singer: TVSingerSummary) => void
  onSonglistRowFocus: (row: number) => void
  onSonglistPress: (item: ListInfoItem) => void
}

const HistorySingerCard = memo(({
  singer,
  row,
  cardWidth,
  followed,
  palette,
  isSmoothMode,
  bindRef,
  actionsRef,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  nextFocusRight,
}: {
  singer: TVSingerSummary
  row: number
  cardWidth: number
  followed: boolean
  palette: TVPalette
  isSmoothMode: boolean
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<HistoryGridActions>
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
}) => {
  const handleFocusChange = useCallback((focused: boolean) => {
    if (focused) actionsRef.current.onSingerRowFocus(row)
  }, [actionsRef, row])
  const handlePress = useCallback(() => {
    actionsRef.current.onSingerPress(singer)
  }, [actionsRef, singer])
  const handleLongPress = useCallback(() => {
    actionsRef.current.onSingerLongPress(singer)
  }, [actionsRef, singer])
  const cardStyle = useMemo(
    () => [styles.singerCard, { width: cardWidth, height: SINGER_CARD_HEIGHT, backgroundColor: palette.cardBg, borderColor: palette.isLight ? palette.line : 'transparent' }],
    [cardWidth, palette.cardBg, palette.isLight, palette.line],
  )
  const focusStyle = useMemo(
    () => [isSmoothMode ? null : styles.singerCardFocused, { backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }],
    [isSmoothMode, palette.focusSurfaceBg, palette.focusSurfaceBorder],
  )
  return (
    <Focusable
      ref={bindRef as any}
      skipNativeFocus
      style={cardStyle}
      focusStyle={focusStyle}
      onTVFocusChange={handleFocusChange}
      onPress={handlePress}
      onLongPress={handleLongPress}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
    >
      {focused => (
        <>
          <View
            style={[
              styles.singerAvatarWrap,
              { backgroundColor: palette.coverSurface, borderColor: focused ? palette.focusSurfaceBorder : palette.border },
            ]}
          >
            {singer.avatar
              ? <Image url={singer.avatar} preferredSize={240} style={styles.singerAvatar as ImageStyle} resizeMode="cover" />
              : <TVText variant="pageTitle" color={palette.accentText}>{singer.name.slice(0, 1)}</TVText>}
          </View>
          <TVText
            variant="cardTitle"
            color={focused ? palette.focusSurfaceText : palette.text}
            style={styles.singerName}
            numberOfLines={1}
          >
            {singer.name}
          </TVText>
          <TVText
            variant="caption"
            color={followed ? '#EF4444' : (focused ? palette.focusSurfaceAccent : palette.dimText)}
            numberOfLines={1}
          >
            {followed ? '♥ 已关注' : (singer.musicCount ? `${singer.musicCount} 首歌曲` : '查看主页')}
          </TVText>
        </>
      )}
    </Focusable>
  )
})

const HistorySonglistCard = memo(({
  item,
  index,
  row,
  cardWidth,
  bindRef,
  actionsRef,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  nextFocusRight,
}: {
  item: ListInfoItem
  index: number
  row: number
  cardWidth: number
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<HistoryGridActions>
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
}) => {
  const handleFocusChange = useCallback((focused: boolean) => {
    if (focused) actionsRef.current.onSonglistRowFocus(row)
  }, [actionsRef, row])
  const handlePress = useCallback(() => {
    actionsRef.current.onSonglistPress(item)
  }, [actionsRef, item])
  return (
    <TVPosterCard
      ref={bindRef as any}
      skipNativeFocus
      title={item.name}
      subtitle={item.author || tvText.songlist}
      meta={item.play_count ? `🎧 ${item.play_count}` : tvText.openSonglist}
      image={item.img}
      size="medium"
      cardWidth={cardWidth}
      tint={index % 2 ? tvColors.purple : tvColors.primary}
      onTVFocusChange={handleFocusChange}
      onPress={handlePress}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
    />
  )
})

function TVHistory({
  componentId,
  embedded,
  tabActive = true,
  topTabRef,
  onPrimaryFocusNodeChange,
  onRegisterScrollTop,
}: TVTabPanelProps) {
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const { width: windowWidth } = useWindowDimensions()
  const [hallTab, setHallTab] = useState<MusicHallTab>(() => peekPendingMusicHallTarget()?.tab ?? lastHallTabCache)
  // 方案 A：顶栏 0ms 瞬切挂载时，在线请求延后 160ms 发起（掠过中间栏目卸载自动取消），已有缓存则 0ms 秒出
  const [mountSettled, setMountSettled] = useState(!embedded)
  useEffect(() => {
    if (!embedded) return
    const timer = setTimeout(() => { setMountSettled(true) }, TV_TAB_NETWORK_DEFER_MS)
    return () => { clearTimeout(timer) }
  }, [embedded])

  // 平台源选择（09-22 老板需求：记住上次选的源，首页推荐架联动跟随）
  const sourceOptions = useMemo(() => searchMusicState.sources.filter(s => s !== 'all'), [])
  const sourceTabs = useMemo(() => sourceOptions.map(s => ({ id: s, label: getSourceName(s) ?? s })), [sourceOptions])
  const [sourceSel, setSourceSel] = useState<string>(() => (
    lastBoardSourceCache && (sourceOptions as readonly string[]).includes(lastBoardSourceCache)
      ? lastBoardSourceCache
      : (leaderboardState.sources[0] ?? 'kw')
  ))
  const boardSource = sourceSel as LX.OnlineSource

  // ── Tab 1: 排行 ──────────────────────────────────────────────────────────
  const [boardsState, setBoardsState] = useState<{ source: LX.OnlineSource, list: BoardItem[] }>(() => ({
    source: boardSource,
    list: cachedBoardsBySource.get(boardSource) ?? [],
  }))
  const boards = useMemo(
    () => (boardsState.source === boardSource ? boardsState.list : (cachedBoardsBySource.get(boardSource) ?? [])),
    [boardSource, boardsState],
  )
  const [boardLoadingText, setBoardLoadingText] = useState(() => (
    cachedBoardsBySource.get(boardSource)?.length ? '' : (tvText.loading + tvText.hotChart)
  ))
  const [boardMetas, setBoardMetas] = useState<Record<string, BoardMeta>>(() => (boardSource ? getCachedBoardMetas(boardSource) : {}))

  // ── Tab 2: 歌手 ──────────────────────────────────────────────────────────
  const [singerFilter, setSingerFilter] = useState<SingerFilterId>(() => {
    const next = consumePendingMusicHallTarget()
    return (next?.singerFilter as SingerFilterId | undefined) ?? 'hot'
  })
  const initialSingerCache = cachedSingersByKey.get(`${boardSource}__${singerFilter}`)
  const [singers, setSingers] = useState<TVSingerSummary[]>(() => initialSingerCache?.list ?? [])
  const [singerPage, setSingerPage] = useState(1)
  const [singerHasMore, setSingerHasMore] = useState(() => initialSingerCache?.hasMore ?? false)
  const [singersLoading, setSingersLoading] = useState(false)
  const [singerLoadingMore, setSingerLoadingMore] = useState(false)
  const [followedSingers, setFollowedSingers] = useState<TVSingerSummary[]>([])
  const computeInitialSingerGrid = useCallback((winW: number) => {
    const containerW = measuredSingerGridByWinW.get(Math.round(winW)) ?? estimateGridContainerWidth(winW, HISTORY_GRID_CHROME)
    return computeResponsiveGridMetrics({
      containerWidth: containerW,
      minCardWidth: SINGER_GRID_MIN_CARD_W,
      gap: HISTORY_GRID_GAP,
      inset: SINGER_GRID_INSET,
    })
  }, [])
  const [singerGridMetrics, setSingerGridMetrics] = useState(() => computeInitialSingerGrid(windowWidth))
  const singerCols = singerGridMetrics.cols
  const singerCardWidth = singerGridMetrics.cardWidth
  const singersRef = useRef<TVSingerSummary[]>([])
  singersRef.current = singers
  const singerSessionSeqRef = useRef(0)
  const singerLoadingMoreRef = useRef(false)
  const singerFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const singerResolvedSourceRef = useRef<TVSingerSource>(initialSingerCache?.resolvedSource ?? 'tx')

  // ── Tab 3: 分类歌单 ──────────────────────────────────────────────────────
  const [tagOptions, setTagOptions] = useState<TagOption[]>(() => cachedTagsBySource.get(boardSource) ?? [{ id: '', name: '全部' }])
  const [activeTagId, setActiveTagId] = useState('')
  const activeSortId = songlistState.sortList[boardSource]?.[0]?.id ?? ''
  const initialSonglistCache = activeSortId ? cachedSonglistsByKey.get(`${boardSource}____${activeSortId}`) : undefined
  const [songlists, setSonglists] = useState<ListInfoItem[]>(() => initialSonglistCache?.list ?? [])
  const [songlistPage, setSonglistPage] = useState(1)
  const [songlistHasMore, setSonglistHasMore] = useState(() => initialSonglistCache?.hasMore ?? false)
  const [songlistLoading, setSonglistLoading] = useState(false)
  const [songlistLoadingMore, setSonglistLoadingMore] = useState(false)
  const computeInitialSonglistGrid = useCallback((winW: number) => {
    const containerW = measuredSonglistGridByWinW.get(Math.round(winW)) ?? estimateGridContainerWidth(winW, HISTORY_GRID_CHROME)
    return computeResponsiveGridMetrics({
      containerWidth: containerW,
      minCardWidth: SONGLIST_GRID_MIN_CARD_W,
      gap: HISTORY_GRID_GAP,
    })
  }, [])
  const [songlistGridMetrics, setSonglistGridMetrics] = useState(() => computeInitialSonglistGrid(windowWidth))
  const songlistCols = songlistGridMetrics.cols
  const songlistCardWidth = songlistGridMetrics.cardWidth
  const songlistQueryKeyRef = useRef('')

  useEffect(() => {
    const nextSinger = computeInitialSingerGrid(windowWidth)
    setSingerGridMetrics(prev => (
      prev.cols === nextSinger.cols && Math.abs(prev.cardWidth - nextSinger.cardWidth) <= 1 ? prev : nextSinger
    ))
    const nextSonglist = computeInitialSonglistGrid(windowWidth)
    setSonglistGridMetrics(prev => (
      prev.cols === nextSonglist.cols && Math.abs(prev.cardWidth - nextSonglist.cardWidth) <= 1 ? prev : nextSonglist
    ))
  }, [computeInitialSingerGrid, computeInitialSonglistGrid, windowWidth])

  // ── 焦点与视口感知滚动 refs ───────────────────────────────────────────────
  const activeTabFocus = useRef<FocusNode>(null)
  const tabRankFocus = useTVFocusRef()
  const tabSingerFocus = useTVFocusRef()
  const tabSonglistFocus = useTVFocusRef()
  const sourceRefs = useRef<FocusRefMap>({})
  const notifiedSourceNodes = useRef<FocusRefMap>({})
  const boardRefs = useRef<FocusRefMap>({})
  const notifiedBoardNodes = useRef<FocusRefMap>({})
  const firstBoardFocus = useTVFocusRef()
  const singerFilterRefs = useRef<FocusRefMap>({})
  const notifiedSingerFilterNodes = useRef<FocusRefMap>({})
  const singerRefs = useRef<FocusRefMap>({})
  const notifiedSingerNodes = useRef<FocusRefMap>({})
  const firstSingerFocus = useTVFocusRef()
  const singerLoadMoreFocus = useTVFocusRef()
  const notifiedSingerLoadMoreRef = useRef<FocusNode>(null)
  const tagRefs = useRef<FocusRefMap>({})
  const notifiedTagNodes = useRef<FocusRefMap>({})
  const songlistRefs = useRef<FocusRefMap>({})
  const notifiedSonglistNodes = useRef<FocusRefMap>({})
  const firstSonglistFocus = useTVFocusRef()
  const songlistLoadMoreFocus = useTVFocusRef()
  const notifiedSonglistLoadMoreRef = useRef<FocusNode>(null)

  const contentScrollRef = useRef<ScrollView>(null)
  const singerListRef = useRef<FlatList<TVSingerSummary[]>>(null)
  const songlistListRef = useRef<FlatList<ListInfoItem[]>>(null)
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const singerScrollYRef = useRef(0)
  const singerViewportHRef = useRef(0)
  const songlistScrollYRef = useRef(0)
  const songlistViewportHRef = useRef(0)
  const sectionYRef = useRef<Record<string, number>>({})
  const itemBoxRef = useRef<Record<string, { y: number, height: number }>>({})
  const initialFocusDoneRef = useRef(false)
  const mountedRef = useRef(true)
  const queueFocusRefresh = useTVFocusRefresh()
  const hallTabRef = useRef<MusicHallTab>(hallTab)
  hallTabRef.current = hallTab

  const primaryFocusCbRef = useRef(onPrimaryFocusNodeChange)
  primaryFocusCbRef.current = onPrimaryFocusNodeChange

  useTVNavigationBack(embedded ? undefined : componentId)

  // 保活重入时消费首页快捷入口写入的目标子页（如「关注歌手」→ 歌手 + 我的关注）
  useEffect(() => {
    if (!tabActive) return
    const next = consumePendingMusicHallTarget()
    if (!next) return
    lastHallTabCache = next.tab
    setHallTab(next.tab)
    if (next.singerFilter) setSingerFilter(next.singerFilter as SingerFilterId)
  }, [tabActive])

  useEffect(() => {
    mountedRef.current = true
    if (!tabActive) return
    const reportPrimary = () => {
      const node = (
        hallTab === 'singer'
          ? tabSingerFocus.ref.current
          : hallTab === 'songlist'
            ? tabSonglistFocus.ref.current
            : tabRankFocus.ref.current
      ) as FocusNode
      if (node) primaryFocusCbRef.current?.(node)
    }
    requestAnimationFrame(reportPrimary)
    const timer = setTimeout(() => {
      reportPrimary()
      queueFocusRefresh()
    }, 180)
    return () => {
      clearTimeout(timer)
    }
  }, [hallTab, queueFocusRefresh, tabActive, tabRankFocus.ref, tabSingerFocus.ref, tabSonglistFocus.ref])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (singerFocusTimerRef.current) clearTimeout(singerFocusTimerRef.current)
      primaryFocusCbRef.current?.(null)
    }
  }, [])

  const scrollActiveToTop = useCallback((animated = true) => {
    scrollYRef.current = 0
    singerScrollYRef.current = 0
    songlistScrollYRef.current = 0
    if (hallTabRef.current === 'singer') {
      singerListRef.current?.scrollToOffset({ offset: 0, animated })
    } else if (hallTabRef.current === 'songlist') {
      songlistListRef.current?.scrollToOffset({ offset: 0, animated })
    } else {
      contentScrollRef.current?.scrollTo({ y: 0, animated })
    }
  }, [])

  useEffect(() => {
    if (!onRegisterScrollTop || !tabActive) return
    onRegisterScrollTop(() => { scrollActiveToTop(true) })
    return () => { onRegisterScrollTop(null) }
  }, [onRegisterScrollTop, scrollActiveToTop, tabActive])

  useEffect(() => subscribeFollowedSingers(setFollowedSingers), [])

  useEffect(() => {
    const cached = getCachedTVBoardSource()
    if (cached && (sourceOptions as readonly string[]).includes(cached)) {
      lastBoardSourceCache = cached
      setSourceSel(cached)
      return
    }
    void getData<string>('tv_board_source').then(saved => {
      if (saved && (sourceOptions as readonly string[]).includes(saved)) {
        lastBoardSourceCache = saved
        setCachedTVBoardSource(saved as LX.OnlineSource)
        setSourceSel(saved)
      }
    }).catch(() => { })
  }, [sourceOptions])

  const handleSourceChange = (newSource: string) => {
    if (newSource === sourceSel) return
    lastBoardSourceCache = newSource
    setCachedTVBoardSource(newSource as LX.OnlineSource)
    setSourceSel(newSource)
    setSingers([])
    setSingerPage(1)
    setSingerHasMore(false)
    setSingerLoadingMore(false)
    setTagOptions([{ id: '', name: '全部' }])
    setActiveTagId('')
    setSonglists([])
    setSonglistHasMore(false)
    setSonglistLoadingMore(false)
    setBoardLoadingText(tvText.loading + tvText.hotChart)
    scrollYRef.current = 0
    singerScrollYRef.current = 0
    songlistScrollYRef.current = 0
    contentScrollRef.current?.scrollTo({ y: 0, animated: false })
    singerListRef.current?.scrollToOffset({ offset: 0, animated: false })
    songlistListRef.current?.scrollToOffset({ offset: 0, animated: false })
    requestAnimationFrame(() => { queueFocusRefresh() })
    void saveData('tv_board_source', newSource).catch(() => { })
  }

  const handleHallTabChange = (nextTab: MusicHallTab) => {
    if (nextTab === hallTab) return
    lastHallTabCache = nextTab
    setHallTab(nextTab)
    scrollYRef.current = 0
    singerScrollYRef.current = 0
    songlistScrollYRef.current = 0
    contentScrollRef.current?.scrollTo({ y: 0, animated: false })
    requestAnimationFrame(() => { queueFocusRefresh() })
  }

  // 加载排行榜列表（顶栏瞬切挂载时延后 160ms 发起在线请求，已有缓存则 0ms 秒出）
  useEffect(() => {
    const cached = cachedBoardsBySource.get(boardSource)
    if (cached?.length) {
      setBoardsState({ source: boardSource, list: [...cached] })
      setBoardLoadingText('')
    }
    if (!mountSettled) return
    let alive = true
    const load = async() => {
      try {
        const result = boardSource ? await getBoardsList(boardSource) : []
        if (!alive) return
        const snapshot = [...result]
        if (boardSource && snapshot.length) cachedBoardsBySource.set(boardSource, snapshot)
        setBoardsState({ source: boardSource, list: snapshot })
        setBoardLoadingText(snapshot.length ? '' : tvText.noAvailableCharts)
        // 单容器方案 C（embedded）禁止异步加载完后强抢顶栏焦点；独立屏模式保留首焦兼容
        if (!embedded && !initialFocusDoneRef.current && snapshot.length) {
          initialFocusDoneRef.current = true
          requestAnimationFrame(() => { void focusTVTargetByRef(firstBoardFocus.ref.current) })
        }
      } catch (err: unknown) {
        if (!alive) return
        if (!cached?.length) setBoardsState({ source: boardSource, list: [] })
        setBoardLoadingText(err instanceof Error ? `${tvText.chartLoadFailed}${dot}${err.message}` : tvText.chartLoadFailed)
      }
    }
    void load()
    return () => { alive = false }
  }, [boardSource, embedded, firstBoardFocus.ref, mountSettled])

  // 加载官方榜元信息（封面 + 播放量 + Top3 预览歌），并为缺 Top3 的官方榜异步补拉前 3 首
  useEffect(() => {
    if (!boardSource) return
    setBoardMetas(getCachedBoardMetas(boardSource))
    if (!mountSettled) return
    let alive = true
    void getBoardMetas(boardSource).then(metas => {
      if (!alive) return
      setBoardMetas({ ...metas })
      if (boardsState.source !== boardSource) return
      // 对 KW / MG 等索引接口不自带 Top 3 的平台，静默为前 4 个官方榜补齐真实前 3 首预览
      const officialTargets = boardsState.list.slice(0, 4).filter(b => !(metas[String(b.bangid)]?.tracks?.length))
      if (!officialTargets.length) return
      void Promise.all(officialTargets.map(async(b) => {
        try {
          const detail = await getBoardListDetail(`${boardSource}__${b.bangid}`, 1)
          if (!alive) return
          const preview = detail.list.slice(0, 3).map(s => ({ name: s.name, singer: s.singer }))
          if (preview.length) patchCachedBoardPreviewTracks(boardSource, String(b.bangid), preview)
        } catch { /* ignore individual board preview failure */ }
      })).then(() => {
        if (alive) setBoardMetas({ ...getCachedBoardMetas(boardSource) })
      })
    })
    return () => { alive = false }
  }, [boardSource, boardsState, mountSettled])

  // 加载歌手列表（首屏 60~80 位 + 底部支持分页加载更多；单调序号守卫防切 Tab/切源/切筛选串页）
  useEffect(() => {
    const seq = ++singerSessionSeqRef.current
    singerLoadingMoreRef.current = false
    if (singerFocusTimerRef.current) {
      clearTimeout(singerFocusTimerRef.current)
      singerFocusTimerRef.current = null
    }
    if (hallTab !== 'singer') {
      setSingerLoadingMore(false)
      return
    }
    if (singerFilter === 'followed') {
      setSingersLoading(false)
      setSingerLoadingMore(false)
      setSingerHasMore(false)
      return
    }
    const cacheKey = `${boardSource}__${singerFilter}`
    const cached = cachedSingersByKey.get(cacheKey)
    if (cached?.list.length) {
      singerResolvedSourceRef.current = cached.resolvedSource
      setSingers(cached.list)
      setSingerHasMore(cached.hasMore)
      setSingersLoading(false)
    } else {
      setSingers([])
      setSingersLoading(true)
    }
    if (!mountSettled) return
    let alive = true
    const cfg = SINGER_FILTERS.find(item => item.id === singerFilter) ?? SINGER_FILTERS[0]
    setSingerLoadingMore(false)
    setSingerPage(1)
    if (!cached?.list.length) setSingerHasMore(false)
    void getTVSingersPage({
      source: boardSource,
      area: cfg.area ?? 'all',
      gender: cfg.gender ?? 'all',
      page: 1,
    }).then(res => {
      if (!alive || seq !== singerSessionSeqRef.current) return
      singerResolvedSourceRef.current = res.resolvedSource
      cachedSingersByKey.set(cacheKey, {
        list: res.list,
        hasMore: res.hasMore,
        resolvedSource: res.resolvedSource,
      })
      setSingers(res.list)
      setSingerHasMore(res.hasMore)
    }).catch(() => {
      if (!alive || seq !== singerSessionSeqRef.current) return
      if (!cached?.list.length) {
        setSingers([])
        setSingerHasMore(false)
      }
    }).finally(() => {
      if (alive && seq === singerSessionSeqRef.current) setSingersLoading(false)
    })
    return () => { alive = false }
  }, [boardSource, hallTab, mountSettled, singerFilter])

  const handleLoadMoreSingers = async() => {
    if (!singerHasMore || singerLoadingMoreRef.current || singerFilter === 'followed') return
    const cfg = SINGER_FILTERS.find(item => item.id === singerFilter) ?? SINGER_FILTERS[0]
    const seq = singerSessionSeqRef.current
    const nextPage = singerPage + 1
    singerLoadingMoreRef.current = true
    setSingerLoadingMore(true)
    try {
      const res = await getTVSingersPage({
        source: singerResolvedSourceRef.current,
        area: cfg.area ?? 'all',
        gender: cfg.gender ?? 'all',
        page: nextPage,
      })
      if (!mountedRef.current || seq !== singerSessionSeqRef.current) return
      const seen = new Set(singersRef.current.map(item => `${item.source}_${item.id}`))
      const fresh = res.list.filter(item => !seen.has(`${item.source}_${item.id}`))
      const prevCount = singersRef.current.length
      const prevLast = singersRef.current[prevCount - 1]
      if (fresh.length) setSingers(prev => [...prev, ...fresh])
      setSingerPage(nextPage)
      const nextHasMore = fresh.length > 0 && res.hasMore
      setSingerHasMore(nextHasMore)

      // 翻页回焦：虚拟化列表先滚入新批次首行确保已挂载，再把焦点送入首位歌手
      const targetKey = fresh.length > 0
        ? getSingerKey(fresh[0])
        : (!nextHasMore && prevLast ? getSingerKey(prevLast) : null)
      if (fresh.length > 0) {
        const targetRow = Math.floor(prevCount / Math.max(2, singerCols))
        requestAnimationFrame(() => {
          try {
            singerListRef.current?.scrollToIndex({ index: targetRow, animated: false, viewPosition: 0.3 })
          } catch {
            singerListRef.current?.scrollToOffset({ offset: Math.max(0, targetRow * SINGER_ROW_STRIDE - SINGER_ROW_STRIDE), animated: false })
          }
        })
      }
      if (targetKey) {
        if (singerFocusTimerRef.current) clearTimeout(singerFocusTimerRef.current)
        let tries = 0
        const focusAppended = async() => {
          if (!mountedRef.current || seq !== singerSessionSeqRef.current) return
          const node = singerRefs.current[targetKey]
          if (node) {
            const focused = await focusTVTargetByRef(node)
            if (focused) {
              queueFocusRefresh()
              return
            }
          }
          if (++tries > 18) return
          singerFocusTimerRef.current = setTimeout(() => { void focusAppended() }, 45)
        }
        requestAnimationFrame(() => { void focusAppended() })
      }
    } catch {
      if (mountedRef.current && seq === singerSessionSeqRef.current) {
        showTVToast('加载更多歌手失败，请重试', { tone: 'warn' })
      }
    } finally {
      if (seq === singerSessionSeqRef.current) {
        singerLoadingMoreRef.current = false
        if (mountedRef.current) setSingerLoadingMore(false)
      }
    }
  }

  // 加载分类歌单标签
  useEffect(() => {
    if (hallTab !== 'songlist' || !boardSource) return
    const cachedTags = cachedTagsBySource.get(boardSource)
    if (cachedTags?.length) setTagOptions(cachedTags)
    if (!mountSettled) return
    let alive = true
    void getSonglistTags(boardSource).then(tagInfo => {
      if (!alive) return
      const picked: TagOption[] = [{ id: '', name: '全部' }]
      const seen = new Set<string>([''])
      const pushTag = (id: unknown, name: unknown) => {
        const cleanId = id != null ? String(id).trim() : ''
        const cleanName = typeof name === 'string' ? name.trim() : ''
        if (!cleanId || !cleanName || seen.has(cleanId) || picked.length >= 10) return
        seen.add(cleanId)
        picked.push({ id: cleanId, name: cleanName })
      }
      if (Array.isArray(tagInfo?.hotTag)) {
        for (const t of tagInfo.hotTag) pushTag(t?.id, t?.name)
      }
      if (Array.isArray(tagInfo?.tags)) {
        for (const group of tagInfo.tags) {
          for (const t of (group?.list ?? [])) pushTag(t?.id, t?.name)
        }
      }
      cachedTagsBySource.set(boardSource, picked)
      setTagOptions(picked)
      requestAnimationFrame(() => { queueFocusRefresh() })
    }).catch(() => {
      if (alive && !cachedTags?.length) setTagOptions([{ id: '', name: '全部' }])
    })
    return () => { alive = false }
  }, [boardSource, hallTab, mountSettled, queueFocusRefresh])

  // 加载分类歌单列表
  useEffect(() => {
    if (hallTab !== 'songlist' || !boardSource || !activeSortId) return
    const queryKey = `${boardSource}__${activeTagId}__${activeSortId}`
    songlistQueryKeyRef.current = queryKey
    const cached = cachedSonglistsByKey.get(queryKey)
    if (cached?.list.length) {
      setSonglists(cached.list)
      setSonglistHasMore(cached.hasMore)
      setSonglistLoading(false)
    } else {
      setSonglistLoading(true)
    }
    if (!mountSettled) return
    let alive = true
    setSonglistLoadingMore(false)
    setSonglistPage(1)
    void getSonglistList(boardSource, activeTagId, activeSortId, 1)
      .then(res => {
        if (!alive || songlistQueryKeyRef.current !== queryKey) return
        const nextList = [...res.list]
        const nextHasMore = calcSonglistHasMore(res, 1)
        cachedSonglistsByKey.set(queryKey, { list: nextList, hasMore: nextHasMore })
        setSonglists(nextList)
        setSonglistHasMore(nextHasMore)
      })
      .catch(() => {
        if (!alive || songlistQueryKeyRef.current !== queryKey) return
        if (!cached?.list.length) {
          setSonglists([])
          setSonglistHasMore(false)
        }
      })
      .finally(() => {
        if (alive && songlistQueryKeyRef.current === queryKey) setSonglistLoading(false)
      })
    return () => { alive = false }
  }, [activeSortId, activeTagId, boardSource, hallTab, mountSettled])

  const handleLoadMoreSonglists = async() => {
    if (!songlistHasMore || songlistLoadingMore || !boardSource || !activeSortId) return
    const queryKey = `${boardSource}__${activeTagId}__${activeSortId}`
    setSonglistLoadingMore(true)
    try {
      const nextPage = songlistPage + 1
      const res = await getSonglistList(boardSource, activeTagId, activeSortId, nextPage)
      if (!mountedRef.current || songlistQueryKeyRef.current !== queryKey) return
      const seen = new Set(songlists.map(item => `${item.source}_${item.id}`))
      const fresh = res.list.filter(item => !seen.has(`${item.source}_${item.id}`))
      const prevCount = songlists.length
      const prevLast = songlists[prevCount - 1]
      if (fresh.length) setSonglists(prev => [...prev, ...fresh])
      setSonglistPage(nextPage)
      const nextHasMore = calcSonglistHasMore(res, nextPage, fresh.length)
      setSonglistHasMore(nextHasMore)

      // 翻页回焦：虚拟化列表先滚入新批次首行确保已挂载，再把焦点送入首位歌单
      const targetKey = fresh.length > 0
        ? getSonglistKey(fresh[0], prevCount)
        : (!nextHasMore && prevLast ? getSonglistKey(prevLast, prevCount - 1) : null)
      if (fresh.length > 0) {
        const targetRow = Math.floor(prevCount / Math.max(1, songlistCols))
        const rowStride = Math.round(songlistCardWidth + tvSize(96) + HISTORY_GRID_GAP)
        requestAnimationFrame(() => {
          try {
            songlistListRef.current?.scrollToIndex({ index: targetRow, animated: false, viewPosition: 0.3 })
          } catch {
            songlistListRef.current?.scrollToOffset({ offset: Math.max(0, targetRow * rowStride - rowStride), animated: false })
          }
        })
      }
      if (targetKey) {
        if (singerFocusTimerRef.current) clearTimeout(singerFocusTimerRef.current)
        let tries = 0
        const focusAppended = async() => {
          if (!mountedRef.current || songlistQueryKeyRef.current !== queryKey) return
          const node = songlistRefs.current[targetKey]
          if (node) {
            const focused = await focusTVTargetByRef(node)
            if (focused) {
              queueFocusRefresh()
              return
            }
          }
          if (++tries > 18) return
          singerFocusTimerRef.current = setTimeout(() => { void focusAppended() }, 45)
        }
        requestAnimationFrame(() => { void focusAppended() })
      }
    } catch {
      if (mountedRef.current && songlistQueryKeyRef.current === queryKey) {
        showTVToast('加载更多歌单失败，请重试', { tone: 'warn' })
      }
    } finally {
      if (mountedRef.current && songlistQueryKeyRef.current === queryKey) setSonglistLoadingMore(false)
    }
  }

  const openBoard = (board: BoardItem) => {
    const meta = boardMetas[String(board.bangid)]
    pushTVDetailScreen(componentId, {
      type: 'board',
      id: `${boardSource}__${board.bangid}`,
      source: boardSource,
      title: board.name,
      subtitle: meta?.updateTip || tvText.platformHot,
      cover: meta?.cover || null,
      playCount: meta?.playCount || '',
      board,
    })
  }

  const openSinger = (singer: TVSingerSummary) => {
    pushTVSingerScreen(componentId, {
      id: singer.id,
      source: singer.source,
      name: singer.name,
      avatar: singer.avatar,
      musicCount: singer.musicCount,
      albumCount: singer.albumCount,
      from: `${tvText.musicHall}${dot}歌手`,
    })
  }

  const openSingerActionMenu = (singer: TVSingerSummary) => {
    const followed = isTVSingerFollowed(followedSingers, singer)
    showTVDialog({
      title: singer.name,
      message: followed ? '已在「我的关注」中，可进入主页查看全部歌曲与专辑' : '关注后将同步至音乐馆「我的关注」与歌手详情页',
      buttons: [
        {
          label: '查看歌手主页',
          tone: 'primary',
          autoFocus: true,
          onPress: () => { openSinger(singer) },
        },
        {
          label: followed ? '取消关注' : '♥ 关注歌手',
          tone: followed ? 'danger' : 'dark',
          onPress: () => {
            const inFollowedTab = singerFilter === 'followed'
            const removedIdx = inFollowedTab
              ? followedSingers.findIndex(item => getSingerKey(item) === getSingerKey(singer))
              : -1
            const remaining = inFollowedTab && removedIdx >= 0
              ? followedSingers.filter((_, idx) => idx !== removedIdx)
              : null
            void toggleFollowSinger(singer).then(() => {
              showTVToast(followed ? `已取消关注 ${singer.name}` : `已关注 ${singer.name}`, { tone: followed ? 'default' : 'love' })
              if (!mountedRef.current || !inFollowedTab || !remaining) return
              requestAnimationFrame(() => {
                if (!mountedRef.current) return
                const fallbackTarget = remaining.length > 0
                  ? singerRefs.current[getSingerKey(remaining[Math.min(removedIdx, remaining.length - 1)])]
                  : singerFilterRefs.current.followed
                void focusTVTargetByRef(fallbackTarget ?? singerFilterRefs.current.followed ?? null)
                queueFocusRefresh()
              })
            })
          },
        },
        { label: '取消', tone: 'dark' },
      ],
    })
  }

  const openSonglist = (item: ListInfoItem) => {
    pushTVDetailScreen(componentId, {
      type: 'songlist',
      id: item.id,
      source: item.source,
      title: item.name,
      subtitle: item.desc ?? item.author,
      songlist: item,
    })
  }

  useTVRemoteActions({
    playPause: () => {
      if (playerState.musicInfo.id) {
        pushTVPlayerScreen(componentId)
        return
      }
      if (boards[0]) openBoard(boards[0])
    },
  }, componentId, { enabled: !embedded })

  const sourceRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const boardRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const singerFilterRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const singerRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const tagRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const songlistRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})

  const getActiveTabHandle = () => {
    const node = embedded ? topTabRef?.current : activeTabFocus.current
    return node ? findNodeHandle(node) : null
  }
  const getSourceHandle = (id?: string | null) => (id && sourceRefs.current[id] ? findNodeHandle(sourceRefs.current[id]) : null)
  const bindSourceRef = (id: string) => {
    let cb = sourceRefCbs.current[id]
    if (!cb) {
      cb = (node: FocusNode) => {
        sourceRefs.current[id] = node
        if (!node) return
        if (notifiedSourceNodes.current[id] !== node) {
          notifiedSourceNodes.current[id] = node
          queueFocusRefresh()
        }
      }
      sourceRefCbs.current[id] = cb
    }
    return cb
  }
  const getBoardKey = (item: BoardItem, index: number) => `${boardSource}_${item.bangid}_${index}`
  const getBoardHandle = (key?: string | null) => (key && boardRefs.current[key] ? findNodeHandle(boardRefs.current[key]) : null)
  const bindBoardRef = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let cb = boardRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        boardRefs.current[key] = node
        if (!node) return
        const needSync = syncFirst && firstBoardFocus.ref.current !== node
        if (needSync) firstBoardFocus.ref.current = node as any
        const fresh = notifiedBoardNodes.current[key] !== node
        if (fresh) notifiedBoardNodes.current[key] = node
        if (fresh || needSync) queueFocusRefresh()
      }
      boardRefCbs.current[cacheKey] = cb
    }
    return cb
  }

  const getSingerFilterHandle = (id?: string | null) => (id && singerFilterRefs.current[id] ? findNodeHandle(singerFilterRefs.current[id]) : null)
  const bindSingerFilterRef = (id: string) => {
    let cb = singerFilterRefCbs.current[id]
    if (!cb) {
      cb = (node: FocusNode) => {
        singerFilterRefs.current[id] = node
        if (!node) return
        if (notifiedSingerFilterNodes.current[id] !== node) {
          notifiedSingerFilterNodes.current[id] = node
          queueFocusRefresh()
        }
      }
      singerFilterRefCbs.current[id] = cb
    }
    return cb
  }
  const getSingerKey = useCallback((item: TVSingerSummary) => `${item.source}_${item.id}`, [])
  const getSingerHandle = (key?: string | null) => (key && singerRefs.current[key] ? findNodeHandle(singerRefs.current[key]) : null)
  const bindSingerRef = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let cb = singerRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        singerRefs.current[key] = node
        if (!node) return
        const needSync = syncFirst && firstSingerFocus.ref.current !== node
        if (needSync) firstSingerFocus.ref.current = node as any
        const fresh = notifiedSingerNodes.current[key] !== node
        if (fresh) notifiedSingerNodes.current[key] = node
        if (fresh || needSync) queueFocusRefresh()
      }
      singerRefCbs.current[cacheKey] = cb
    }
    return cb
  }

  const getTagHandle = (id?: string | null) => {
    const key = id ?? '__all__'
    return tagRefs.current[key] ? findNodeHandle(tagRefs.current[key]) : null
  }
  const bindTagRef = (key: string) => {
    let cb = tagRefCbs.current[key]
    if (!cb) {
      cb = (node: FocusNode) => {
        tagRefs.current[key] = node
        if (!node) return
        if (notifiedTagNodes.current[key] !== node) {
          notifiedTagNodes.current[key] = node
          queueFocusRefresh()
        }
      }
      tagRefCbs.current[key] = cb
    }
    return cb
  }
  const getSonglistKey = (item: ListInfoItem, idx: number) => `${item.source}_${item.id}_${idx}`
  const getSonglistHandle = (key?: string | null) => (key && songlistRefs.current[key] ? findNodeHandle(songlistRefs.current[key]) : null)
  const bindSonglistRef = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let cb = songlistRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        songlistRefs.current[key] = node
        if (!node) return
        const needSync = syncFirst && firstSonglistFocus.ref.current !== node
        if (needSync) firstSonglistFocus.ref.current = node as any
        const fresh = notifiedSonglistNodes.current[key] !== node
        if (fresh) notifiedSonglistNodes.current[key] = node
        if (fresh || needSync) queueFocusRefresh()
      }
      songlistRefCbs.current[cacheKey] = cb
    }
    return cb
  }
  const bindSingerLoadMoreRef = useCallback((node: FocusNode) => {
    singerLoadMoreFocus.ref.current = node as any
    if (node && notifiedSingerLoadMoreRef.current !== node) {
      notifiedSingerLoadMoreRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, singerLoadMoreFocus.ref])
  const bindSonglistLoadMoreRef = useCallback((node: FocusNode) => {
    songlistLoadMoreFocus.ref.current = node as any
    if (node && notifiedSonglistLoadMoreRef.current !== node) {
      notifiedSonglistLoadMoreRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, songlistLoadMoreFocus.ref])

  const revealGridRow = useCallback((
    listRef: React.RefObject<FlatList<any>>,
    scrollPosRef: React.MutableRefObject<number>,
    viewportRef: React.MutableRefObject<number>,
    rowIndex: number,
    rowStride: number,
  ) => {
    const scroller = listRef.current
    if (!scroller) return
    if (rowIndex <= 0) {
      if (scrollPosRef.current > 0) {
        scrollPosRef.current = 0
        scroller.scrollToOffset({ offset: 0, animated: true })
      }
      return
    }
    const viewport = viewportRef.current
    if (viewport <= 0) return
    const margin = tvSize(16)
    const top = rowIndex * rowStride
    const bottom = top + rowStride - HISTORY_GRID_GAP
    const y = scrollPosRef.current
    if (bottom > y + viewport - margin) {
      const targetY = Math.max(0, bottom - viewport + margin)
      scrollPosRef.current = targetY
      scroller.scrollToOffset({ offset: targetY, animated: true })
    } else if (top < y + margin) {
      const targetY = Math.max(0, top - margin)
      scrollPosRef.current = targetY
      scroller.scrollToOffset({ offset: targetY, animated: true })
    }
  }, [])

  const revealItem = useCallback((sectionKey: string, itemKey: string, isFirstRow: boolean, includeSectionHeader = false) => {
    const scroller = contentScrollRef.current
    if (!scroller) return
    if (isFirstRow) {
      if (scrollYRef.current > 0) scroller.scrollTo({ y: 0, animated: true })
      return
    }
    const box = itemBoxRef.current[itemKey]
    const viewport = viewportHRef.current
    if (!box || viewport <= 0) return
    const margin = tvSize(16)
    const sectionTop = sectionYRef.current[sectionKey] ?? 0
    const headingOffset = (sectionKey === 'official' || sectionKey === 'featured') ? tvSize(44) : 0
    const top = includeSectionHeader ? Math.max(0, sectionTop - tvSize(6)) : (sectionTop + headingOffset + box.y)
    const bottom = sectionTop + headingOffset + box.y + box.height
    const y = scrollYRef.current
    if (bottom > y + viewport - margin) {
      scroller.scrollTo({ y: Math.max(0, bottom - viewport + margin), animated: true })
    } else if (top < y + margin) {
      scroller.scrollTo({ y: Math.max(0, top - margin), animated: true })
    }
  }, [])

  const officialBoards = useMemo(() => boards.slice(0, 4), [boards])
  const featuredBoards = useMemo(() => boards.slice(4), [boards])
  const visibleSingers = singerFilter === 'followed' ? followedSingers : singers
  const singerRows = useMemo(() => {
    const cols = Math.max(2, singerCols)
    const rows: TVSingerSummary[][] = []
    for (let i = 0; i < visibleSingers.length; i += cols) {
      rows.push(visibleSingers.slice(i, i + cols))
    }
    return rows
  }, [singerCols, visibleSingers])
  const songlistRows = useMemo(() => {
    const cols = Math.max(1, songlistCols)
    const rows: ListInfoItem[][] = []
    for (let i = 0; i < songlists.length; i += cols) {
      rows.push(songlists.slice(i, i + cols))
    }
    return rows
  }, [songlistCols, songlists])
  const songlistRowStride = Math.round(songlistCardWidth + tvSize(96) + HISTORY_GRID_GAP)

  const tabRankHandle = tabRankFocus.getNodeHandle() ?? undefined
  const tabSingerHandle = tabSingerFocus.getNodeHandle() ?? undefined
  const tabSonglistHandle = tabSonglistFocus.getNodeHandle() ?? undefined
  const activeSubTabHandle = hallTab === 'rank' ? tabRankHandle : hallTab === 'singer' ? tabSingerHandle : tabSonglistHandle
  const firstSourceHandle = getSourceHandle(sourceTabs[0]?.id) ?? undefined
  const activeSingerFilterHandle = getSingerFilterHandle(singerFilter) ?? getSingerFilterHandle('hot') ?? undefined
  const activeTagHandle = getTagHandle(activeTagId || '__all__') ?? getTagHandle('__all__') ?? undefined

  const hasBoards = boards.length > 0
  const hasSingers = visibleSingers.length > 0
  const hasSonglists = songlists.length > 0
  const firstBoardHandle = hasBoards ? (firstBoardFocus.getNodeHandle() ?? undefined) : undefined
  const firstSingerHandle = hasSingers ? (firstSingerFocus.getNodeHandle() ?? undefined) : undefined
  const singerLoadMoreHandle = singerFilter !== 'followed' && singerHasMore
    ? (singerLoadMoreFocus.getNodeHandle() ?? undefined)
    : undefined
  const firstSonglistHandle = hasSonglists ? (firstSonglistFocus.getNodeHandle() ?? undefined) : undefined
  const songlistLoadMoreHandle = songlistHasMore ? (songlistLoadMoreFocus.getNodeHandle() ?? undefined) : undefined
  const lastSingerHandle = visibleSingers.length
    ? (getSingerHandle(getSingerKey(visibleSingers[visibleSingers.length - 1])) ?? undefined)
    : singerLoadMoreHandle
  const lastSonglistHandle = songlists.length
    ? (getSonglistHandle(getSonglistKey(songlists[songlists.length - 1], songlists.length - 1)) ?? undefined)
    : songlistLoadMoreHandle
  const handleLoadMoreSingersRef = useRef(handleLoadMoreSingers)
  handleLoadMoreSingersRef.current = handleLoadMoreSingers
  const handleLoadMoreSonglistsRef = useRef(handleLoadMoreSonglists)
  handleLoadMoreSonglistsRef.current = handleLoadMoreSonglists

  const getSingerRowKey = useCallback((row: TVSingerSummary[], rowIndex: number) => (
    `srow_${rowIndex}_${row[0] ? getSingerKey(row[0]) : 'e'}`
  ), [getSingerKey])
  const getSingerRowLayout = useCallback((_: unknown, rowIndex: number) => ({
    length: SINGER_ROW_STRIDE,
    offset: SINGER_ROW_STRIDE * rowIndex,
    index: rowIndex,
  }), [])
  const getSonglistRowKey = useCallback((row: ListInfoItem[], rowIndex: number) => (
    `slrow_${rowIndex}_${row[0] ? `${row[0].source}_${row[0].id}` : 'e'}`
  ), [])
  const getSonglistRowLayout = useCallback((_: unknown, rowIndex: number) => ({
    length: songlistRowStride,
    offset: songlistRowStride * rowIndex,
    index: rowIndex,
  }), [songlistRowStride])
  const handleSingerListScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    singerScrollYRef.current = e.nativeEvent.contentOffset.y
  }, [])
  const handleSonglistListScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    songlistScrollYRef.current = e.nativeEvent.contentOffset.y
  }, [])
  const handleSingerLoadMoreFocus = useCallback((focused: boolean) => {
    if (focused) singerListRef.current?.scrollToEnd({ animated: true })
  }, [])
  const handleSingerLoadMorePress = useCallback(() => {
    void handleLoadMoreSingersRef.current()
  }, [])
  const handleSonglistLoadMoreFocus = useCallback((focused: boolean) => {
    if (focused) songlistListRef.current?.scrollToEnd({ animated: true })
  }, [])
  const handleSonglistLoadMorePress = useCallback(() => {
    void handleLoadMoreSonglistsRef.current()
  }, [])
  const showSingerLoadMore = singerFilter !== 'followed' && singerHasMore
  const singerListFooter = useMemo(() => (showSingerLoadMore ? (
    <View style={styles.loadMoreWrap}>
      <TVButton
        ref={bindSingerLoadMoreRef as any}
        label={singerLoadingMore ? tvText.loading : '加载更多歌手'}
        tone="dark"
        onTVFocusChange={handleSingerLoadMoreFocus}
        onPress={handleSingerLoadMorePress}
        nextFocusUp={lastSingerHandle}
        nextFocusLeft={singerLoadMoreHandle}
        nextFocusRight={singerLoadMoreHandle}
        nextFocusDown={singerLoadMoreHandle}
      />
    </View>
  ) : null), [bindSingerLoadMoreRef, handleSingerLoadMoreFocus, handleSingerLoadMorePress, lastSingerHandle, showSingerLoadMore, singerLoadMoreHandle, singerLoadingMore])
  const songlistListFooter = useMemo(() => (songlistHasMore ? (
    <View style={styles.loadMoreWrap}>
      <TVButton
        ref={bindSonglistLoadMoreRef as any}
        label={songlistLoadingMore ? tvText.loading : tvText.loadMore}
        tone="dark"
        onTVFocusChange={handleSonglistLoadMoreFocus}
        onPress={handleSonglistLoadMorePress}
        nextFocusUp={lastSonglistHandle}
        nextFocusLeft={songlistLoadMoreHandle}
        nextFocusRight={songlistLoadMoreHandle}
        nextFocusDown={songlistLoadMoreHandle}
      />
    </View>
  ) : null), [bindSonglistLoadMoreRef, handleSonglistLoadMoreFocus, handleSonglistLoadMorePress, lastSonglistHandle, songlistHasMore, songlistLoadMoreHandle, songlistLoadingMore])

  const subTabDownHandle = hallTab === 'rank'
    ? (hasBoards ? firstBoardHandle : undefined)
    : hallTab === 'singer'
      ? activeSingerFilterHandle
      : activeTagHandle

  const renderBoardCard = (item: BoardItem, globalIndex: number, sectionKey: string, sectionIndex: number) => {
    const key = getBoardKey(item, globalIndex)
    const meta = boardMetas[String(item.bangid)]
    const tint = BOARD_CARD_TINTS[globalIndex % BOARD_CARD_TINTS.length]
    const total = boards.length
    const col = globalIndex % 2
    const row = Math.floor(globalIndex / 2)
    const lastRow = Math.floor((total - 1) / 2)
    const selfHandle = getBoardHandle(key) ?? undefined
    const upKey = row === 0 ? null : getBoardKey(boards[globalIndex - 2], globalIndex - 2)
    const downIndex = globalIndex + 2 < total
      ? globalIndex + 2
      : (row < lastRow ? total - 1 : -1)
    const downKey = downIndex >= 0 ? getBoardKey(boards[downIndex], downIndex) : null
    const leftKey = col === 0 ? null : getBoardKey(boards[globalIndex - 1], globalIndex - 1)
    const rightKey = (col === 1 || globalIndex === total - 1) ? null : getBoardKey(boards[globalIndex + 1], globalIndex + 1)

    return (
      <View
        key={key}
        style={styles.boardCardSlot}
        onLayout={e => { itemBoxRef.current[key] = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height } }}
      >
        <Focusable
          ref={bindBoardRef(key, globalIndex === 0) as any}
          style={[styles.boardCard, { backgroundColor: palette.cardBg, borderColor: palette.border }]}
          focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
          hasTVPreferredFocus={!embedded && hallTab === 'rank' && globalIndex === 0}
          onTVFocusChange={focused => {
            if (focused) revealItem(sectionKey, key, globalIndex < 2, sectionKey === 'featured' && sectionIndex < 2)
          }}
          onPress={() => { openBoard(item) }}
          nextFocusUp={row === 0 ? (tabRankHandle ?? selfHandle) : (getBoardHandle(upKey) ?? undefined)}
          nextFocusDown={downKey ? (getBoardHandle(downKey) ?? undefined) : selfHandle}
          nextFocusLeft={leftKey ? (getBoardHandle(leftKey) ?? selfHandle) : selfHandle}
          nextFocusRight={rightKey ? (getBoardHandle(rightKey) ?? selfHandle) : selfHandle}
        >
          {focused => (
            <>
              <View style={[styles.boardCoverBox, { backgroundColor: tint }]}>
                {meta?.cover ? (
                  <>
                    <Image url={meta.cover} preferredSize={300} style={styles.boardCoverImg as ImageStyle} resizeMode="cover" />
                    <View style={styles.boardCoverScrim} />
                  </>
                ) : (
                  <TVText variant="sectionTitle" style={styles.boardCoverTitle} numberOfLines={2}>
                    {item.name}
                  </TVText>
                )}
                {meta?.playCount ? (
                  <View style={styles.playCountPill}>
                    <TVText variant="caption" style={styles.playCountText} numberOfLines={1}>
                      {`🎧 ${meta.playCount}`}
                    </TVText>
                  </View>
                ) : meta?.updateTip ? (
                  <View style={styles.playCountPill}>
                    <TVText variant="caption" style={styles.playCountText} numberOfLines={1}>
                      {meta.updateTip}
                    </TVText>
                  </View>
                ) : null}
              </View>

              <View style={styles.boardInfo}>
                <TVText
                  variant="cardTitle"
                  color={focused ? palette.focusSurfaceText : palette.text}
                  style={styles.boardTitle}
                  numberOfLines={1}
                >
                  {item.name}
                </TVText>
                {meta?.tracks?.length ? (
                  <View style={styles.previewList}>
                    {meta.tracks.slice(0, 3).map((track, idx) => (
                      <TVText
                        key={`${key}_t_${idx}`}
                        variant="caption"
                        color={focused ? palette.focusSurfaceSubtext : palette.subtext}
                        style={styles.previewLine}
                        numberOfLines={1}
                      >
                        {`${idx + 1}  ${track.name}${track.singer ? ` - ${track.singer}` : ''}`}
                      </TVText>
                    ))}
                  </View>
                ) : (
                  <TVText
                    variant="caption"
                    color={focused ? palette.focusSurfaceSubtext : palette.dimText}
                    style={styles.previewFallback}
                    numberOfLines={2}
                  >
                    {`${getSourceName(boardSource)} 官方热歌榜单 · 按 OK 查看完整歌曲`}
                  </TVText>
                )}
              </View>
            </>
          )}
        </Focusable>
      </View>
    )
  }

  const followedSingerLookup = useMemo(() => {
    const idKeys = new Set<string>()
    const nameKeys = new Set<string>()
    for (const s of followedSingers) {
      const id = (s.id ?? '').trim()
      if (id) idKeys.add(`${s.source}_${id}`)
      const nk = normalizeSingerNameKey(s.name ?? '')
      if (nk) nameKeys.add(nk)
    }
    return { idKeys, nameKeys }
  }, [followedSingers])

  const historyGridActionsRef = useRef<HistoryGridActions>({
    onSingerRowFocus: row => { revealGridRow(singerListRef, singerScrollYRef, singerViewportHRef, row, SINGER_ROW_STRIDE) },
    onSingerPress: singer => { openSinger(singer) },
    onSingerLongPress: singer => { openSingerActionMenu(singer) },
    onSonglistRowFocus: row => { revealGridRow(songlistListRef, songlistScrollYRef, songlistViewportHRef, row, songlistRowStride) },
    onSonglistPress: item => { openSonglist(item) },
  })
  historyGridActionsRef.current.onSingerRowFocus = row => { revealGridRow(singerListRef, singerScrollYRef, singerViewportHRef, row, SINGER_ROW_STRIDE) }
  historyGridActionsRef.current.onSingerPress = openSinger
  historyGridActionsRef.current.onSingerLongPress = openSingerActionMenu
  historyGridActionsRef.current.onSonglistRowFocus = row => { revealGridRow(songlistListRef, songlistScrollYRef, songlistViewportHRef, row, songlistRowStride) }
  historyGridActionsRef.current.onSonglistPress = openSonglist

  const contentBody = (
    <>
      <View style={styles.headerBlock}>
        <TVText variant="pageTitle" style={styles.pageTitle}>{tvText.musicHall}</TVText>
        <View style={styles.subHeaderRow}>
          <View style={styles.hallTabs}>
            {([
              { id: 'rank', label: '排行', focusRef: tabRankFocus },
              { id: 'singer', label: '歌手', focusRef: tabSingerFocus },
              { id: 'songlist', label: '分类歌单', focusRef: tabSonglistFocus },
            ] as const).map((tab, idx, arr) => {
              const isActive = hallTab === tab.id
              const selfHandle = tab.focusRef.getNodeHandle() ?? undefined
              const prevHandle = idx > 0 ? (arr[idx - 1].focusRef.getNodeHandle() ?? undefined) : undefined
              const nextHandle = idx < arr.length - 1
                ? (arr[idx + 1].focusRef.getNodeHandle() ?? undefined)
                : firstSourceHandle
              return (
                <Focusable
                  key={tab.id}
                  ref={tab.focusRef.ref as any}
                  style={[styles.hallTab, isActive ? { backgroundColor: palette.accentBg } : null]}
                  focusStyle={[styles.hallTabFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { handleHallTabChange(tab.id) }}
                  nextFocusUp={getActiveTabHandle() ?? selfHandle}
                  nextFocusLeft={idx === 0 ? selfHandle : prevHandle}
                  nextFocusRight={idx < arr.length - 1 || sourceTabs.length > 0 ? nextHandle : selfHandle}
                  nextFocusDown={subTabDownHandle}
                >
                  {focused => (
                    <View style={styles.hallTabInner}>
                      <TVText
                        variant="body"
                        color={focused ? palette.focusText : (isActive ? palette.accentText : palette.subtext)}
                        style={[
                          styles.hallTabText,
                          isActive ? styles.hallTabTextActive : null,
                          focused ? styles.hallTabTextFocused : null,
                        ]}
                      >
                        {tab.label}
                      </TVText>
                      {/* 下划线常驻占位只切透明度：防止离焦/获焦时卸载挂载导致顶栏增高 6px、整页跳动 */}
                      <View
                        style={[
                          styles.hallTabUnderline,
                          { backgroundColor: palette.accent, opacity: isActive && !focused ? 1 : 0 },
                        ]}
                      />
                    </View>
                  )}
                </Focusable>
              )
            })}
          </View>

          <View style={styles.sourceBar}>
            {sourceTabs.map((tab, index) => {
              const selfHandle = getSourceHandle(tab.id) ?? undefined
              const isSelected = sourceSel === tab.id
              return (
                <Focusable
                  key={tab.id}
                  ref={bindSourceRef(tab.id) as any}
                  style={[
                    styles.sourceTab,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    isSelected ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.pillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { handleSourceChange(tab.id) }}
                  nextFocusUp={getActiveTabHandle() ?? selfHandle}
                  nextFocusLeft={index === 0 ? tabSonglistHandle : (getSourceHandle(sourceTabs[index - 1]?.id) ?? undefined)}
                  nextFocusRight={index === sourceTabs.length - 1 ? selfHandle : (getSourceHandle(sourceTabs[index + 1]?.id) ?? undefined)}
                  nextFocusDown={subTabDownHandle}
                >
                  {focused => (
                    <TVText
                      variant="caption"
                      color={focused ? palette.focusText : (isSelected ? palette.accentText : palette.subtext)}
                      style={[
                        isSelected ? styles.sourceTabTextActive : styles.sourceTabText,
                        focused ? styles.pillTextFocused : null,
                      ]}
                    >
                      {tab.label}
                    </TVText>
                  )}
                </Focusable>
              )
            })}
          </View>
        </View>
      </View>

      {hallTab === 'rank' ? (
        <ScrollView
          ref={contentScrollRef}
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          scrollEventThrottle={80}
          onScroll={e => { scrollYRef.current = e.nativeEvent.contentOffset.y }}
          onLayout={e => { viewportHRef.current = e.nativeEvent.layout.height }}
        >
          {boards.length === 0 ? (
            boardLoadingText.includes('失败')
              ? <TVText variant="meta" style={styles.emptyHint}>{boardLoadingText}</TVText>
              : <TVPosterGridSkeleton columns={3} rows={2} cardWidth={tvSize(340)} coverHeight={tvSize(120)} gap={tvSize(18)} />
          ) : (
            <>
              <View onLayout={e => { sectionYRef.current.official = e.nativeEvent.layout.y }}>
                <TVText variant="sectionTitle" style={styles.sectionHeading}>官方榜</TVText>
                <View style={styles.boardGrid}>
                  {officialBoards.map((item, idx) => renderBoardCard(item, idx, 'official', idx))}
                </View>
              </View>

              {featuredBoards.length > 0 ? (
                <View style={styles.featuredSection} onLayout={e => { sectionYRef.current.featured = e.nativeEvent.layout.y }}>
                  <TVText variant="sectionTitle" style={styles.sectionHeading}>特色榜</TVText>
                  <View style={styles.boardGrid}>
                    {featuredBoards.map((item, idx) => renderBoardCard(item, officialBoards.length + idx, 'featured', idx))}
                  </View>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      ) : hallTab === 'singer' ? (
        <View style={styles.virtualBody}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterWrap} contentContainerStyle={styles.filterContent}>
            {SINGER_FILTERS.map((flt, idx) => {
              const selfHandle = getSingerFilterHandle(flt.id) ?? undefined
              const active = singerFilter === flt.id
              const label = flt.id === 'followed' && followedSingers.length > 0
                ? `${flt.label} (${followedSingers.length})`
                : flt.label
              return (
                <Focusable
                  key={flt.id}
                  ref={bindSingerFilterRef(flt.id) as any}
                  style={[
                    styles.filterPill,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    active ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.pillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => {
                    setSingerFilter(flt.id)
                    singerScrollYRef.current = 0
                    singerListRef.current?.scrollToOffset({ offset: 0, animated: false })
                  }}
                  nextFocusUp={tabSingerHandle ?? selfHandle}
                  nextFocusLeft={idx === 0 ? selfHandle : (getSingerFilterHandle(SINGER_FILTERS[idx - 1]?.id) ?? undefined)}
                  nextFocusRight={idx === SINGER_FILTERS.length - 1 ? selfHandle : (getSingerFilterHandle(SINGER_FILTERS[idx + 1]?.id) ?? undefined)}
                  nextFocusDown={hasSingers ? firstSingerHandle : selfHandle}
                >
                  {focused => (
                    <TVText
                      variant="caption"
                      color={focused ? palette.focusText : (active ? palette.accentText : palette.subtext)}
                      style={[
                        active ? styles.filterTextActive : styles.filterText,
                        focused ? styles.pillTextFocused : null,
                      ]}
                    >
                      {label}
                    </TVText>
                  )}
                </Focusable>
              )
            })}
          </ScrollView>

          <View
            style={styles.virtualListWrap}
            onLayout={e => {
              const layoutW = e.nativeEvent.layout.width
              singerViewportHRef.current = e.nativeEvent.layout.height
              if (layoutW <= 0) return
              measuredSingerGridByWinW.set(Math.round(windowWidth), layoutW)
              const next = computeResponsiveGridMetrics({
                containerWidth: layoutW,
                minCardWidth: SINGER_GRID_MIN_CARD_W,
                gap: HISTORY_GRID_GAP,
                inset: SINGER_GRID_INSET,
              })
              setSingerGridMetrics(prev => (
                prev.cols === next.cols && Math.abs(prev.cardWidth - next.cardWidth) <= 1 ? prev : next
              ))
            }}
          >
            {singersLoading && !visibleSingers.length ? (
              <TVPosterGridSkeleton columns={singerCols} rows={2} cardWidth={singerCardWidth} coverHeight={tvSize(118)} gap={HISTORY_GRID_GAP} />
            ) : !visibleSingers.length ? (
              <TVText variant="meta" style={styles.emptyHint}>
                {singerFilter === 'followed' ? '还没有关注的歌手 · 可在歌手详情页或「搜索 → 歌手」中点击关注收藏到这里' : '暂无歌手数据'}
              </TVText>
            ) : (
              <FlatList
                ref={singerListRef}
                data={singerRows}
                keyExtractor={getSingerRowKey}
                getItemLayout={getSingerRowLayout}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={false}
                initialNumToRender={4}
                maxToRenderPerBatch={4}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                scrollEventThrottle={80}
                onScroll={handleSingerListScroll}
                contentContainerStyle={styles.singerListContent}
                ListFooterComponent={singerListFooter}
                renderItem={({ item: rowItems, index: row }) => {
                  const cols = Math.max(2, singerCols)
                  const total = visibleSingers.length
                  const lastRow = Math.floor((total - 1) / cols)
                  return (
                    <View style={[styles.singerRow, { height: SINGER_ROW_STRIDE, paddingBottom: HISTORY_GRID_GAP }]}>
                      {rowItems.map((singer, col) => {
                        const index = row * cols + col
                        const key = getSingerKey(singer)
                        const selfHandle = getSingerHandle(key) ?? undefined
                        const upKey = row === 0 ? null : getSingerKey(visibleSingers[index - cols])
                        const downIndex = index + cols < total
                          ? index + cols
                          : (row < lastRow ? total - 1 : -1)
                        const downKey = downIndex >= 0 ? getSingerKey(visibleSingers[downIndex]) : null
                        const leftKey = col === 0 ? null : getSingerKey(visibleSingers[index - 1])
                        const rightKey = (col === cols - 1 || index === total - 1) ? null : getSingerKey(visibleSingers[index + 1])
                        const targetId = (singer.id ?? '').trim()
                        const targetNameKey = normalizeSingerNameKey(singer.name ?? '')
                        const followed = (!!targetId && followedSingerLookup.idKeys.has(`${singer.source}_${targetId}`)) ||
                          (!!targetNameKey && followedSingerLookup.nameKeys.has(targetNameKey))

                        return (
                          <HistorySingerCard
                            key={key}
                            singer={singer}
                            row={row}
                            cardWidth={singerCardWidth}
                            followed={followed}
                            palette={palette}
                            isSmoothMode={isSmoothMode}
                            bindRef={bindSingerRef(key, index === 0)}
                            actionsRef={historyGridActionsRef}
                            nextFocusUp={row === 0 ? (activeSingerFilterHandle ?? tabSingerHandle ?? selfHandle) : (getSingerHandle(upKey) ?? selfHandle)}
                            nextFocusDown={downKey ? (getSingerHandle(downKey) ?? selfHandle) : (singerLoadMoreHandle ?? selfHandle)}
                            nextFocusLeft={leftKey ? (getSingerHandle(leftKey) ?? selfHandle) : selfHandle}
                            nextFocusRight={rightKey ? (getSingerHandle(rightKey) ?? selfHandle) : selfHandle}
                          />
                        )
                      })}
                    </View>
                  )
                }}
              />
            )}
          </View>
        </View>
      ) : (
        <View style={styles.virtualBody}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterWrap} contentContainerStyle={styles.filterContent}>
            {tagOptions.map((tag, idx) => {
              const mapKey = tag.id || '__all__'
              const selfHandle = getTagHandle(mapKey) ?? undefined
              const active = activeTagId === tag.id
              const prevKey = idx > 0 ? (tagOptions[idx - 1].id || '__all__') : null
              const nextKey = idx < tagOptions.length - 1 ? (tagOptions[idx + 1].id || '__all__') : null
              return (
                <Focusable
                  key={mapKey}
                  ref={bindTagRef(mapKey) as any}
                  style={[
                    styles.filterPill,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    active ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.pillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => {
                    setActiveTagId(tag.id)
                    songlistScrollYRef.current = 0
                    songlistListRef.current?.scrollToOffset({ offset: 0, animated: false })
                  }}
                  nextFocusUp={tabSonglistHandle ?? selfHandle}
                  nextFocusLeft={prevKey ? (getTagHandle(prevKey) ?? undefined) : selfHandle}
                  nextFocusRight={nextKey ? (getTagHandle(nextKey) ?? undefined) : selfHandle}
                  nextFocusDown={hasSonglists ? firstSonglistHandle : selfHandle}
                >
                  {focused => (
                    <TVText
                      variant="caption"
                      color={focused ? palette.focusText : (active ? palette.accentText : palette.subtext)}
                      style={[
                        active ? styles.filterTextActive : styles.filterText,
                        focused ? styles.pillTextFocused : null,
                      ]}
                    >
                      {tag.name}
                    </TVText>
                  )}
                </Focusable>
              )
            })}
          </ScrollView>

          <View
            style={styles.virtualListWrap}
            onLayout={e => {
              const layoutW = e.nativeEvent.layout.width
              songlistViewportHRef.current = e.nativeEvent.layout.height
              if (layoutW <= 0) return
              measuredSonglistGridByWinW.set(Math.round(windowWidth), layoutW)
              const next = computeResponsiveGridMetrics({
                containerWidth: layoutW,
                minCardWidth: SONGLIST_GRID_MIN_CARD_W,
                gap: HISTORY_GRID_GAP,
              })
              setSonglistGridMetrics(prev => (
                prev.cols === next.cols && Math.abs(prev.cardWidth - next.cardWidth) <= 1 ? prev : next
              ))
            }}
          >
            {songlistLoading && !songlists.length ? (
              <TVPosterGridSkeleton columns={songlistCols} rows={2} cardWidth={songlistCardWidth} coverHeight={Math.max(tvSize(130), songlistCardWidth - tvSize(16))} gap={HISTORY_GRID_GAP} />
            ) : !songlists.length ? (
              <TVText variant="meta" style={styles.emptyHint}>该分类暂无歌单</TVText>
            ) : (
              <FlatList
                ref={songlistListRef}
                data={songlistRows}
                keyExtractor={getSonglistRowKey}
                getItemLayout={getSonglistRowLayout}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={false}
                initialNumToRender={4}
                maxToRenderPerBatch={4}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                scrollEventThrottle={80}
                onScroll={handleSonglistListScroll}
                contentContainerStyle={styles.scrollContent}
                ListFooterComponent={songlistListFooter}
                renderItem={({ item: rowItems, index: row }) => {
                  const cols = Math.max(1, songlistCols)
                  const total = songlists.length
                  const lastRow = Math.floor((total - 1) / cols)
                  return (
                    <View style={[styles.songlistRow, { height: songlistRowStride, paddingBottom: HISTORY_GRID_GAP }]}>
                      {rowItems.map((item, col) => {
                        const index = row * cols + col
                        const key = getSonglistKey(item, index)
                        const selfHandle = getSonglistHandle(key) ?? undefined
                        const upKey = row === 0 ? null : getSonglistKey(songlists[index - cols], index - cols)
                        const downIndex = index + cols < total
                          ? index + cols
                          : (row < lastRow ? total - 1 : -1)
                        const downKey = downIndex >= 0 ? getSonglistKey(songlists[downIndex], downIndex) : null
                        const leftKey = col === 0 ? null : getSonglistKey(songlists[index - 1], index - 1)
                        const rightKey = (col === cols - 1 || index === total - 1) ? null : getSonglistKey(songlists[index + 1], index + 1)

                        return (
                          <HistorySonglistCard
                            key={key}
                            item={item}
                            index={index}
                            row={row}
                            cardWidth={songlistCardWidth}
                            bindRef={bindSonglistRef(key, index === 0)}
                            actionsRef={historyGridActionsRef}
                            nextFocusUp={row === 0 ? (activeTagHandle ?? tabSonglistHandle ?? selfHandle) : (getSonglistHandle(upKey) ?? selfHandle)}
                            nextFocusDown={downKey ? (getSonglistHandle(downKey) ?? selfHandle) : (songlistHasMore ? (songlistLoadMoreHandle ?? selfHandle) : selfHandle)}
                            nextFocusLeft={leftKey ? (getSonglistHandle(leftKey) ?? selfHandle) : selfHandle}
                            nextFocusRight={rightKey ? (getSonglistHandle(rightKey) ?? selfHandle) : selfHandle}
                          />
                        )
                      })}
                    </View>
                  )
                }}
              />
            )}
          </View>
        </View>
      )}
    </>
  )

  if (embedded) return contentBody

  return (
    <TVStandaloneTabScaffold>
      <TVTopTabs
        items={createTVTabs(componentId, 'new')}
        activeId="new"
        backComponentId={componentId}
        nextFocusDown={activeSubTabHandle}
        activeTabRef={activeTabFocus as any}
        onActiveTabReady={queueFocusRefresh}
      />
      {contentBody}
    </TVStandaloneTabScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | ImageStyle | any> = {
  headerBlock: {
    marginBottom: tvSize(14),
  },
  pageTitle: {
    fontSize: tvFont(38),
    lineHeight: tvFont(44),
  },
  subHeaderRow: {
    height: tvSize(48),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(16),
    marginTop: tvSize(10),
  },
  hallTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
  },
  hallTab: {
    height: tvSize(44),
    paddingHorizontal: tvSize(16),
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hallTabFocused: {
    transform: [{ scale: 1.04 }],
  },
  hallTabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: tvSize(3),
  },
  hallTabText: {
    fontSize: tvFont(19),
    lineHeight: tvFont(24),
    fontWeight: '700',
  },
  hallTabTextActive: {
    fontWeight: '800',
  },
  hallTabTextFocused: {},
  hallTabUnderline: {
    width: tvSize(24),
    height: tvSize(3),
    borderRadius: 999,
  },
  sourceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(6),
    paddingHorizontal: tvSize(4),
  },
  sourceTab: {
    height: tvSize(36),
    borderRadius: 999,
    paddingHorizontal: tvSize(13),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  sourceTabText: { fontWeight: '700' },
  sourceTabTextActive: { fontWeight: '800' },
  pillFocused: {
    transform: [{ scale: 1.04 }],
  },
  pillTextFocused: {},
  scroll: { flex: 1 },
  virtualBody: { flex: 1, minHeight: 0 },
  virtualListWrap: { flex: 1, minHeight: 0 },
  scrollContent: { paddingBottom: tvSize(44) },
  singerListContent: { paddingTop: tvSize(4), paddingBottom: tvSize(44) },
  singerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: HISTORY_GRID_GAP, paddingHorizontal: tvSize(6) },
  songlistRow: { flexDirection: 'row', alignItems: 'flex-start', gap: HISTORY_GRID_GAP },
  emptyHint: { marginTop: tvSize(24) },
  sectionHeading: {
    fontSize: tvFont(24),
    marginBottom: tvSize(14),
  },
  featuredSection: {
    marginTop: tvSize(26),
  },
  boardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: tvSize(16),
  },
  boardCardSlot: {
    width: '48.8%',
  },
  boardCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: tvSize(142),
    borderRadius: tvSize(20),
    overflow: 'hidden',
    borderWidth: 2,
  },
  boardCoverBox: {
    width: tvSize(138),
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tvSize(10),
    overflow: 'hidden',
    position: 'relative',
  },
  boardCoverImg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  boardCoverScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(6,8,16,0.22)',
  },
  boardCoverTitle: {
    color: '#FFFFFF',
    fontSize: tvFont(24),
    fontWeight: '900',
    textAlign: 'center',
  },
  playCountPill: {
    position: 'absolute',
    right: tvSize(8),
    bottom: tvSize(8),
    paddingHorizontal: tvSize(9),
    paddingVertical: tvSize(3),
    borderRadius: 999,
    backgroundColor: 'rgba(6,8,16,0.72)',
  },
  playCountText: {
    color: '#FFFFFF',
    fontSize: tvFont(12),
    fontWeight: '700',
  },
  boardInfo: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: tvSize(18),
    paddingVertical: tvSize(14),
    justifyContent: 'center',
  },
  boardTitle: {
    fontSize: tvFont(21),
    marginBottom: tvSize(8),
  },
  previewList: {
    gap: tvSize(5),
  },
  previewLine: {
    fontSize: tvFont(14),
    lineHeight: tvFont(19),
  },
  previewFallback: {
    lineHeight: tvFont(20),
  },
  filterWrap: {
    marginBottom: tvSize(16),
    flexGrow: 0,
  },
  filterContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(8),
    paddingVertical: tvSize(4),
    paddingHorizontal: tvSize(4),
  },
  filterPill: {
    height: tvSize(36),
    borderRadius: 999,
    paddingHorizontal: tvSize(15),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  filterText: { fontWeight: '700' },
  filterTextActive: { fontWeight: '800' },
  singerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tvSize(18),
    paddingHorizontal: tvSize(6),
    paddingVertical: tvSize(4),
  },
  singerCard: {
    paddingVertical: tvSize(14),
    paddingHorizontal: tvSize(10),
    borderRadius: tvSize(22),
    alignItems: 'center',
    borderWidth: 2,
    gap: tvSize(8),
  },
  singerCardFocused: {
    transform: [{ scale: 1.04 }],
  },
  singerAvatarWrap: {
    width: tvSize(116),
    height: tvSize(116),
    borderRadius: tvSize(58),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  singerAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: tvSize(56),
  },
  singerName: {
    fontSize: tvFont(18),
    textAlign: 'center',
  },
  songlistGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tvSize(18),
  },
  loadMoreWrap: {
    alignItems: 'center',
    marginTop: tvSize(20),
  },
}

export default memo(TVHistory)
