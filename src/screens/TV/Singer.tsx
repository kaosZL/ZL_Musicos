import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { FlatList, ScrollView, View, findNodeHandle, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVSubPageHeader from '@/components/TV/TVSubPageHeader'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import TVPosterCard from '@/components/TV/TVPosterCard'
import TVDialog, { resolveDismissedDialogRequest, type TVDialogRequest } from '@/components/TV/TVDialog'
import { showTVToast } from '@/components/TV/TVToast'
import Focusable from '@/components/TV/Focusable'
import { focusTVTargetByRef } from '@/components/TV/tvFocusManager'
import Image from '@/components/common/Image'
import { tvColors, tvFont, tvSize } from '@/theme/tv'
import { useTVTheme, type TVPalette } from '@/theme/tvTheme'
import { computeTVListRevealOffset } from './tvListScrollLogic'
import { useSettingValue } from '@/store/setting/hook'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { pushTVDetailScreen, pushTVPlayerScreen } from '@/navigation/navigation'
import { useNavigationScreenVisible } from '@/navigation/hooks'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import {
  getTVSingerAlbums,
  getTVSingerDetail,
  getTVSingerSongs,
  isTVSingerFollowed,
  searchTVSingerByName,
  subscribeFollowedSingers,
  toggleFollowSinger,
  type TVAlbumSummary,
  type TVSingerDetail,
  type TVSingerSort,
  type TVSingerSource,
  type TVSingerSummary,
} from '@/core/tvSinger'
import { addListMusics, getListMusics, removeListMusics, setTempList } from '@/core/list'
import { playList } from '@/core/player/player'
import { LIST_IDS } from '@/config/constant'
import type { TVSingerPayload } from './types'
import { dot, tvText } from './labels'
import { getSourceName } from './utils'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
type SingerTab = 'songs' | 'albums' | 'bio'

const ROW_HEIGHT = tvSize(62)
const ROW_GAP = tvSize(6)
const ITEM_STRIDE = ROW_HEIGHT + ROW_GAP
const SINGER_LIST_HEADER_OFFSET = tvSize(6)
const PAGE_SIZE = 30
const getSingerSongItemLayout = (_: unknown, index: number) => ({
  length: ITEM_STRIDE,
  offset: SINGER_LIST_HEADER_OFFSET + ITEM_STRIDE * index,
  index,
})

interface SingerSongRowActions {
  onFocusIndex: (index: number) => void
  onPressItem: (item: LX.Music.MusicInfoOnline) => void
  onLongPressItem: (item: LX.Music.MusicInfoOnline, index: number) => void
}

const SingerSongRow = memo(({
  item,
  index,
  isPlayingRow,
  isLoved,
  palette,
  bindRef,
  actionsRef,
  nextFocusUp,
  nextFocusLeft,
  nextFocusRight,
  nextFocusDown,
}: {
  item: LX.Music.MusicInfoOnline
  index: number
  isPlayingRow: boolean
  isLoved: boolean
  palette: TVPalette
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<SingerSongRowActions>
  nextFocusUp?: number
  nextFocusLeft?: number
  nextFocusRight?: number
  nextFocusDown?: number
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
  payload: TVSingerPayload
}

const shuffleList = <T,>(items: T[]): T[] => {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

function TVSinger({ componentId, payload }: Props) {
  const palette = useTVTheme()
  const showTouchBack = !!useSettingValue('tv.showTouchBackButton')
  const screenVisible = useNavigationScreenVisible(componentId)
  const currentMusicInfo = usePlayerMusicInfo(screenVisible)
  const [resolvedSinger, setResolvedSinger] = useState<TVSingerDetail>(() => ({
    id: payload.id ?? '',
    source: payload.source ?? 'tx',
    name: payload.name,
    avatar: payload.avatar ?? '',
    musicCount: payload.musicCount,
    albumCount: payload.albumCount,
    bio: '',
  }))
  const [resolving, setResolving] = useState(!payload.id)
  const [resolveError, setResolveError] = useState('')
  const [activeTab, setActiveTab] = useState<SingerTab>('songs')
  const [sort, setSort] = useState<TVSingerSort>('hot')

  const [songs, setSongs] = useState<LX.Music.MusicInfoOnline[]>([])
  const [songTotal, setSongTotal] = useState(payload.musicCount ?? 0)
  const [songPage, setSongPage] = useState(1)
  const [songsLoading, setSongsLoading] = useState(false)
  const [songsLoadingMore, setSongsLoadingMore] = useState(false)
  const [songsError, setSongsError] = useState('')

  const [albums, setAlbums] = useState<TVAlbumSummary[]>([])
  const [albumTotal, setAlbumTotal] = useState(payload.albumCount ?? 0)
  const [albumsLoading, setAlbumsLoading] = useState(false)
  const [albumsLoadedKey, setAlbumsLoadedKey] = useState('')
  const [albumCols, setAlbumCols] = useState(5)
  const [albumCardWidth, setAlbumCardWidth] = useState(tvSize(218))

  const [followedList, setFollowedList] = useState<TVSingerSummary[]>([])
  const [lovedIds, setLovedIds] = useState<Set<string>>(() => new Set())
  const [localDialog, setLocalDialog] = useState<TVDialogRequest | null>(null)

  const mountedRef = useRef(true)
  const playingGuardRef = useRef(false)
  const songQueryKeyRef = useRef('')
  const pendingLoadMoreTargetRef = useRef<{ index: number, key: string, until: number } | null>(null)
  const loadMoreFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const listRef = useRef<FlatList<LX.Music.MusicInfoOnline>>(null)
  const listScrollYRef = useRef(0)
  const listViewportHRef = useRef(0)
  const albumScrollRef = useRef<ScrollView>(null)
  const bioScrollRef = useRef<ScrollView>(null)
  const bioScrollYRef = useRef(0)

  const headerBackRef = useRef<FocusNode>(null)
  const playAllFocus = useTVFocusRef()
  const followFocus = useTVFocusRef()
  const radioFocus = useTVFocusRef()
  const tabSongsFocus = useTVFocusRef()
  const tabAlbumsFocus = useTVFocusRef()
  const tabBioFocus = useTVFocusRef()
  const sortHotFocus = useTVFocusRef()
  const sortLatestFocus = useTVFocusRef()
  const firstSongFocus = useTVFocusRef()
  const firstAlbumFocus = useTVFocusRef()
  const bioDownFocus = useTVFocusRef()
  const bioUpFocus = useTVFocusRef()
  const loadMoreFocus = useTVFocusRef()

  const notifiedSortHotRef = useRef<FocusNode>(null)
  const notifiedSortLatestRef = useRef<FocusNode>(null)
  const notifiedBioUpRef = useRef<FocusNode>(null)
  const notifiedBioDownRef = useRef<FocusNode>(null)
  const notifiedLoadMoreRef = useRef<FocusNode>(null)

  const songRefs = useRef<FocusRefMap>({})
  const notifiedSongNodes = useRef<FocusRefMap>({})
  const albumRefs = useRef<FocusRefMap>({})
  const notifiedAlbumNodes = useRef<FocusRefMap>({})
  const albumBoxes = useRef<Record<string, { y: number, height: number }>>({})
  const albumScrollYRef = useRef(0)
  const albumViewportHRef = useRef(0)

  const queueFocusRefresh = useTVFocusRefresh()

  const bindSortHotRef = useCallback((node: FocusNode) => {
    sortHotFocus.ref.current = node as any
    if (node && notifiedSortHotRef.current !== node) {
      notifiedSortHotRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, sortHotFocus.ref])

  const bindSortLatestRef = useCallback((node: FocusNode) => {
    sortLatestFocus.ref.current = node as any
    if (node && notifiedSortLatestRef.current !== node) {
      notifiedSortLatestRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, sortLatestFocus.ref])

  const bindBioUpRef = useCallback((node: FocusNode) => {
    bioUpFocus.ref.current = node as any
    if (node && notifiedBioUpRef.current !== node) {
      notifiedBioUpRef.current = node
      queueFocusRefresh()
    }
  }, [bioUpFocus.ref, queueFocusRefresh])

  const bindBioDownRef = useCallback((node: FocusNode) => {
    bioDownFocus.ref.current = node as any
    if (node && notifiedBioDownRef.current !== node) {
      notifiedBioDownRef.current = node
      queueFocusRefresh()
    }
  }, [bioDownFocus.ref, queueFocusRefresh])

  const bindLoadMoreRef = useCallback((node: FocusNode) => {
    loadMoreFocus.ref.current = node as any
    if (node && notifiedLoadMoreRef.current !== node) {
      notifiedLoadMoreRef.current = node
      queueFocusRefresh()
    }
  }, [loadMoreFocus.ref, queueFocusRefresh])

  useEffect(() => {
    mountedRef.current = true
    const timer = setTimeout(() => { queueFocusRefresh() }, 220)
    return () => {
      mountedRef.current = false
      clearTimeout(timer)
      if (loadMoreFocusTimerRef.current) clearTimeout(loadMoreFocusTimerRef.current)
    }
  }, [queueFocusRefresh])

  const handleTabChange = (nextTab: SingerTab) => {
    if (nextTab === activeTab) return
    setActiveTab(nextTab)
    albumScrollYRef.current = 0
    bioScrollYRef.current = 0
    requestAnimationFrame(() => { queueFocusRefresh() })
  }

  useEffect(() => subscribeFollowedSingers(setFollowedList), [])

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

  useTVNavigationBack(componentId)

  // 解析歌手身份并拉取详情（简介、头像、单曲/专辑数）
  useEffect(() => {
    let alive = true
    setResolveError('')
    const loadProfile = async() => {
      const initialBase: TVSingerSummary | null = payload.id
        ? {
            id: payload.id,
            source: payload.source ?? 'tx',
            name: payload.name,
            avatar: payload.avatar ?? '',
            musicCount: payload.musicCount,
            albumCount: payload.albumCount,
          }
        : null

      let resolvedBase = initialBase
      if (!resolvedBase) {
        setResolving(true)
        const found = await searchTVSingerByName(payload.name)
        if (!alive) return
        if (!found) {
          setResolving(false)
          setResolveError(`未找到歌手「${payload.name}」的资料`)
          return
        }
        resolvedBase = found
        setResolvedSinger(prev => ({ ...prev, ...found }))
      }

      try {
        const detail = await getTVSingerDetail(resolvedBase)
        if (!alive) return
        setResolvedSinger(detail)
        if (detail.musicCount) setSongTotal(prev => (prev > 0 ? prev : (detail.musicCount ?? 0)))
        if (detail.albumCount) setAlbumTotal(prev => (prev > 0 ? prev : (detail.albumCount ?? 0)))
      } catch {
        // 详情接口偶发失败仍保留基础信息继续拉歌曲
      } finally {
        if (alive) setResolving(false)
      }
    }
    void loadProfile()
    return () => { alive = false }
  }, [payload])

  // 加载歌手歌曲（支持最热 / 最新排序）
  useEffect(() => {
    if (!resolvedSinger.id) return
    let alive = true
    const queryKey = `${resolvedSinger.source}_${resolvedSinger.id}_${sort}`
    songQueryKeyRef.current = queryKey
    pendingLoadMoreTargetRef.current = null
    setSongsLoading(true)
    setSongsLoadingMore(false)
    setSongsError('')
    setSongPage(1)
    void getTVSingerSongs(resolvedSinger.source, resolvedSinger.id, sort, 1, PAGE_SIZE)
      .then(res => {
        if (!alive || songQueryKeyRef.current !== queryKey) return
        setSongs(res.list)
        if (res.total > 0) setSongTotal(res.total)
        listScrollYRef.current = 0
        listRef.current?.scrollToOffset({ offset: 0, animated: false })
      })
      .catch((err: unknown) => {
        if (!alive || songQueryKeyRef.current !== queryKey) return
        setSongs([])
        setSongsError(err instanceof Error ? err.message : tvText.loadFailed)
      })
      .finally(() => {
        if (alive && songQueryKeyRef.current === queryKey) setSongsLoading(false)
      })
    return () => { alive = false }
  }, [resolvedSinger.id, resolvedSinger.source, sort])

  // 预拉专辑列表（顺便同步精确专辑数）
  useEffect(() => {
    if (!resolvedSinger.id) return
    const key = `${resolvedSinger.source}_${resolvedSinger.id}`
    if (albumsLoadedKey === key) return
    let alive = true
    setAlbumsLoading(true)
    void getTVSingerAlbums(resolvedSinger.source, resolvedSinger.id, resolvedSinger.name, 1, 24)
      .then(res => {
        if (!alive) return
        setAlbums(res.list)
        if (res.total > 0) setAlbumTotal(res.total)
        setAlbumsLoadedKey(key)
      })
      .catch(() => { /* keep empty gracefully */ })
      .finally(() => {
        if (alive) setAlbumsLoading(false)
      })
    return () => { alive = false }
  }, [albumsLoadedKey, resolvedSinger.id, resolvedSinger.name, resolvedSinger.source])

  const isFollowed = useMemo(
    () => !!resolvedSinger.id && isTVSingerFollowed(followedList, resolvedSinger),
    [followedList, resolvedSinger],
  )

  const handleToggleFollow = async() => {
    if (!resolvedSinger.id) return
    const wasFollowed = isFollowed
    await toggleFollowSinger({
      id: resolvedSinger.id,
      source: resolvedSinger.source,
      name: resolvedSinger.name,
      avatar: resolvedSinger.avatar,
      musicCount: songTotal || resolvedSinger.musicCount,
      albumCount: albumTotal || resolvedSinger.albumCount,
    })
    showTVToast(wasFollowed ? `已取消关注 ${resolvedSinger.name}` : `已关注 ${resolvedSinger.name}`, { tone: wasFollowed ? 'default' : 'love' })
  }

  const handlePlayAll = async(index = 0) => {
    if (!songs.length || playingGuardRef.current) return
    playingGuardRef.current = true
    try {
      await setTempList(`singer_${resolvedSinger.source}_${resolvedSinger.id}_${sort}`, [...songs])
      await playList(LIST_IDS.TEMP, index)
      pushTVPlayerScreen(componentId)
    } finally {
      playingGuardRef.current = false
    }
  }

  const handleSingerRadio = async() => {
    if (!songs.length || playingGuardRef.current) return
    playingGuardRef.current = true
    try {
      const shuffled = shuffleList(songs)
      await setTempList(`singer_radio_${resolvedSinger.id}_${Date.now()}`, shuffled)
      await playList(LIST_IDS.TEMP, 0)
      pushTVPlayerScreen(componentId)
    } finally {
      playingGuardRef.current = false
    }
  }

  useTVRemoteActions({
    playPause: () => { if (songs.length) void handlePlayAll(0) },
  }, componentId)

  const hasMoreSongs = !songsLoading && !songsError && songTotal > songs.length && songs.length > 0
  const handleLoadMoreSongs = async() => {
    if (!hasMoreSongs || songsLoadingMore || !resolvedSinger.id) return
    const queryKey = `${resolvedSinger.source}_${resolvedSinger.id}_${sort}`
    setSongsLoadingMore(true)
    try {
      const nextPage = songPage + 1
      const res = await getTVSingerSongs(resolvedSinger.source, resolvedSinger.id, sort, nextPage, PAGE_SIZE)
      if (!mountedRef.current || songQueryKeyRef.current !== queryKey) return
      const seen = new Set(songs.map(s => s.id))
      const fresh = res.list.filter(s => !seen.has(s.id))
      const firstNewIndex = songs.length
      const firstNewKey = fresh.length ? getSongKey(fresh[0], firstNewIndex) : null
      if (firstNewKey) {
        pendingLoadMoreTargetRef.current = { index: firstNewIndex, key: firstNewKey, until: Date.now() + 2500 }
      }
      setSongs(prev => [...prev, ...fresh])
      setSongPage(nextPage)
      if (!fresh.length) setSongTotal(songs.length)
      else if (res.total) setSongTotal(res.total)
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
            const node = songRefs.current[firstNewKey]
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
      if (mountedRef.current && songQueryKeyRef.current === queryKey) {
        showTVToast('加载更多歌曲失败，请重试', { tone: 'warn' })
      }
    } finally {
      if (mountedRef.current && songQueryKeyRef.current === queryKey) setSongsLoadingMore(false)
    }
  }

  const handleToggleSongLove = async(item: LX.Music.MusicInfoOnline) => {
    const loved = lovedIds.has(item.id)
    try {
      if (loved) {
        await removeListMusics(LIST_IDS.LOVE, [item.id])
        showTVToast('已取消收藏')
      } else {
        await addListMusics(LIST_IDS.LOVE, [item], 'top')
        showTVToast('已收藏到「我的收藏」', { tone: 'love' })
      }
    } catch {
      showTVToast('操作失败，请重试', { tone: 'warn' })
    }
  }

  // 单击歌曲：仅将该首追加并播放，不把整张歌手歌单塞进播放列表
  const handleAppendSingle = async(item: LX.Music.MusicInfoOnline) => {
    if (playingGuardRef.current) return
    playingGuardRef.current = true
    try {
      const currentList = await getListMusics(LIST_IDS.TEMP)
      let idx = currentList.findIndex(m => m.id === item.id)
      if (idx < 0) {
        await setTempList(`append_singer_song__${item.id}`, [...currentList, item] as LX.Music.MusicInfoOnline[])
        idx = currentList.length
      }
      await playList(LIST_IDS.TEMP, idx)
      if (!mountedRef.current) return
      pushTVPlayerScreen(componentId)
    } finally {
      playingGuardRef.current = false
    }
  }

  const openSongMenu = (item: LX.Music.MusicInfoOnline, index: number) => {
    const loved = lovedIds.has(item.id)
    setLocalDialog({
      title: item.name,
      message: `${item.singer}${item.meta?.albumName ? `${dot}${item.meta.albumName}` : ''}`,
      buttons: [
        {
          label: loved ? '取消收藏' : '❤ 收藏歌曲',
          tone: 'primary',
          onPress: () => { void handleToggleSongLove(item) },
        },
        {
          label: '从此首起播全部',
          tone: 'dark',
          onPress: () => { void handlePlayAll(index) },
        },
        { label: '取消', tone: 'dark' },
      ],
    })
  }

  const openAlbumDetail = (album: TVAlbumSummary) => {
    pushTVDetailScreen(componentId, {
      type: 'album',
      id: album.id,
      source: album.source,
      title: album.name,
      subtitle: album.desc ? album.desc : (album.publishTime ? album.publishTime : resolvedSinger.name),
      cover: album.cover,
      album,
    })
  }

  const getSongKey = useCallback((item: LX.Music.MusicInfoOnline, idx: number) => `${item.id}_${idx}`, [])
  const songRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const albumRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const getSongHandle = (key?: string | null) => (key && songRefs.current[key] ? findNodeHandle(songRefs.current[key]) : null)
  const bindSongRef = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let cb = songRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        songRefs.current[key] = node
        if (!node) return
        const needSync = syncFirst && firstSongFocus.ref.current !== node
        if (needSync) firstSongFocus.ref.current = node as any
        const fresh = notifiedSongNodes.current[key] !== node
        if (fresh) notifiedSongNodes.current[key] = node
        if (fresh || needSync) queueFocusRefresh()
      }
      songRefCbs.current[cacheKey] = cb
    }
    return cb
  }

  const getAlbumHandle = (id?: string | null) => (id && albumRefs.current[id] ? findNodeHandle(albumRefs.current[id]) : null)
  const bindAlbumRef = (id: string, syncFirst = false) => {
    const cacheKey = `${id}_${syncFirst ? 1 : 0}`
    let cb = albumRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        albumRefs.current[id] = node
        if (!node) return
        const needSync = syncFirst && firstAlbumFocus.ref.current !== node
        if (needSync) firstAlbumFocus.ref.current = node as any
        const fresh = notifiedAlbumNodes.current[id] !== node
        if (fresh) notifiedAlbumNodes.current[id] = node
        if (fresh || needSync) queueFocusRefresh()
      }
      albumRefCbs.current[cacheKey] = cb
    }
    return cb
  }

  const revealAlbumRow = useCallback((id: string, index: number) => {
    const scroller = albumScrollRef.current
    if (!scroller) return
    if (index < albumCols) {
      if (albumScrollYRef.current > 0) scroller.scrollTo({ y: 0, animated: true })
      return
    }
    const box = albumBoxes.current[id]
    const viewport = albumViewportHRef.current
    if (!box || viewport <= 0) return
    const margin = tvSize(12)
    const top = box.y
    const bottom = top + box.height
    const y = albumScrollYRef.current
    if (bottom > y + viewport - margin) scroller.scrollTo({ y: bottom - viewport + margin, animated: true })
    else if (top < y + margin) scroller.scrollTo({ y: Math.max(0, top - margin), animated: true })
  }, [albumCols])

  const bioViewportHRef = useRef(0)
  const bioContentHRef = useRef(0)
  const [bioOverflow, setBioOverflow] = useState(false)

  const syncBioOverflow = () => {
    setBioOverflow(bioContentHRef.current > bioViewportHRef.current + 6)
  }

  const scrollBio = (delta: number) => {
    const maxY = Math.max(0, bioContentHRef.current - bioViewportHRef.current)
    const next = Math.max(0, Math.min(maxY, bioScrollYRef.current + delta))
    bioScrollYRef.current = next
    bioScrollRef.current?.scrollTo({ y: next, animated: true })
  }

  const headerBackHandle = showTouchBack && headerBackRef.current ? (findNodeHandle(headerBackRef.current) ?? undefined) : undefined
  const playAllHandle = playAllFocus.getNodeHandle() ?? undefined
  const followHandle = followFocus.getNodeHandle() ?? undefined
  const radioHandle = radioFocus.getNodeHandle() ?? undefined
  const tabSongsHandle = tabSongsFocus.getNodeHandle() ?? undefined
  const tabAlbumsHandle = tabAlbumsFocus.getNodeHandle() ?? undefined
  const tabBioHandle = tabBioFocus.getNodeHandle() ?? undefined
  const sortHotHandle = activeTab === 'songs' ? (sortHotFocus.getNodeHandle() ?? undefined) : undefined
  const sortLatestHandle = activeTab === 'songs' ? (sortLatestFocus.getNodeHandle() ?? undefined) : undefined
  const activeTabHandle = activeTab === 'songs' ? tabSongsHandle : activeTab === 'albums' ? tabAlbumsHandle : tabBioHandle

  const hasSongRows = activeTab === 'songs' && songs.length > 0
  const hasAlbumCards = activeTab === 'albums' && albums.length > 0
  const firstSongHandle = hasSongRows ? (firstSongFocus.getNodeHandle() ?? undefined) : undefined
  const firstAlbumHandle = hasAlbumCards ? (firstAlbumFocus.getNodeHandle() ?? undefined) : undefined
  const bioUpHandle = activeTab === 'bio' ? (bioUpFocus.getNodeHandle() ?? undefined) : undefined
  const bioDownHandle = activeTab === 'bio' ? (bioDownFocus.getNodeHandle() ?? undefined) : undefined
  const loadMoreHandle = hasMoreSongs ? (loadMoreFocus.getNodeHandle() ?? undefined) : undefined

  const contentFirstHandle = activeTab === 'songs'
    ? firstSongHandle
    : activeTab === 'albums'
      ? firstAlbumHandle
      : bioDownHandle
  const hasContentTarget = activeTab === 'songs' ? hasSongRows : activeTab === 'albums' ? hasAlbumCards : true

  const statsParts: string[] = []
  if (songTotal > 0) statsParts.push(`单曲数：${songTotal}`)
  if (albumTotal > 0) statsParts.push(`专辑数：${albumTotal}`)
  statsParts.push(`来源：${getSourceName(resolvedSinger.source as TVSingerSource)}`)

  const breadcrumb = payload.from ? `${payload.from}${dot}歌手详情` : `${tvText.musicHall}${dot}歌手`
  const lastSongHandle = songs.length ? (getSongHandle(getSongKey(songs[songs.length - 1], songs.length - 1)) ?? undefined) : loadMoreHandle

  const handleSongFocus = useCallback((index: number) => {
    const pending = pendingLoadMoreTargetRef.current
    if (pending && Date.now() < pending.until && index !== pending.index) return
    const nextOffset = computeTVListRevealOffset({
      index,
      itemSize: ITEM_STRIDE,
      headerOffset: SINGER_LIST_HEADER_OFFSET,
      scrollY: listScrollYRef.current,
      viewportHeight: listViewportHRef.current,
    })
    if (nextOffset !== null) {
      listScrollYRef.current = nextOffset
      listRef.current?.scrollToOffset({ offset: nextOffset, animated: true })
    }
  }, [])

  const songRowActionsRef = useRef<SingerSongRowActions>({
    onFocusIndex: handleSongFocus,
    onPressItem: item => { void handleAppendSingle(item) },
    onLongPressItem: openSongMenu,
  })
  songRowActionsRef.current.onFocusIndex = handleSongFocus
  songRowActionsRef.current.onPressItem = item => { void handleAppendSingle(item) }
  songRowActionsRef.current.onLongPressItem = openSongMenu
  const handleLoadMoreSongsRef = useRef(handleLoadMoreSongs)
  handleLoadMoreSongsRef.current = handleLoadMoreSongs

  const handleSongListScroll = useCallback((event: { nativeEvent: { contentOffset: { y: number } } }) => {
    listScrollYRef.current = event.nativeEvent.contentOffset.y
  }, [])
  const handleSongListLayout = useCallback((event: { nativeEvent: { layout: { height: number } } }) => {
    listViewportHRef.current = event.nativeEvent.layout.height
  }, [])
  const handleSongLoadMoreFocus = useCallback((focused: boolean) => {
    if (focused && !pendingLoadMoreTargetRef.current) listRef.current?.scrollToEnd({ animated: true })
  }, [])
  const handleSongLoadMorePress = useCallback(() => {
    void handleLoadMoreSongsRef.current()
  }, [])

  const songListFooter = useMemo(() => (hasMoreSongs ? (
    <TVButton
      ref={bindLoadMoreRef as any}
      label={songsLoadingMore ? tvText.loading : tvText.loadMore}
      tone="dark"
      style={styles.loadMore}
      onTVFocusChange={handleSongLoadMoreFocus}
      onPress={handleSongLoadMorePress}
      nextFocusUp={lastSongHandle}
      nextFocusLeft={loadMoreHandle}
      nextFocusRight={loadMoreHandle}
      nextFocusDown={loadMoreHandle}
    />
  ) : null), [bindLoadMoreRef, handleSongLoadMoreFocus, handleSongLoadMorePress, hasMoreSongs, lastSongHandle, loadMoreHandle, songsLoadingMore])

  return (
    <TVAppleScaffold image={resolvedSinger.avatar || null} immersive contentStyle={styles.scaffoldContent}>
      <TVSubPageHeader
        componentId={componentId}
        breadcrumb={breadcrumb}
        backButtonRef={headerBackRef}
        onReady={queueFocusRefresh}
        nextFocusDown={playAllHandle}
      />

      <View style={styles.heroCard}>
        <View style={[styles.avatarRing, { backgroundColor: palette.coverSurface, borderColor: palette.border }]}>
          {resolvedSinger.avatar
            ? <Image url={resolvedSinger.avatar} style={styles.avatarImg as ImageStyle} resizeMode="cover" />
            : <TVText variant="pageTitle" color={palette.accentText} style={styles.avatarFallback}>{resolvedSinger.name.slice(0, 1)}</TVText>}
        </View>

        <View style={styles.heroInfo}>
          <View style={styles.nameRow}>
            <TVText variant="pageTitle" style={styles.singerName} numberOfLines={1}>{resolvedSinger.name}</TVText>
            {resolvedSinger.alias ? (
              <TVText variant="caption" color={palette.dimText} numberOfLines={1} style={styles.aliasText}>
                {resolvedSinger.alias}
              </TVText>
            ) : null}
          </View>
          <TVText variant="caption" color={palette.subtext} style={styles.bioExcerpt} numberOfLines={2}>
            {resolving
              ? '正在加载歌手信息…'
              : (resolveError || resolvedSinger.bio || '按 OK 播放单曲，长按 OK 可收藏或从此首起播全部歌曲。')}
          </TVText>
          <TVText variant="caption" color={palette.accentText} style={styles.statsLine} numberOfLines={1}>
            {statsParts.join('    ')}
          </TVText>

          <View style={styles.actions}>
            <TVButton
              ref={playAllFocus.ref as any}
              label={songsLoading ? tvText.loading : `▶ ${tvText.playAll}`}
              tone="primary"
              style={styles.actionBtn}
              hasTVPreferredFocus
              onPress={() => { void handlePlayAll(0) }}
              nextFocusUp={headerBackHandle ?? playAllHandle}
              nextFocusLeft={playAllHandle}
              nextFocusRight={followHandle ?? playAllHandle}
              nextFocusDown={activeTabHandle ?? playAllHandle}
            />
            <TVButton
              ref={followFocus.ref as any}
              label={isFollowed ? '✓ 已关注' : '+ 关注'}
              tone={isFollowed ? 'ghost' : 'dark'}
              style={styles.actionBtn}
              onPress={() => { void handleToggleFollow() }}
              nextFocusUp={headerBackHandle ?? followHandle}
              nextFocusLeft={playAllHandle ?? followHandle}
              nextFocusRight={radioHandle ?? followHandle}
              nextFocusDown={activeTabHandle ?? followHandle}
            />
            <TVButton
              ref={radioFocus.ref as any}
              label="◎ 歌手电台"
              tone="dark"
              style={styles.actionBtn}
              onPress={() => { void handleSingerRadio() }}
              nextFocusUp={headerBackHandle ?? radioHandle}
              nextFocusLeft={followHandle ?? radioHandle}
              nextFocusRight={radioHandle}
              nextFocusDown={activeTabHandle ?? radioHandle}
            />
          </View>
        </View>
      </View>

      <TVGlassPanel style={[styles.contentPanel, { backgroundColor: palette.panelBg, borderColor: palette.border }]}>
        <View style={styles.subTabBar}>
          <View style={styles.subTabLeft}>
            <Focusable
              ref={tabSongsFocus.ref as any}
              style={[
                styles.subTab,
                { backgroundColor: palette.subtleBg },
                activeTab === 'songs' ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
              ]}
              focusStyle={[styles.subTabFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
              onPress={() => { handleTabChange('songs') }}
              nextFocusUp={playAllHandle ?? tabSongsHandle}
              nextFocusLeft={tabSongsHandle}
              nextFocusRight={tabAlbumsHandle}
              nextFocusDown={hasContentTarget ? contentFirstHandle : tabSongsHandle}
            >
              {focused => (
                <TVText
                  variant="body"
                  color={focused ? palette.focusText : (activeTab === 'songs' ? palette.accentText : palette.subtext)}
                  style={[
                    styles.subTabText,
                    activeTab === 'songs' ? styles.subTabTextActive : null,
                    focused ? styles.subTabTextFocused : null,
                  ]}
                >
                  {songTotal > 0 ? `歌曲 ${songTotal}` : '歌曲'}
                </TVText>
              )}
            </Focusable>

            <Focusable
              ref={tabAlbumsFocus.ref as any}
              style={[
                styles.subTab,
                { backgroundColor: palette.subtleBg },
                activeTab === 'albums' ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
              ]}
              focusStyle={[styles.subTabFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
              onPress={() => { handleTabChange('albums') }}
              nextFocusUp={playAllHandle ?? tabAlbumsHandle}
              nextFocusLeft={tabSongsHandle}
              nextFocusRight={tabBioHandle}
              nextFocusDown={hasContentTarget ? contentFirstHandle : tabAlbumsHandle}
            >
              {focused => (
                <TVText
                  variant="body"
                  color={focused ? palette.focusText : (activeTab === 'albums' ? palette.accentText : palette.subtext)}
                  style={[
                    styles.subTabText,
                    activeTab === 'albums' ? styles.subTabTextActive : null,
                    focused ? styles.subTabTextFocused : null,
                  ]}
                >
                  {albumTotal > 0 ? `专辑 ${albumTotal}` : '专辑'}
                </TVText>
              )}
            </Focusable>

            <Focusable
              ref={tabBioFocus.ref as any}
              style={[
                styles.subTab,
                { backgroundColor: palette.subtleBg },
                activeTab === 'bio' ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
              ]}
              focusStyle={[styles.subTabFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
              onPress={() => { handleTabChange('bio') }}
              nextFocusUp={playAllHandle ?? tabBioHandle}
              nextFocusLeft={tabAlbumsHandle}
              nextFocusRight={activeTab === 'songs' ? sortHotHandle : tabBioHandle}
              nextFocusDown={hasContentTarget ? contentFirstHandle : tabBioHandle}
            >
              {focused => (
                <TVText
                  variant="body"
                  color={focused ? palette.focusText : (activeTab === 'bio' ? palette.accentText : palette.subtext)}
                  style={[
                    styles.subTabText,
                    activeTab === 'bio' ? styles.subTabTextActive : null,
                    focused ? styles.subTabTextFocused : null,
                  ]}
                >
                  详情
                </TVText>
              )}
            </Focusable>
          </View>

          {activeTab === 'songs' ? (
            <View style={styles.sortGroup}>
              <Focusable
                ref={bindSortHotRef as any}
                style={[
                  styles.sortPill,
                  { backgroundColor: palette.pillBg, borderColor: palette.border },
                  sort === 'hot' ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                ]}
                focusStyle={[styles.sortPillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                onPress={() => { setSort('hot') }}
                nextFocusUp={radioHandle ?? playAllHandle ?? sortHotHandle}
                nextFocusLeft={tabBioHandle}
                nextFocusRight={sortLatestHandle}
                nextFocusDown={hasSongRows ? firstSongHandle : sortHotHandle}
              >
                {focused => (
                  <TVText
                    variant="caption"
                    color={focused ? palette.focusText : (sort === 'hot' ? palette.accentText : palette.subtext)}
                    style={[
                      styles.sortText,
                      sort === 'hot' ? styles.sortTextActive : null,
                      focused ? styles.sortTextFocused : null,
                    ]}
                  >
                    最热
                  </TVText>
                )}
              </Focusable>
              <Focusable
                ref={bindSortLatestRef as any}
                style={[
                  styles.sortPill,
                  { backgroundColor: palette.pillBg, borderColor: palette.border },
                  sort === 'latest' ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                ]}
                focusStyle={[styles.sortPillFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                onPress={() => { setSort('latest') }}
                nextFocusUp={radioHandle ?? playAllHandle ?? sortLatestHandle}
                nextFocusLeft={sortHotHandle}
                nextFocusRight={sortLatestHandle}
                nextFocusDown={hasSongRows ? firstSongHandle : sortLatestHandle}
              >
                {focused => (
                  <TVText
                    variant="caption"
                    color={focused ? palette.focusText : (sort === 'latest' ? palette.accentText : palette.subtext)}
                    style={[
                      styles.sortText,
                      sort === 'latest' ? styles.sortTextActive : null,
                      focused ? styles.sortTextFocused : null,
                    ]}
                  >
                    最新
                  </TVText>
                )}
              </Focusable>
            </View>
          ) : null}
        </View>

        {activeTab === 'songs' ? (
          <>
            <View style={[styles.tableHeader, { borderBottomColor: palette.line }]}>
              <TVText variant="caption" color={palette.dimText} style={styles.colIndex}>#</TVText>
              <TVText variant="caption" color={palette.dimText} style={styles.colSong}>歌曲</TVText>
              <TVText variant="caption" color={palette.dimText} style={styles.colAlbum}>专辑</TVText>
              <TVText variant="caption" color={palette.dimText} style={styles.colTime}>时长</TVText>
            </View>
            <FlatList
              ref={listRef}
              data={songs}
              keyExtractor={getSongKey}
              getItemLayout={getSingerSongItemLayout}
              style={styles.list}
              showsVerticalScrollIndicator={false}
              removeClippedSubviews={false}
              initialNumToRender={10}
              maxToRenderPerBatch={6}
              windowSize={5}
              updateCellsBatchingPeriod={50}
              scrollEventThrottle={80}
              onScroll={handleSongListScroll}
              onLayout={handleSongListLayout}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <TVText variant="meta" style={styles.emptyText}>
                  {songsLoading || resolving ? tvText.loadingSongs : (songsError || resolveError || tvText.noSongs)}
                </TVText>
              }
              ListFooterComponent={songListFooter}
              renderItem={({ item, index }) => {
                const key = getSongKey(item, index)
                const prevKey = songs[index - 1] ? getSongKey(songs[index - 1], index - 1) : null
                const nextKey = songs[index + 1] ? getSongKey(songs[index + 1], index + 1) : null
                const selfHandle = getSongHandle(key) ?? undefined
                const isLast = index === songs.length - 1
                return (
                  <SingerSongRow
                    item={item}
                    index={index}
                    isPlayingRow={Boolean(currentMusicInfo.id && currentMusicInfo.id === item.id)}
                    isLoved={lovedIds.has(item.id)}
                    palette={palette}
                    bindRef={bindSongRef(key, index === 0)}
                    actionsRef={songRowActionsRef}
                    nextFocusUp={index === 0 ? (tabSongsHandle ?? playAllHandle ?? selfHandle) : (getSongHandle(prevKey) ?? selfHandle)}
                    nextFocusLeft={selfHandle}
                    nextFocusRight={selfHandle}
                    nextFocusDown={isLast ? (hasMoreSongs ? (loadMoreHandle ?? selfHandle) : selfHandle) : (getSongHandle(nextKey) ?? selfHandle)}
                  />
                )
              }}
            />
          </>
        ) : activeTab === 'albums' ? (
          <ScrollView
            ref={albumScrollRef}
            style={styles.list}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.albumScrollContent}
            scrollEventThrottle={80}
            onScroll={e => { albumScrollYRef.current = e.nativeEvent.contentOffset.y }}
            onLayout={e => { albumViewportHRef.current = e.nativeEvent.layout.height }}
          >
            {albumsLoading && !albums.length ? (
              <TVText variant="meta" style={styles.emptyText}>正在加载专辑…</TVText>
            ) : !albums.length ? (
              <TVText variant="meta" style={styles.emptyText}>暂无专辑数据</TVText>
            ) : (
              <View
                style={styles.albumGrid}
                onLayout={e => {
                  const usableW = Math.max(0, e.nativeEvent.layout.width - 2)
                  const minCardW = tvSize(190)
                  const gap = tvSize(16)
                  const nextCols = Math.max(2, Math.floor((usableW + gap) / (minCardW + gap)))
                  const nextWidth = Math.max(120, Math.floor((usableW - gap * (nextCols - 1)) / nextCols))
                  setAlbumCols(prev => (prev === nextCols ? prev : nextCols))
                  setAlbumCardWidth(prev => (Math.abs(prev - nextWidth) <= 1 ? prev : nextWidth))
                }}
              >
                {albums.map((album, index) => {
                  const totalCount = albums.length
                  const cols = Math.max(1, albumCols)
                  const row = Math.floor(index / cols)
                  const col = index % cols
                  const lastRow = Math.floor((totalCount - 1) / cols)
                  const selfHandle = getAlbumHandle(album.id) ?? undefined
                  const upId = row === 0 ? null : albums[index - cols]?.id
                  const downId = index + cols < totalCount
                    ? albums[index + cols]?.id
                    : (row < lastRow ? albums[totalCount - 1]?.id : null)
                  const leftId = col === 0 ? null : albums[index - 1]?.id
                  const rightId = (col === cols - 1 || index === totalCount - 1) ? null : albums[index + 1]?.id
                  return (
                    <TVPosterCard
                      key={album.id}
                      ref={bindAlbumRef(album.id, index === 0) as any}
                      title={album.name}
                      subtitle={album.publishTime ? album.publishTime : resolvedSinger.name}
                      meta={album.songCount ? `${album.songCount} 首` : '打开专辑'}
                      image={album.cover ? album.cover : null}
                      size="medium"
                      cardWidth={albumCardWidth}
                      tint={index % 2 ? tvColors.purple : tvColors.primary}
                      coverFallback="music"
                      onTVFocusChange={focused => { if (focused) revealAlbumRow(album.id, index) }}
                      onLayout={e => { albumBoxes.current[album.id] = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height } }}
                      onPress={() => { openAlbumDetail(album) }}
                      nextFocusUp={row === 0 ? (tabAlbumsHandle ?? selfHandle) : (getAlbumHandle(upId) ?? undefined)}
                      nextFocusDown={downId ? (getAlbumHandle(downId) ?? undefined) : selfHandle}
                      nextFocusLeft={leftId ? (getAlbumHandle(leftId) ?? selfHandle) : selfHandle}
                      nextFocusRight={rightId ? (getAlbumHandle(rightId) ?? selfHandle) : selfHandle}
                    />
                  )
                })}
              </View>
            )}
          </ScrollView>
        ) : (
          <View style={styles.bioTabWrap}>
            <ScrollView
              ref={bioScrollRef}
              style={styles.bioScroll}
              showsVerticalScrollIndicator={bioOverflow}
              onLayout={e => {
                bioViewportHRef.current = e.nativeEvent.layout.height
                syncBioOverflow()
              }}
              onContentSizeChange={(_, h) => {
                bioContentHRef.current = h
                syncBioOverflow()
              }}
              onScroll={e => { bioScrollYRef.current = e.nativeEvent.contentOffset.y }}
              scrollEventThrottle={80}
              contentContainerStyle={styles.bioContent}
            >
              <TVText variant="cardTitle" style={styles.bioHeading}>{`${resolvedSinger.name} · 歌手简介`}</TVText>
              <TVText variant="body" color={palette.subtext} style={styles.bioFullText}>
                {resolvedSinger.bio || '该歌手暂无详细简介信息。'}
              </TVText>
            </ScrollView>
            {bioOverflow ? (
              <View style={styles.bioControls}>
                <TVButton
                  ref={bindBioUpRef as any}
                  label="↑ 向上翻页"
                  tone="ghost"
                  style={styles.bioBtn}
                  onPress={() => { scrollBio(-tvSize(180)) }}
                  nextFocusUp={tabBioHandle ?? bioUpHandle}
                  nextFocusLeft={bioUpHandle}
                  nextFocusRight={bioDownHandle}
                  nextFocusDown={bioUpHandle}
                />
                <TVButton
                  ref={bindBioDownRef as any}
                  label="↓ 向下翻页"
                  tone="dark"
                  style={styles.bioBtn}
                  onPress={() => { scrollBio(tvSize(180)) }}
                  nextFocusUp={tabBioHandle ?? bioDownHandle}
                  nextFocusLeft={bioUpHandle}
                  nextFocusRight={bioDownHandle}
                  nextFocusDown={bioDownHandle}
                />
              </View>
            ) : null}
          </View>
        )}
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
    gap: tvSize(26),
    marginBottom: tvSize(16),
  },
  avatarRing: {
    width: tvSize(158),
    height: tvSize(158),
    borderRadius: tvSize(79),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    flexShrink: 0,
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarFallback: { fontSize: tvFont(60), fontWeight: '900' },
  heroInfo: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: tvSize(12),
  },
  singerName: {
    fontSize: tvFont(34),
    lineHeight: tvFont(40),
    flexShrink: 1,
  },
  aliasText: {
    fontSize: tvFont(15),
    flexShrink: 1,
  },
  bioExcerpt: {
    marginTop: tvSize(6),
    lineHeight: tvFont(20),
  },
  statsLine: {
    marginTop: tvSize(6),
    fontWeight: '700',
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
  contentPanel: {
    flex: 1,
    paddingHorizontal: tvSize(22),
    paddingTop: tvSize(14),
    paddingBottom: tvSize(12),
  },
  subTabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(16),
    marginBottom: tvSize(10),
  },
  subTabLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
  },
  subTab: {
    height: tvSize(40),
    paddingHorizontal: tvSize(16),
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabFocused: {
    transform: [{ scale: 1.04 }],
  },
  subTabText: {
    fontSize: tvFont(17),
    fontWeight: '700',
  },
  subTabTextActive: {
    fontWeight: '800',
  },
  subTabTextFocused: {},
  sortGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(8),
  },
  sortPill: {
    height: tvSize(36),
    paddingHorizontal: tvSize(14),
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortPillFocused: {
    transform: [{ scale: 1.04 }],
  },
  sortText: { fontWeight: '700' },
  sortTextActive: { fontWeight: '800' },
  sortTextFocused: {},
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
  colSong: { flex: 4.4, minWidth: 0, paddingRight: tvSize(14) },
  songName: { fontSize: tvFont(18), fontWeight: '700' },
  songNameFocused: {},
  colAlbum: { flex: 3.0, minWidth: 0, paddingRight: tvSize(14) },
  colTime: { width: tvSize(78), textAlign: 'right' },
  albumScrollContent: { paddingTop: tvSize(6), paddingBottom: tvSize(18) },
  albumGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: tvSize(16) },
  bioTabWrap: { flex: 1, gap: tvSize(12) },
  bioScroll: { flex: 1 },
  bioContent: { paddingVertical: tvSize(8), paddingRight: tvSize(12), gap: tvSize(10) },
  bioHeading: { fontSize: tvFont(22) },
  bioFullText: { lineHeight: tvFont(28) },
  bioControls: { flexDirection: 'row', justifyContent: 'flex-end', gap: tvSize(12) },
  bioBtn: { minHeight: tvSize(40), paddingHorizontal: tvSize(18), paddingVertical: tvSize(8) },
  emptyText: { marginTop: tvSize(20) },
  loadMore: { marginTop: tvSize(8), alignSelf: 'stretch' },
}

export default memo(TVSinger)
