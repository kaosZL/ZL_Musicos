import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { FlatList, View, findNodeHandle, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVSubPageHeader from '@/components/TV/TVSubPageHeader'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import TVDialog, { resolveDismissedDialogRequest, type TVDialogButtonConfig, type TVDialogRequest } from '@/components/TV/TVDialog'
import { TVRowListSkeleton } from '@/components/TV/TVSkeleton'
import { showTVToast } from '@/components/TV/TVToast'
import Focusable from '@/components/TV/Focusable'
import { focusTVTargetByRef } from '@/components/TV/tvFocusManager'
import Image from '@/components/common/Image'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVTheme, type TVPalette } from '@/theme/tvTheme'
import { computeTVListRevealOffset } from './tvListScrollLogic'
import { pushTVPlayerScreen, pushTVRenameScreen, pushTVSingerScreen } from '@/navigation/navigation'
import { useNavigationScreenVisible } from '@/navigation/hooks'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { getListDetail as getBoardListDetail, getListDetailAll as getBoardListDetailAll } from '@/core/leaderboard'
import { getBoardCovers, getCachedBoardCover } from '@/core/boardCovers'
import { getListDetail as getSonglistDetail, getListDetailAll as getSonglistDetailAll } from '@/core/songlist'
import { extractPrimarySingerName, getTVAlbumDetail } from '@/core/tvSinger'
import { getTVUserListCovers, saveTVUserListCover } from '@/core/tvListCovers'
import { clearTVRecentPlays, loadTVRecentPlays, removeTVRecentPlayItem, subscribeTVRecentPlays } from '@/core/tvPlaybackMeta'
import { addListMusics, createUserList, getListMusics, removeListMusics, setTempList } from '@/core/list'
import { getUserLists } from '@/utils/listManage'
import { useMyList } from '@/store/list/hook'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useSettingValue } from '@/store/setting/hook'
import listState from '@/store/list/state'
import { playList } from '@/core/player/player'
import { LIST_IDS } from '@/config/constant'
import type { TVDetailPayload } from './types'
import { dot, tvText } from './labels'
import { getSourceName } from './utils'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>

const ROW_HEIGHT = tvSize(62)
const ROW_GAP = tvSize(6)
const ITEM_STRIDE = ROW_HEIGHT + ROW_GAP
const DETAIL_LIST_HEADER_OFFSET = tvSize(6)
const getDetailItemLayout = (_: unknown, index: number) => ({
  length: ITEM_STRIDE,
  offset: DETAIL_LIST_HEADER_OFFSET + ITEM_STRIDE * index,
  index,
})

interface DetailSongRowActions {
  onFocusIndex: (index: number) => void
  onPressItem: (item: LX.Music.MusicInfoOnline) => void
  onLongPressItem: (item: LX.Music.MusicInfoOnline, index: number) => void
}

/** 独立 memo 歌曲行：queueFocusRefresh 刷新相邻行句柄时，未变动的 20+ 行直接 O(1) 跳过重渲染 */
const DetailSongRow = memo(({
  item,
  index,
  isPlayingRow,
  isLoved,
  palette,
  bindRef,
  actionsRef,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  nextFocusRight,
}: {
  item: LX.Music.MusicInfoOnline
  index: number
  isPlayingRow: boolean
  isLoved: boolean
  palette: TVPalette
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<DetailSongRowActions>
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
}) => {
  const handleTVFocusChange = useCallback((focused: boolean) => {
    if (focused) actionsRef.current.onFocusIndex(index)
  }, [actionsRef, index])
  const handlePress = useCallback(() => {
    actionsRef.current.onPressItem(item)
  }, [actionsRef, item])
  const handleLongPress = useCallback(() => {
    actionsRef.current.onLongPressItem(item, index)
  }, [actionsRef, index, item])

  return (
    <Focusable
      ref={bindRef as any}
      skipNativeFocus
      style={[
        styles.songRow,
        {
          backgroundColor: isPlayingRow ? palette.accentBg : palette.subtleBg,
          borderColor: isPlayingRow ? palette.accentBorder : (palette.isLight ? palette.line : 'transparent'),
        },
      ]}
      focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
      onTVFocusChange={handleTVFocusChange}
      onPress={handlePress}
      onLongPress={handleLongPress}
      nextFocusUp={nextFocusUp}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      nextFocusDown={nextFocusDown}
    >
      {focused => (
        <>
          <View style={styles.colIndexWrap}>
            <TVText
              variant="caption"
              color={isPlayingRow
                ? (focused ? palette.focusSurfaceAccent : palette.accentText)
                : isLoved
                  ? (focused ? '#EF4444' : '#FF5B5B')
                  : (focused ? palette.focusSurfaceAccent : palette.dimText)}
              style={styles.indexText}
              numberOfLines={1}
            >
              {isPlayingRow ? '▶' : (isLoved ? '♥' : String(index + 1).padStart(2, '0'))}
            </TVText>
          </View>
          <TVText
            variant="body"
            color={focused ? palette.focusSurfaceText : (isPlayingRow ? palette.accentText : palette.text)}
            style={[styles.colSong, styles.songName, focused || isPlayingRow ? styles.songNameFocused : null]}
            numberOfLines={1}
          >
            {item.name}
          </TVText>
          <TVText
            variant="caption"
            color={focused ? palette.focusSurfaceSubtext : palette.subtext}
            style={styles.colSinger}
            numberOfLines={1}
          >
            {item.singer || tvText.unknownSinger}
          </TVText>
          <TVText
            variant="caption"
            color={focused ? palette.focusSurfaceSubtext : palette.dimText}
            style={styles.colAlbum}
            numberOfLines={1}
          >
            {item.meta?.albumName || tvText.unknownAlbum}
          </TVText>
          <TVText
            variant="caption"
            color={focused ? palette.focusSurfaceSubtext : palette.dimText}
            style={styles.colTime}
            numberOfLines={1}
          >
            {item.interval ? item.interval : '--:--'}
          </TVText>
        </>
      )}
    </Focusable>
  )
})

interface Props {
  componentId: string
  payload: TVDetailPayload
}

interface DetailMetaState {
  author: string
  desc: string
  cover: string | null
  playCount: string
  tags: string[]
}

function TVDetail({ componentId, payload }: Props) {
  const palette = useTVTheme()
  const showTouchBack = !!useSettingValue('tv.showTouchBackButton')
  const screenVisible = useNavigationScreenVisible(componentId)
  const currentMusicInfo = usePlayerMusicInfo(screenVisible)
  const userLists = useMyList()
  const [list, setList] = useState<LX.Music.MusicInfoOnline[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [total, setTotal] = useState(0)
  const [retryToken, setRetryToken] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [listLimit, setListLimit] = useState(30)
  const [loadedPage, setLoadedPage] = useState(1)
  const [savingList, setSavingList] = useState(false)
  const [lovedIds, setLovedIds] = useState<Set<string>>(() => new Set())
  const [detailMeta, setDetailMeta] = useState<DetailMetaState>(() => ({
    author: payload.type === 'songlist'
      ? (payload.songlist.author ?? '')
      : payload.type === 'album'
        ? payload.album.singer
        : '',
    desc: payload.type === 'songlist'
      ? (payload.songlist.desc ?? '')
      : payload.type === 'album'
        ? (payload.album.desc ?? '')
        : (payload.subtitle ?? ''),
    cover: payload.type === 'songlist'
      ? (payload.songlist.img ? payload.songlist.img : null)
      : payload.type === 'album'
        ? (payload.cover ?? (payload.album.cover ? payload.album.cover : null))
        : payload.type === 'board'
          ? (payload.cover ?? getCachedBoardCover(payload.source, payload.board.bangid))
          : null,
    playCount: payload.type === 'songlist'
      ? (payload.songlist.play_count ?? '')
      : payload.type === 'board'
        ? (payload.playCount ?? '')
        : '',
    tags: [],
  }))

  const listRef = useRef<FlatList<LX.Music.MusicInfoOnline>>(null)
  const listScrollYRef = useRef(0)
  const listViewportHRef = useRef(0)
  const rowRefs = useRef<FocusRefMap>({})
  const headerBackRef = useRef<FocusNode>(null)
  const playAllFocus = useTVFocusRef()
  const collectFocus = useTVFocusRef()
  const appendAllFocus = useTVFocusRef()
  const firstRowFocus = useTVFocusRef()
  const retryFocus = useTVFocusRef()
  const loadMoreFocus = useTVFocusRef()
  const queueFocusRefresh = useTVFocusRefresh()
  const mountedRef = useRef(true)
  const playingGuardRef = useRef(false)
  const notifiedRowNodes = useRef<FocusRefMap>({})
  const notifiedRetryNodeRef = useRef<FocusNode>(null)
  const notifiedLoadMoreNodeRef = useRef<FocusNode>(null)
  const pendingLoadMoreTargetRef = useRef<{ index: number, key: string, until: number } | null>(null)
  const loadMoreFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [localDialog, setLocalDialog] = useState<TVDialogRequest | null>(null)
  const [addPosition, setAddPosition] = useState<'top' | 'bottom'>('top')

  const bindRetryRef = useCallback((node: FocusNode) => {
    retryFocus.ref.current = node as any
    if (node && notifiedRetryNodeRef.current !== node) {
      notifiedRetryNodeRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, retryFocus.ref])

  const bindLoadMoreRef = useCallback((node: FocusNode) => {
    loadMoreFocus.ref.current = node as any
    if (node && notifiedLoadMoreNodeRef.current !== node) {
      notifiedLoadMoreNodeRef.current = node
      queueFocusRefresh()
    }
  }, [loadMoreFocus.ref, queueFocusRefresh])

  useEffect(() => {
    mountedRef.current = true
    const refreshTimer = setTimeout(() => { queueFocusRefresh() }, 200)
    return () => {
      mountedRef.current = false
      clearTimeout(refreshTimer)
      if (loadMoreFocusTimerRef.current) clearTimeout(loadMoreFocusTimerRef.current)
    }
  }, [queueFocusRefresh])

  // 同步「我的收藏」歌曲 ID 集合，用于每行心形图标与长按收藏/取消收藏
  useEffect(() => {
    let alive = true
    const syncLove = async() => {
      try {
        const musics = await getListMusics(LIST_IDS.LOVE)
        if (alive) setLovedIds(new Set(musics.map(m => m.id)))
      } catch { /* ignore */ }
    }
    void syncLove()
    const onUpdate = (ids: string[]) => {
      if (Array.isArray(ids) && ids.includes(LIST_IDS.LOVE)) void syncLove()
    }
    global.app_event.on('myListMusicUpdate', onUpdate)
    return () => {
      alive = false
      global.app_event.off('myListMusicUpdate', onUpdate)
    }
  }, [])

  // 排行榜封面异步兜底 / 本地收藏歌单封面回读
  useEffect(() => {
    if (payload.type === 'userlist') {
      let alive = true
      void getTVUserListCovers().then(covers => {
        if (!alive) return
        const hit = covers[payload.id]
        if (hit) setDetailMeta(prev => (prev.cover ? prev : { ...prev, cover: hit }))
      })
      return () => { alive = false }
    }
    if (payload.type !== 'board') return
    const initial = payload.cover ?? getCachedBoardCover(payload.source, payload.board.bangid)
    if (initial) {
      setDetailMeta(prev => (prev.cover ? prev : { ...prev, cover: initial }))
      return
    }
    let mounted = true
    void getBoardCovers(payload.source).then(covers => {
      if (!mounted) return
      const hit = covers[String(payload.board.bangid)] ?? null
      if (hit) setDetailMeta(prev => ({ ...prev, cover: hit }))
    })
    return () => { mounted = false }
  }, [payload])

  useTVNavigationBack(componentId)
  useTVRemoteActions({
    playPause: () => { if (list.length) void handlePlayAll(0) },
  }, componentId)

  // 加载歌曲详情
  useEffect(() => {
    let mounted = true
    setLoading(true)
    setError('')
    const load = async(): Promise<{
      list: LX.Music.MusicInfoOnline[]
      total: number
      limit: number
      meta?: Partial<DetailMetaState>
    }> => {
      if (payload.type === 'board') {
        const result = await getBoardListDetail(payload.id, 1)
        return { list: result.list, total: result.total, limit: result.limit || 30 }
      }
      if (payload.type === 'userlist') {
        const localList = await getListMusics(payload.id)
        return { list: [...localList] as unknown as LX.Music.MusicInfoOnline[], total: localList.length, limit: 0 }
      }
      if (payload.type === 'recent') {
        const recent = await loadTVRecentPlays()
        return { list: [...recent], total: recent.length, limit: 0 }
      }
      if (payload.type === 'album') {
        const result = await getTVAlbumDetail(payload.source, payload.id, payload.album)
        return {
          list: result.list,
          total: result.total,
          limit: 0,
          meta: {
            author: result.info.singer,
            desc: result.info.desc ? result.info.desc : (result.info.publishTime ? `发行时间：${result.info.publishTime}` : ''),
            cover: result.info.cover ? result.info.cover : null,
          },
        }
      }
      const result = await getSonglistDetail(payload.id, payload.source, 1)
      return {
        list: result.list,
        total: result.total,
        limit: result.limit || 30,
        meta: {
          author: result.info?.author ? result.info.author : (payload.songlist.author ?? ''),
          desc: result.info?.desc ? result.info.desc : (payload.songlist.desc ?? ''),
          cover: result.info?.img ? result.info.img : (payload.songlist.img ? payload.songlist.img : null),
          playCount: result.info?.play_count ? result.info.play_count : (payload.songlist.play_count ?? ''),
        },
      }
    }

    load().then(result => {
      if (!mounted) return
      setList(result.list)
      setTotal(result.total)
      if (result.limit) setListLimit(result.limit)
      setLoadedPage(1)
      if (result.meta) {
        setDetailMeta(prev => ({
          author: result.meta?.author ? result.meta.author : prev.author,
          desc: result.meta?.desc ? result.meta.desc : prev.desc,
          cover: result.meta?.cover ? result.meta.cover : prev.cover,
          playCount: result.meta?.playCount ? result.meta.playCount : prev.playCount,
          tags: result.meta?.tags?.length ? result.meta.tags : prev.tags,
        }))
      }
    }).catch((err: unknown) => {
      if (!mounted) return
      setList([])
      setLoadedPage(1)
      setError(err instanceof Error ? err.message : tvText.loadFailed)
      requestAnimationFrame(() => { void focusTVTargetByRef(retryFocus.ref.current) })
    }).finally(() => {
      if (!mounted) return
      setLoading(false)
    })

    return () => { mounted = false }
  }, [payload, retryFocus.ref, retryToken])

  // 本地歌单内容变化实时刷新
  useEffect(() => {
    if (payload.type !== 'userlist') return
    const handleMusicUpdate = async(ids: string[]) => {
      if (!Array.isArray(ids) || !ids.includes(payload.id)) return
      try {
        const fresh = await getListMusics(payload.id)
        if (!mountedRef.current) return
        setList([...fresh] as unknown as LX.Music.MusicInfoOnline[])
        setTotal(fresh.length)
      } catch { /* ignore */ }
    }
    global.app_event.on('myListMusicUpdate', handleMusicUpdate)
    return () => { global.app_event.off('myListMusicUpdate', handleMusicUpdate) }
  }, [payload])

  // 最近播放实时刷新
  useEffect(() => {
    if (payload.type !== 'recent') return
    return subscribeTVRecentPlays(next => {
      if (!mountedRef.current) return
      setList([...next])
      setTotal(next.length)
    })
  }, [payload])

  const getRowKey = useCallback((item: LX.Music.MusicInfoOnline, index: number) => `${item.source}_${item.id}_${index}`, [])
  const rowRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const getRowHandle = (key?: string | null) => (key && rowRefs.current[key] ? findNodeHandle(rowRefs.current[key]) : null)
  const bindRowRef = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let cb = rowRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        rowRefs.current[key] = node
        if (!node) return
        const needSyncFirst = syncFirst && firstRowFocus.ref.current !== node
        if (needSyncFirst) firstRowFocus.ref.current = node as any
        const freshNode = notifiedRowNodes.current[key] !== node
        if (freshNode) notifiedRowNodes.current[key] = node
        if (freshNode || needSyncFirst) queueFocusRefresh()
      }
      rowRefCbs.current[cacheKey] = cb
    }
    return cb
  }

  const isPagedOnline = payload.type === 'board' || payload.type === 'songlist'
  const hasMore = isPagedOnline && !loading && !error && total > list.length && listLimit > 0

  const handleLoadMore = async() => {
    if (!hasMore || loadingMore) return
    setLoadingMore(true)
    try {
      const nextPage = loadedPage + 1
      const result = payload.type === 'board'
        ? await getBoardListDetail(payload.id, nextPage)
        : await getSonglistDetail(payload.id, payload.source, nextPage)
      if (!mountedRef.current) return
      const seen = new Set(list.map(m => `${m.source}_${m.id}`))
      const fresh = result.list.filter(m => !seen.has(`${m.source}_${m.id}`))
      const firstNewIndex = list.length
      const firstNewKey = fresh.length ? getRowKey(fresh[0], firstNewIndex) : null
      if (firstNewKey) {
        pendingLoadMoreTargetRef.current = { index: firstNewIndex, key: firstNewKey, until: Date.now() + 2500 }
      }
      setList(prev => [...prev, ...fresh])
      setLoadedPage(nextPage)
      if (!fresh.length) setTotal(list.length)
      else if (result.total) setTotal(result.total)
      if (firstNewKey) {
        const targetOffset = Math.max(0, firstNewIndex * ITEM_STRIDE - ITEM_STRIDE)
        if (loadMoreFocusTimerRef.current) clearTimeout(loadMoreFocusTimerRef.current)
        requestAnimationFrame(() => {
          if (!mountedRef.current || pendingLoadMoreTargetRef.current?.key !== firstNewKey) return
          listScrollYRef.current = targetOffset
          listRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
          let tries = 0
          const tryFocusNewRow = async() => {
            if (!mountedRef.current || pendingLoadMoreTargetRef.current?.key !== firstNewKey) return
            const node = rowRefs.current[firstNewKey]
            if (node) {
              listScrollYRef.current = targetOffset
              listRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
              const focused = await focusTVTargetByRef(node)
              if (!mountedRef.current || pendingLoadMoreTargetRef.current?.key !== firstNewKey) return
              if (focused) {
                pendingLoadMoreTargetRef.current = null
                queueFocusRefresh()
                return
              }
            } else if (tries === 2 || tries === 6) {
              listScrollYRef.current = targetOffset
              listRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
            }
            if (++tries > 25) {
              if (pendingLoadMoreTargetRef.current?.key === firstNewKey) pendingLoadMoreTargetRef.current = null
              return
            }
            loadMoreFocusTimerRef.current = setTimeout(() => { void tryFocusNewRow() }, 60)
          }
          void tryFocusNewRow()
        })
      }
    } catch {
      if (mountedRef.current) showTVToast('加载更多歌曲失败，请重试', { tone: 'warn' })
    } finally {
      if (mountedRef.current) setLoadingMore(false)
    }
  }

  const handleFocus = useCallback((index: number) => {
    const pending = pendingLoadMoreTargetRef.current
    if (pending && Date.now() < pending.until && index !== pending.index) return
    const nextOffset = computeTVListRevealOffset({
      index,
      itemSize: ITEM_STRIDE,
      headerOffset: DETAIL_LIST_HEADER_OFFSET,
      scrollY: listScrollYRef.current,
      viewportHeight: listViewportHRef.current,
    })
    if (nextOffset !== null) {
      listScrollYRef.current = nextOffset
      listRef.current?.scrollToOffset({ offset: nextOffset, animated: true })
    }
  }, [])

  // 「播放全部」或长按「从此首起播全部」：将整张歌单/榜单装入播放列表并开始播放
  const handlePlayAll = async(index = 0) => {
    if (!list.length || playingGuardRef.current) return
    playingGuardRef.current = true
    try {
      const listId = payload.type === 'board'
        ? `board__${payload.id}`
        : payload.type === 'songlist'
          ? `${payload.source}__${payload.id}`
          : payload.id
      const snapshot = [...list]
      await setTempList(listId, snapshot)
      await playList(LIST_IDS.TEMP, index)
      pushTVPlayerScreen(componentId)
      // 在线榜单 / 歌单后台静默补齐剩余分页到播放队列，不阻塞播放器进入
      if (payload.type === 'board' || payload.type === 'songlist') {
        const fetchAll = payload.type === 'board'
          ? getBoardListDetailAll(payload.id)
          : getSonglistDetailAll(payload.source, payload.id)
        void fetchAll.then(async(fullList) => {
          if (fullList.length > snapshot.length && listState.tempListMeta.id === listId) {
            await setTempList(listId, [...fullList])
          }
        }).catch(() => { })
      }
    } finally {
      playingGuardRef.current = false
    }
  }

  // 单击单曲：仅将该首歌曲追加到播放列表（已在列表中则直接跳播该首），绝不把整张推荐歌单倒进播放列表
  const handleSingleAppend = async(item: LX.Music.MusicInfoOnline) => {
    if (playingGuardRef.current) return
    playingGuardRef.current = true
    try {
      const currentList = await getListMusics(LIST_IDS.TEMP)
      let playIndex = currentList.findIndex(m => m.id === item.id)
      if (playIndex < 0) {
        await setTempList(`append_single__${item.id}`, [...currentList, item] as LX.Music.MusicInfoOnline[])
        playIndex = currentList.length
      }
      await playList(LIST_IDS.TEMP, playIndex)
      if (!mountedRef.current) return
      pushTVPlayerScreen(componentId)
    } finally {
      playingGuardRef.current = false
    }
  }

  const handleAppendAllToQueue = async() => {
    if (!list.length) return
    try {
      const current = await getListMusics(LIST_IDS.TEMP)
      const existing = new Set(current.map(m => m.id))
      const fresh = list.filter(m => !existing.has(m.id))
      if (!fresh.length) {
        setLocalDialog({
          title: '已在播放列表中',
          message: `当前加载的 ${list.length} 首歌都已在播放列表里。`,
          buttons: [{ label: '确定', tone: 'primary' }],
        })
        return
      }
      await setTempList(`append_detail__${Date.now()}`, [...current, ...fresh] as LX.Music.MusicInfoOnline[])
      showTVToast(`已追加 ${fresh.length} 首到播放列表`, { tone: 'success' })
    } catch (err: unknown) {
      setLocalDialog({
        title: '加入失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }

  const liveTitle = useMemo(() => (
    payload.type === 'userlist'
      ? (userLists.find(item => item.id === payload.id)?.name ?? payload.title)
      : payload.title
  ), [payload, userLists])

  // 在线榜单/歌单/专辑：收藏为本地「我的歌单」（遵循 LX Music 规范 sourceListId，避免跨平台碰撞）
  const alreadySavedList = useMemo(() => {
    if (payload.type === 'userlist' || payload.type === 'recent') return null
    const expectedSourceListId = payload.type === 'board'
      ? `board__${payload.id}`
      : payload.type === 'album'
        ? `album__${payload.source}__${payload.id}`
        : payload.id
    return userLists.find(item => {
      if (item.id === LIST_IDS.DEFAULT || item.id === LIST_IDS.LOVE) return false
      if (!('sourceListId' in item) || item.sourceListId !== expectedSourceListId) return false
      if (payload.type === 'songlist') return item.source === payload.source
      if (payload.type === 'board') return !item.source || item.source === payload.source
      return true
    }) ?? null
  }, [payload, userLists])

  const handleCollectAsUserList = async() => {
    if (payload.type === 'userlist' || payload.type === 'recent' || !list.length || savingList) return
    if (alreadySavedList) {
      setLocalDialog({
        title: '已收藏到「我的歌单」',
        message: `「${alreadySavedList.name}」已在你的歌单列表中。`,
        buttons: [{ label: '确定', tone: 'primary' }],
      })
      return
    }
    setSavingList(true)
    try {
      const listId = `userlist_${Date.now()}`
      const sourceListId = payload.type === 'board'
        ? `board__${payload.id}`
        : payload.type === 'album'
          ? `album__${payload.source}__${payload.id}`
          : payload.id
      await createUserList(0, [{
        id: listId,
        name: payload.title,
        // 专辑不挂接上游 songlist 同步源，避免上游 syncSourceList 误将 albumId 当歌单拉取
        source: payload.type === 'album' ? undefined : payload.source,
        sourceListId,
        locationUpdateTime: null,
      }])
      await addListMusics(listId, list, 'bottom')
      // 同步持久化推荐歌单/榜单/专辑的专属封面图，确保「我的歌单」直接显示真实封面而非默认音符图标
      const coverToSave = detailMeta.cover ?? list.find(m => m.meta?.picUrl)?.meta?.picUrl ?? null
      if (coverToSave) await saveTVUserListCover(listId, coverToSave)
      if (!mountedRef.current) return
      showTVToast(`已收藏「${payload.title}」（${list.length} 首）到我的歌单`, { tone: 'success', durationMs: 2400 })
    } catch (err: unknown) {
      if (!mountedRef.current) return
      setLocalDialog({
        title: '收藏失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    } finally {
      if (mountedRef.current) setSavingList(false)
    }
  }

  const handleToggleSongLove = async(item: LX.Music.MusicInfoOnline) => {
    const isLoved = lovedIds.has(item.id)
    try {
      if (isLoved) {
        await removeListMusics(LIST_IDS.LOVE, [item.id])
        showTVToast('已取消收藏')
      } else {
        await addListMusics(LIST_IDS.LOVE, [item], 'top')
        showTVToast('已收藏到「我的收藏」', { tone: 'love' })
      }
    } catch (err: unknown) {
      setLocalDialog({
        title: isLoved ? '取消收藏失败' : '收藏失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }

  const doRemoveSong = async(item: LX.Music.MusicInfoOnline) => {
    try {
      await removeListMusics(payload.id, [item.id])
      showTVToast('已从歌单移除')
    } catch (err: unknown) {
      setLocalDialog({
        title: '删除失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }

  const handleAddSongToList = async(
    listId: string,
    targetName: string,
    item: LX.Music.MusicInfoOnline,
    position: 'top' | 'bottom',
  ) => {
    try {
      const before = await getListMusics(listId)
      if (before.some(m => m.id === item.id)) {
        showTVToast(`已在「${targetName}」中`)
        return
      }
      await addListMusics(listId, [item], position)
      showTVToast(`已加入「${targetName}」`, { tone: listId === LIST_IDS.LOVE ? 'love' : 'success' })
    } catch (err: unknown) {
      setLocalDialog({
        title: '添加失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }

  const openSonglistPicker = async(
    item: LX.Music.MusicInfoOnline,
    nextPosition?: 'top' | 'bottom',
  ) => {
    try {
      const lists = (await getUserLists()).filter(l => !(payload.type === 'userlist' && l.id === payload.id))
      const loveCount = (await getListMusics(LIST_IDS.LOVE)).length
      const counted = await Promise.all(lists.map(async(ul) => ({
        id: ul.id,
        name: ul.name,
        count: (await getListMusics(ul.id)).length,
      })))
      if (!mountedRef.current) return
      const position = nextPosition ?? addPosition
      const positionLabel = position === 'top' ? '最前（新歌置顶）' : '末尾'
      const buttons: TVDialogButtonConfig[] = []
      if (!(payload.type === 'userlist' && payload.id === LIST_IDS.LOVE)) {
        buttons.push({
          label: `♥ 我的收藏（${loveCount} 首）`,
          tone: 'primary',
          onPress: () => { void handleAddSongToList(LIST_IDS.LOVE, '我的收藏', item, position) },
        })
      }
      for (const target of counted) {
        buttons.push({
          label: `${target.name}（${target.count} 首）`,
          tone: 'primary',
          onPress: () => { void handleAddSongToList(target.id, target.name, item, position) },
        })
      }
      buttons.push(
        {
          label: `位置：改为加到${position === 'top' ? '末尾' : '最前'}`,
          tone: 'dark',
          onPress: () => {
            const toggled = position === 'top' ? 'bottom' : 'top'
            setAddPosition(toggled)
            void openSonglistPicker(item, toggled)
          },
        },
        { label: '取消', tone: 'dark', fullWidth: true },
      )
      setLocalDialog({
        title: '选择要添加到的歌单',
        message: `将「${item.name ?? tvText.unknownSong}」添加到【${positionLabel}】`,
        buttons,
      })
    } catch {
      showTVToast('读取歌单列表失败', { tone: 'warn' })
    }
  }

  const openSongActionMenu = (item: LX.Music.MusicInfoOnline, index: number) => {
    const isLoved = lovedIds.has(item.id)
    const primarySinger = extractPrimarySingerName(item.singer)
    const buttons: TVDialogButtonConfig[] = [
      {
        label: '加入我的歌单',
        tone: 'primary',
        onPress: () => { void openSonglistPicker(item) },
      },
      {
        label: isLoved ? '取消收藏' : '♥ 收藏歌曲',
        tone: 'dark',
        onPress: () => { void handleToggleSongLove(item) },
      },
    ]
    if (primarySinger) {
      buttons.push({
        label: `查看歌手：${primarySinger}`,
        tone: 'dark',
        onPress: () => {
          pushTVSingerScreen(componentId, {
            name: primarySinger,
            source: item.source === 'wy' ? 'wy' : 'tx',
            from: liveTitle,
          })
        },
      })
    }
    buttons.push({
      label: '从此首起播全部',
      tone: 'dark',
      onPress: () => { void handlePlayAll(index) },
    })
    if (payload.type === 'userlist') {
      buttons.push({
        label: '从本歌单删除',
        tone: 'danger',
        onPress: () => {
          setLocalDialog({
            title: `删除：${item.name ?? '未知歌曲'}`,
            message: `确定从该歌单删除这首歌吗？${item.singer ? `（${item.singer}）` : ''}`,
            buttons: [
              { label: '取消', tone: 'dark' },
              { label: '删除', tone: 'danger', autoFocus: true, onPress: () => { void doRemoveSong(item) } },
            ],
          })
        },
      })
    } else if (payload.type === 'recent') {
      buttons.push({
        label: '从最近播放移除',
        tone: 'danger',
        onPress: () => {
          void removeTVRecentPlayItem(item.id, item.source).then(() => {
            showTVToast('已从最近播放移除')
          })
        },
      })
    }
    buttons.push({ label: '取消', tone: 'dark', fullWidth: true })
    setLocalDialog({
      title: item.name ?? tvText.unknownSong,
      message: `${item.singer ?? tvText.unknownSinger}${item.meta?.albumName ? `${dot}${item.meta.albumName}` : ''}`,
      buttons,
    })
  }

  const firstSongPic = list.find(item => item.meta?.picUrl)?.meta?.picUrl ?? null
  const image = detailMeta.cover ? detailMeta.cover : firstSongPic

  const breadcrumb = payload.type === 'board'
    ? `${tvText.musicHall}${dot}排行${dot}${getSourceName(payload.source)}`
    : payload.type === 'songlist'
      ? `${tvText.musicHall}${dot}分类歌单${dot}${getSourceName(payload.source)}`
      : payload.type === 'album'
        ? `${tvText.musicHall}${dot}专辑${dot}${getSourceName(payload.source)}`
        : payload.type === 'recent'
          ? `${tvText.recommend}${dot}最近播放`
          : `${tvText.mySonglists}${payload.source ? `${dot}${getSourceName(payload.source)}` : ''}`

  const metaChips = useMemo(() => {
    const chips: string[] = []
    if (detailMeta.author) chips.push(detailMeta.author)
    if (payload.type === 'board') chips.push(`${getSourceName(payload.source)} 官方榜`)
    else if (payload.type === 'songlist') chips.push(`${getSourceName(payload.source)} 歌单`)
    else if (payload.type === 'album') {
      chips.push(`${getSourceName(payload.source)} 专辑`)
      if (payload.album.publishTime) chips.push(payload.album.publishTime)
    } else if (payload.type === 'recent') {
      chips.push('本地历史 · 最多 60 首')
    } else {
      chips.push(payload.id === LIST_IDS.LOVE ? '本地收藏' : '我的歌单')
    }
    if (detailMeta.playCount) chips.push(`🎧 ${detailMeta.playCount}`)
    return chips
  }, [detailMeta.author, detailMeta.playCount, payload])

  const descText = detailMeta.desc || (
    payload.type === 'board'
      ? tvText.platformHot
      : payload.type === 'recent'
        ? '自动记录你最近听过的在线歌曲 · 按 OK 立即回听，长按 OK 可加入我的歌单、收藏或移除'
        : payload.type === 'userlist'
          ? '按 OK 播放单曲 · 长按 OK 可加入其他歌单、收藏、查看歌手或移除歌曲'
          : tvText.selectedListDesc
  )

  const statsText = loading
    ? tvText.loadingSongs
    : error
      ? `${tvText.loadFailed}${dot}${error}`
      : (total > list.length
          ? `已加载 ${list.length} / 共 ${total} 首 · OK 播放单曲 · 长按 OK 加入歌单或更多操作`
          : 'OK 播放单曲 · 长按 OK 加入歌单、收藏或查看歌手')

  const showRenameBtn = payload.type === 'userlist' && payload.id !== LIST_IDS.LOVE
  const showClearRecentBtn = payload.type === 'recent' && list.length > 0
  const showCollectBtn = payload.type !== 'userlist' && payload.type !== 'recent'
  const hasMiddleBtn = showCollectBtn || showRenameBtn || showClearRecentBtn

  const headerBackHandle = showTouchBack && headerBackRef.current ? (findNodeHandle(headerBackRef.current) ?? undefined) : undefined
  const playAllHandle = playAllFocus.getNodeHandle() ?? undefined
  const middleHandle = hasMiddleBtn ? (collectFocus.getNodeHandle() ?? undefined) : undefined
  const appendAllHandle = appendAllFocus.getNodeHandle() ?? undefined
  const hasListContent = list.length > 0
  const hasRetryAction = !loading && !!error
  const firstRowHandle = hasListContent ? (firstRowFocus.getNodeHandle() ?? undefined) : undefined
  const retryHandle = hasRetryAction ? (retryFocus.getNodeHandle() ?? undefined) : undefined
  const hasLowerTarget = hasListContent || hasRetryAction
  const lowerTargetHandle = firstRowHandle ?? retryHandle
  const loadMoreHandle = hasMore ? (loadMoreFocus.getNodeHandle() ?? undefined) : undefined
  const lastRowHandle = list.length ? (getRowHandle(getRowKey(list[list.length - 1], list.length - 1)) ?? undefined) : loadMoreHandle

  const rowActionsRef = useRef<DetailSongRowActions>({
    onFocusIndex: handleFocus,
    onPressItem: item => { void handleSingleAppend(item) },
    onLongPressItem: openSongActionMenu,
  })
  rowActionsRef.current.onFocusIndex = handleFocus
  rowActionsRef.current.onPressItem = item => { void handleSingleAppend(item) }
  rowActionsRef.current.onLongPressItem = openSongActionMenu
  const handleLoadMoreRef = useRef(handleLoadMore)
  handleLoadMoreRef.current = handleLoadMore

  const handleListScroll = useCallback((event: { nativeEvent: { contentOffset: { y: number } } }) => {
    listScrollYRef.current = event.nativeEvent.contentOffset.y
  }, [])
  const handleListLayout = useCallback((event: { nativeEvent: { layout: { height: number } } }) => {
    listViewportHRef.current = event.nativeEvent.layout.height
  }, [])
  const handleLoadMoreFocus = useCallback((focused: boolean) => {
    if (focused && !pendingLoadMoreTargetRef.current) listRef.current?.scrollToEnd({ animated: true })
  }, [])
  const handleLoadMorePress = useCallback(() => {
    void handleLoadMoreRef.current()
  }, [])

  const listFooter = useMemo(() => (hasMore ? (
    <TVButton
      ref={bindLoadMoreRef as any}
      label={loadingMore ? tvText.loading : tvText.loadMore}
      tone="dark"
      style={styles.loadMore}
      onTVFocusChange={handleLoadMoreFocus}
      onPress={handleLoadMorePress}
      nextFocusUp={lastRowHandle}
      nextFocusLeft={loadMoreHandle}
      nextFocusRight={loadMoreHandle}
      nextFocusDown={loadMoreHandle}
    />
  ) : null), [bindLoadMoreRef, handleLoadMoreFocus, handleLoadMorePress, hasMore, lastRowHandle, loadMoreHandle, loadingMore])

  return (
    <TVAppleScaffold image={image} immersive contentStyle={styles.scaffoldContent}>
      <TVSubPageHeader
        componentId={componentId}
        breadcrumb={breadcrumb}
        backButtonRef={headerBackRef}
        onReady={queueFocusRefresh}
        nextFocusDown={playAllHandle}
      />

      <View style={styles.heroCard}>
        <View style={[styles.coverFrame, { backgroundColor: palette.coverSurface, borderColor: palette.border }]}>
          {image
            ? <Image url={image} style={styles.coverImage as ImageStyle} resizeMode="cover" />
            : <TVText variant="pageTitle" color={palette.accentText} style={styles.coverPlaceholder}>♪</TVText>}
        </View>

        <View style={styles.heroInfo}>
          <TVText variant="pageTitle" style={styles.title} numberOfLines={1}>{liveTitle}</TVText>
          <View style={styles.metaRow}>
            {metaChips.map(chip => (
              <View key={chip} style={[styles.metaChip, { backgroundColor: palette.accentBg, borderColor: palette.accentBorder }]}>
                <TVText variant="caption" color={palette.accentText} numberOfLines={1} style={styles.metaChipText}>
                  {chip}
                </TVText>
              </View>
            ))}
          </View>
          <TVText variant="caption" color={palette.subtext} style={styles.desc} numberOfLines={2}>{descText}</TVText>

          <View style={styles.actions}>
            <TVButton
              ref={playAllFocus.ref as any}
              label={loading ? tvText.loading : `▶ ${tvText.playAll}`}
              tone="primary"
              style={styles.actionBtn}
              onPress={() => { void handlePlayAll(0) }}
              hasTVPreferredFocus
              nextFocusUp={headerBackHandle ?? playAllHandle}
              nextFocusLeft={playAllHandle}
              nextFocusRight={middleHandle ?? appendAllHandle ?? playAllHandle}
              nextFocusDown={hasLowerTarget ? lowerTargetHandle : playAllHandle}
            />
            {showCollectBtn ? (
              <TVButton
                ref={collectFocus.ref as any}
                label={savingList ? '收藏中…' : (alreadySavedList ? '✓ 已收藏' : '♡ 收藏歌单')}
                tone={alreadySavedList ? 'ghost' : 'dark'}
                style={styles.actionBtn}
                onPress={() => { void handleCollectAsUserList() }}
                nextFocusUp={headerBackHandle ?? middleHandle}
                nextFocusLeft={playAllHandle ?? middleHandle}
                nextFocusRight={appendAllHandle ?? middleHandle}
                nextFocusDown={hasLowerTarget ? lowerTargetHandle : middleHandle}
              />
            ) : showRenameBtn ? (
              <TVButton
                ref={collectFocus.ref as any}
                label="重命名歌单"
                tone="dark"
                style={styles.actionBtn}
                onPress={() => { pushTVRenameScreen(componentId, { id: payload.id, name: liveTitle }) }}
                nextFocusUp={headerBackHandle ?? middleHandle}
                nextFocusLeft={playAllHandle ?? middleHandle}
                nextFocusRight={appendAllHandle ?? middleHandle}
                nextFocusDown={hasLowerTarget ? lowerTargetHandle : middleHandle}
              />
            ) : showClearRecentBtn ? (
              <TVButton
                ref={collectFocus.ref as any}
                label="清空记录"
                tone="dark"
                style={styles.actionBtn}
                onPress={() => {
                  setLocalDialog({
                    title: '清空最近播放',
                    message: '确定清空全部最近播放记录吗？（不影响已收藏歌曲和歌单）',
                    buttons: [
                      { label: '取消', tone: 'dark' },
                      {
                        label: '清空',
                        tone: 'danger',
                        autoFocus: true,
                        onPress: () => {
                          void clearTVRecentPlays().then(() => { showTVToast('已清空最近播放记录') })
                        },
                      },
                    ],
                  })
                }}
                nextFocusUp={headerBackHandle ?? middleHandle}
                nextFocusLeft={playAllHandle ?? middleHandle}
                nextFocusRight={appendAllHandle ?? middleHandle}
                nextFocusDown={hasLowerTarget ? lowerTargetHandle : middleHandle}
              />
            ) : null}
            <TVButton
              ref={appendAllFocus.ref as any}
              label="+ 加入播放列表"
              tone="ghost"
              style={styles.actionBtn}
              onPress={() => { void handleAppendAllToQueue() }}
              nextFocusUp={headerBackHandle ?? appendAllHandle}
              nextFocusLeft={middleHandle ?? playAllHandle ?? appendAllHandle}
              nextFocusRight={appendAllHandle}
              nextFocusDown={hasLowerTarget ? lowerTargetHandle : appendAllHandle}
            />
          </View>
        </View>
      </View>

      <TVGlassPanel style={[styles.tablePanel, { backgroundColor: palette.panelBg, borderColor: palette.border }]}>
        <View style={styles.tableTopBar}>
          <View style={styles.tabIndicatorWrap}>
            <TVText variant="cardTitle" color={palette.accentText} style={styles.tabActiveTitle}>
              {`歌曲 ${total || list.length}`}
            </TVText>
            <View style={[styles.tabUnderline, { backgroundColor: palette.accent }]} />
          </View>
          <TVText variant="caption" color={palette.dimText} numberOfLines={1} style={styles.statsHint}>
            {statsText}
          </TVText>
        </View>

        <View style={[styles.tableHeader, { borderBottomColor: palette.line }]}>
          <TVText variant="caption" color={palette.dimText} style={styles.colIndex}>#</TVText>
          <TVText variant="caption" color={palette.dimText} style={styles.colSong}>歌曲</TVText>
          <TVText variant="caption" color={palette.dimText} style={styles.colSinger}>歌手</TVText>
          <TVText variant="caption" color={palette.dimText} style={styles.colAlbum}>专辑</TVText>
          <TVText variant="caption" color={palette.dimText} style={styles.colTime}>时长</TVText>
        </View>

        <FlatList
          ref={listRef}
          data={list}
          keyExtractor={getRowKey}
          getItemLayout={getDetailItemLayout}
          style={styles.list}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={false}
          initialNumToRender={10}
          maxToRenderPerBatch={6}
          windowSize={5}
          updateCellsBatchingPeriod={50}
          scrollEventThrottle={80}
          onScroll={handleListScroll}
          onLayout={handleListLayout}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={loading ? (
            <TVRowListSkeleton count={6} rowHeight={tvSize(58)} showAvatar={false} />
          ) : (
            <View style={styles.emptyBox}>
              {error ? (
                <>
                  <TVText variant="meta" style={styles.empty}>{`${tvText.loadFailed}${dot}${error}`}</TVText>
                  <TVButton
                    ref={bindRetryRef as any}
                    label="重试"
                    tone="primary"
                    hasTVPreferredFocus
                    onPress={() => { setRetryToken(t => t + 1) }}
                    nextFocusUp={playAllHandle ?? headerBackHandle ?? retryHandle}
                    nextFocusLeft={retryHandle}
                    nextFocusRight={retryHandle}
                    nextFocusDown={retryHandle}
                  />
                </>
              ) : (
                <TVText variant="meta" style={styles.empty}>
                  {payload.type === 'recent' ? '还没有最近播放记录，去首页听几首吧' : tvText.emptySonglistHint}
                </TVText>
              )}
            </View>
          )}
          ListFooterComponent={listFooter}
          renderItem={({ item, index }) => {
            const key = getRowKey(item, index)
            const prevKey = list[index - 1] ? getRowKey(list[index - 1], index - 1) : null
            const nextKey = list[index + 1] ? getRowKey(list[index + 1], index + 1) : null
            const selfHandle = getRowHandle(key) ?? undefined
            const isLast = index === list.length - 1
            return (
              <DetailSongRow
                item={item}
                index={index}
                isPlayingRow={Boolean(currentMusicInfo.id && currentMusicInfo.id === item.id)}
                isLoved={lovedIds.has(item.id)}
                palette={palette}
                bindRef={bindRowRef(key, index === 0)}
                actionsRef={rowActionsRef}
                nextFocusUp={index === 0 ? (playAllHandle ?? headerBackHandle ?? selfHandle) : (getRowHandle(prevKey) ?? selfHandle)}
                nextFocusLeft={selfHandle}
                nextFocusRight={selfHandle}
                nextFocusDown={isLast ? (hasMore ? (loadMoreHandle ?? selfHandle) : selfHandle) : (getRowHandle(nextKey) ?? selfHandle)}
              />
            )
          }}
        />
      </TVGlassPanel>

      <TVDialog
        visible={!!localDialog}
        resetKey={localDialog}
        title={localDialog?.title ?? ''}
        message={localDialog?.message}
        buttons={localDialog?.buttons ?? []}
        onDismiss={() => {
          const closing = localDialog
          setLocalDialog(prev => resolveDismissedDialogRequest(prev, closing))
          closing?.onDismiss?.()
        }}
      />
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | ImageStyle | any> = {
  scaffoldContent: { paddingTop: tvSize(22), paddingBottom: tvSize(24) },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(24),
    marginBottom: tvSize(16),
  },
  coverFrame: {
    width: tvSize(156),
    height: tvSize(156),
    borderRadius: tvSize(22),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexShrink: 0,
  },
  coverImage: { width: '100%', height: '100%' },
  coverPlaceholder: { fontSize: tvFont(60), fontWeight: '900', opacity: 0.6 },
  heroInfo: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  title: {
    fontSize: tvFont(32),
    lineHeight: tvFont(38),
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tvSize(8),
    marginTop: tvSize(8),
  },
  metaChip: {
    paddingHorizontal: tvSize(10),
    paddingVertical: tvSize(3),
    borderRadius: 999,
    borderWidth: 1,
  },
  metaChipText: {
    fontSize: tvFont(13),
    fontWeight: '700',
  },
  desc: {
    marginTop: tvSize(8),
    lineHeight: tvFont(20),
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(12),
    marginTop: tvSize(12),
  },
  actionBtn: {
    minHeight: tvSize(44),
    paddingHorizontal: tvSize(20),
    paddingVertical: tvSize(9),
  },
  tablePanel: {
    flex: 1,
    paddingHorizontal: tvSize(22),
    paddingTop: tvSize(14),
    paddingBottom: tvSize(12),
  },
  tableTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(16),
    marginBottom: tvSize(10),
  },
  tabIndicatorWrap: {
    alignItems: 'flex-start',
    gap: tvSize(4),
  },
  tabActiveTitle: {
    fontSize: tvFont(20),
  },
  tabUnderline: {
    width: tvSize(36),
    height: tvSize(3),
    borderRadius: 999,
  },
  statsHint: {
    flexShrink: 1,
    textAlign: 'right',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tvSize(16),
    paddingBottom: tvSize(8),
    borderBottomWidth: 1,
  },
  list: { flex: 1 },
  listContent: { paddingTop: tvSize(6), paddingBottom: tvSize(14), gap: ROW_GAP },
  songRow: {
    height: ROW_HEIGHT,
    borderRadius: tvSize(14),
    paddingHorizontal: tvSize(16),
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
  },
  colIndex: { width: tvSize(48) },
  colIndexWrap: { width: tvSize(48), justifyContent: 'center' },
  indexText: { fontWeight: '800' },
  colSong: { flex: 3.6, minWidth: 0, paddingRight: tvSize(14) },
  songName: { fontSize: tvFont(18), fontWeight: '700' },
  songNameFocused: {},
  colSinger: { flex: 2.0, minWidth: 0, paddingRight: tvSize(14) },
  colAlbum: { flex: 2.3, minWidth: 0, paddingRight: tvSize(14) },
  colTime: { width: tvSize(74), textAlign: 'right' },
  empty: { marginTop: tvSize(18) },
  emptyBox: { marginTop: tvSize(18), gap: tvSize(12), alignItems: 'flex-start' },
  loadMore: { marginTop: tvSize(8), alignSelf: 'stretch' },
}

export default memo(TVDetail)
