import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type MutableRefObject } from 'react'
import { AppState, FlatList, Image, Keyboard, Pressable, ScrollView, TextInput, View, findNodeHandle, type ImageStyle, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native'
import TVImage from '@/components/common/Image'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVMusicRow from '@/components/TV/TVMusicRow'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import TVSearchKeyboard from '@/components/TV/TVSearchKeyboard'
import Focusable from '@/components/TV/Focusable'
import { showTVDialog, isTVDialogVisible, type TVDialogButtonConfig } from '@/components/TV/TVDialog'
import { tvColors, tvFont, tvSize, tvTokens } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { search } from '@/core/search/music'
import { search as searchSonglists } from '@/core/search/songlist'
import { getListDetail as getSonglistDetail, getListDetailAll as getSonglistDetailAll } from '@/core/songlist'
import { saveTVUserListCover } from '@/core/tvListCovers'
import { cancelOnlineTipSearch, getCachedOnlineHotSearch, getCachedOnlineTipSearch, getOnlineHotSearch, getOnlineTipSearch } from '@/core/searchSuggest'
import { mergeHotWords, mergeSearchSuggestions } from '@/core/searchSuggestLogic'
import { matchHotSearch, matchExactPinyin, type HotSearchItem } from '@/config/hotSongs'
import searchMusicState from '@/store/search/music/state'
import searchSonglistState, { type ListInfoItem as SonglistSearchItem, type Source as SonglistSearchSource } from '@/store/search/songlist/state'
import { useMyList } from '@/store/list/hook'
import listState from '@/store/list/state'
import { pushTVDetailScreen, pushTVPlayerScreen, pushTVSingerScreen } from '@/navigation/navigation'
import { useNavigationComponentDidDisappear } from '@/navigation/hooks'
import { addListMusics, createUserList, getListMusics, setTempList } from '@/core/list'
import {
  extractPrimarySingerName,
  isTVSingerFollowed,
  searchTVSingers,
  subscribeFollowedSingers,
  toggleFollowSinger,
  type TVSingerSummary,
} from '@/core/tvSinger'
import { playList } from '@/core/player/player'
import { clearTVSearchHistory, loadTVSearchHistory, recordTVSearchHistory, removeTVSearchHistory } from '@/core/tvSearchHistory'
import { useSettingValue } from '@/store/setting/hook'
import { startTvLanSession } from '@/core/tvLan'
import { debugLog, generateQRCodeBase64, onImeExit, onTVRemoteEvent, setImePassthrough } from '@/utils/nativeModules/utils'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { focusTVTargetByRef, getActiveTVFocusScope, isActiveTVFocusScope, setTVDialogActive } from '@/components/TV/tvFocusManager'
import { registerTVBack } from '@/components/TV/tvBackManager'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { LIST_IDS } from '@/config/constant'
import { tvText } from './labels'
import { createTVTabs, getMusicSubtitle, getSourceName } from './utils'
import type { TVTabPanelProps } from './tvTabShell'
import {
  chunkSonglistRows,
  computeSonglistGridLayout,
  computeSonglistHasMore,
  dedupeSonglistItems,
  formatSonglistCardMeta,
  getSonglistGridNeighbors,
  getSonglistItemKey,
} from './tvSearchSonglistLogic'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
type TVTextInputProps = TextInputProps & {
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
}

const TVTextInput = TextInput as React.ComponentType<TVTextInputProps & { ref?: React.Ref<ComponentRef<typeof TextInput>> }>
const RESULT_ITEM_SIZE = tvSize(78)
const SINGER_ITEM_SIZE = tvSize(88)
const hotWords = ['\u5468\u6770\u4f26', '\u6797\u4fca\u6770', '\u9648\u5955\u8fc5']

const getHandleFromMap = (mapRef: MutableRefObject<FocusRefMap>, key?: string | null) => {
  if (!key) return null
  const node = mapRef.current[key]
  return node ? findNodeHandle(node) : null
}

const searchScopeIds = new Set<string>()
/** 当前栈顶活动屏是否已经是搜索页（供手机远程搜歌决定直接触发还是先跳搜索页） */
export const isTVSearchScreenActive = () => {
  const active = getActiveTVFocusScope()
  return !!active && searchScopeIds.has(active)
}

function TVSearch({
  componentId,
  initialKeyword,
  embedded,
  topTabRef,
  onPrimaryFocusNodeChange,
  onRegisterScrollTop,
  pendingSearchKeyword,
  onPendingSearchKeywordConsumed,
}: TVTabPanelProps & { initialKeyword?: string }) {
  const palette = useTVTheme()
  const musicInfo = usePlayerMusicInfo()
  const userLists = useMyList()
  const searchSystemIme = !!useSettingValue('tv.searchSystemIme')
  const [text, setText] = useState(initialKeyword ?? '')
  const [onlineHotWords, setOnlineHotWords] = useState<string[]>(() => getCachedOnlineHotSearch())
  const [onlineTipState, setOnlineTipState] = useState<{ query: string, list: string[] }>({ query: '', list: [] })
  const [qrImage, setQrImage] = useState('')
  const [qrUrl, setQrUrl] = useState('')
  const [searchHistory, setSearchHistory] = useState<string[]>([])
  const searchHistoryRef = useRef<string[]>([])
  const historyRefs = useRef<FocusRefMap>({})
  const notifiedHistoryNodes = useRef<FocusRefMap>({})
  const clearHistoryFocus = useTVFocusRef()
  const notifiedClearHistoryNodeRef = useRef<FocusNode>(null)
  const focusedHistoryKeyRef = useRef<string | null>(null)
  const firstHotLabelRef = useRef('')
  const prevKeyboardTopUpsRef = useRef<Array<number | undefined>>([])
  const [results, setResults] = useState<LX.Music.MusicInfoOnline[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [pageInfo, setPageInfo] = useState({ page: 0, maxPage: 0, total: 0 })
  const [searchMode, setSearchMode] = useState<'song' | 'singer' | 'songlist'>('song')
  const searchModeRef = useRef<'song' | 'singer' | 'songlist'>('song')
  searchModeRef.current = searchMode
  const [singerResults, setSingerResults] = useState<TVSingerSummary[]>([])
  const singerResultsRef = useRef<TVSingerSummary[]>([])
  singerResultsRef.current = singerResults
  const [singerTotal, setSingerTotal] = useState(0)
  const [singerPage, setSingerPage] = useState(1)
  const [singerHasMore, setSingerHasMore] = useState(false)
  const [singerLoading, setSingerLoading] = useState(false)
  const [singerLoadingMore, setSingerLoadingMore] = useState(false)
  const [singerError, setSingerError] = useState('')
  const [followedSingers, setFollowedSingers] = useState<TVSingerSummary[]>([])
  const singerSearchSeqRef = useRef(0)
  const lastSingerQueryRef = useRef('')
  const activeSingerQueryRef = useRef<{ keyword: string, source: typeof searchMusicState.source }>({ keyword: '', source: 'all' })
  const singerLoadingMoreRef = useRef(false)
  const singerLoadMoreFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSingerLoadMoreTargetRef = useRef<{ index: number, key: string, until: number } | null>(null)
  const [songlistResults, setSonglistResults] = useState<SonglistSearchItem[]>([])
  const songlistResultsRef = useRef<SonglistSearchItem[]>([])
  songlistResultsRef.current = songlistResults
  const [songlistTotal, setSonglistTotal] = useState(0)
  const [songlistPage, setSonglistPage] = useState(1)
  const [songlistHasMore, setSonglistHasMore] = useState(false)
  const [songlistLoading, setSonglistLoading] = useState(false)
  const [songlistLoadingMore, setSonglistLoadingMore] = useState(false)
  const [songlistError, setSonglistError] = useState('')
  const [songlistPanelWidth, setSonglistPanelWidth] = useState(0)
  const songlistPanelWidthRef = useRef(0)
  const songlistSearchSeqRef = useRef(0)
  const lastSonglistQueryRef = useRef('')
  const activeSonglistQueryRef = useRef<{ keyword: string, source: typeof searchMusicState.source }>({ keyword: '', source: 'all' })
  const songlistLoadingMoreRef = useRef(false)
  const songlistActionBusyRef = useRef(false)
  const songlistLoadMoreFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSonglistLoadMoreTargetRef = useRef<{ rowIndex: number, key: string, until: number } | null>(null)
  const sourceOptions = searchMusicState.sources
  const [source, setSource] = useState<typeof searchMusicState.source>(sourceOptions.includes(searchMusicState.source) ? searchMusicState.source : sourceOptions[0])
  const queueFocusRefresh = useTVFocusRefresh()
  const inputBoxFocus = useTVFocusRef()
  const lanSearchFocus = useTVFocusRef()
  const searchButtonFocus = useTVFocusRef()
  const modeSongFocus = useTVFocusRef()
  const modeSingerFocus = useTVFocusRef()
  const modeSonglistFocus = useTVFocusRef()
  const firstResultFocus = useTVFocusRef()
  const firstSingerFocus = useTVFocusRef()
  const firstSonglistFocus = useTVFocusRef()
  const firstKeyboardKeyFocus = useRef<FocusNode>(null)
  // 顶部导航接线契约：内容首行按上直达导航栏（activeTabRef 挂 native handle 后
  // 靠 onActiveTabReady 触发重渲染，nextFocusUp 才有值，否则退化成几何回退）
  const activeTabFocus = useRef<FocusNode>(null)
  const getActiveTabHandle = () => {
    const node = embedded ? topTabRef?.current : activeTabFocus.current
    return node ? findNodeHandle(node) : null
  }
  const primaryFocusCbRef = useRef(onPrimaryFocusNodeChange)
  primaryFocusCbRef.current = onPrimaryFocusNodeChange
  const reportPrimaryFocus = useCallback(() => {
    const node = (
      searchSystemIme
        ? (inputBoxFocus.ref.current ?? searchButtonFocus.ref.current)
        : (firstKeyboardKeyFocus.current ?? searchButtonFocus.ref.current)
    ) as FocusNode
    if (node) primaryFocusCbRef.current?.(node)
  }, [inputBoxFocus.ref, searchButtonFocus.ref, searchSystemIme])
  const loadMoreFocus = useTVFocusRef()
  const singerLoadMoreFocus = useTVFocusRef()
  const songlistLoadMoreFocus = useTVFocusRef()
  const playAllFocus = useTVFocusRef()
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null)
  const imeActiveRef = useRef(false)
  const listRef = useRef<FlatList<LX.Music.MusicInfoOnline>>(null)
  const singerListRef = useRef<FlatList<TVSingerSummary>>(null)
  const songlistListRef = useRef<FlatList<SonglistSearchItem[]>>(null)
  const resultRefs = useRef<FocusRefMap>({})
  const notifiedResultNodes = useRef<FocusRefMap>({})
  const singerRowRefs = useRef<FocusRefMap>({})
  const notifiedSingerRowNodes = useRef<FocusRefMap>({})
  const singerFollowRefs = useRef<FocusRefMap>({})
  const notifiedSingerFollowNodes = useRef<FocusRefMap>({})
  const songlistCardRefs = useRef<FocusRefMap>({})
  const notifiedSonglistCardNodes = useRef<FocusRefMap>({})
  const notifiedSingerLoadMoreNodeRef = useRef<FocusNode>(null)
  const notifiedSonglistLoadMoreNodeRef = useRef<FocusNode>(null)
  const notifiedModeSongNodeRef = useRef<FocusNode>(null)
  const notifiedModeSingerNodeRef = useRef<FocusNode>(null)
  const notifiedModeSonglistNodeRef = useRef<FocusNode>(null)
  const hotRefs = useRef<FocusRefMap>({})
  const notifiedHotNodes = useRef<FocusRefMap>({})
  const mountedRef = useRef(true)
  const tipSeqRef = useRef(0)
  const pendingLoadMoreTargetRef = useRef<{ index: number, key: string, until: number } | null>(null)
  const loadMoreFocusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const qrOpeningRef = useRef(false)
  const qrOpenSeqRef = useRef(0)

  useEffect(() => {
    searchScopeIds.add(componentId)
    return () => { searchScopeIds.delete(componentId) }
  }, [componentId])

  useEffect(() => subscribeFollowedSingers(setFollowedSingers), [])

  // 系统输入法放行回收（多层防死锁：keyboardDidHide / 原生 BACK 退出 / AppState 退后台 / onBlur / onSubmitEditing / 离屏 / 卸载或关开关）
  const releaseImePassthrough = useCallback(() => {
    const wasActive = imeActiveRef.current
    imeActiveRef.current = false
    setImePassthrough(false)
    if (wasActive) debugLog('搜索: 释放系统输入法按键放行')
  }, [])

  const activateSystemIme = useCallback(() => {
    if (!searchSystemIme) return
    imeActiveRef.current = true
    // 始终无条件同步原生侧（防止 Activity.onStop 复位原生标志后 JS 侧引用陈旧而跳过设置）
    setImePassthrough(true)
    debugLog('搜索: 开启系统输入法按键放行')
    if (inputRef.current?.isFocused?.()) {
      // RN TextInputState.focusTextInput 对已聚焦实例是 no-op：先 blur 再下一帧 focus 重新唤起软键盘
      inputRef.current.blur()
      requestAnimationFrame(() => {
        if (mountedRef.current && imeActiveRef.current) inputRef.current?.focus()
      })
      return
    }
    inputRef.current?.focus()
  }, [searchSystemIme])

  // 手机扫码输歌名二维码弹层（复用全局单例局域网服务）
  const handleCloseQr = useCallback(() => {
    qrOpenSeqRef.current += 1
    qrOpeningRef.current = false
    setQrImage('')
    setQrUrl('')
  }, [])

  useEffect(() => {
    mountedRef.current = true
    requestAnimationFrame(reportPrimaryFocus)
    const primaryTimer = setTimeout(reportPrimaryFocus, 200)
    return () => {
      mountedRef.current = false
      clearTimeout(primaryTimer)
      primaryFocusCbRef.current?.(null)
      qrOpenSeqRef.current += 1
      qrOpeningRef.current = false
      releaseImePassthrough()
      if (loadMoreFocusTimerRef.current) clearTimeout(loadMoreFocusTimerRef.current)
      if (singerLoadMoreFocusTimerRef.current) clearTimeout(singerLoadMoreFocusTimerRef.current)
      if (songlistLoadMoreFocusTimerRef.current) clearTimeout(songlistLoadMoreFocusTimerRef.current)
    }
  }, [releaseImePassthrough, reportPrimaryFocus])

  useEffect(() => {
    if (!onRegisterScrollTop) return
    onRegisterScrollTop(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: true })
      singerListRef.current?.scrollToOffset({ offset: 0, animated: true })
      songlistListRef.current?.scrollToOffset({ offset: 0, animated: true })
    })
    return () => { onRegisterScrollTop(null) }
  }, [onRegisterScrollTop])

  useEffect(() => {
    if (!searchSystemIme) {
      releaseImePassthrough()
      return
    }
    // 开关在搜索页栈内被动态开启后，立即刷新一次焦点句柄，使 inputBoxHandle 生效
    queueFocusRefresh()
    const kbSub = Keyboard.addListener('keyboardDidHide', () => {
      releaseImePassthrough()
      inputRef.current?.blur()
    })
    const appSub = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        releaseImePassthrough()
        inputRef.current?.blur()
      }
    })
    const offImeExit = onImeExit(() => {
      releaseImePassthrough()
      inputRef.current?.blur()
    })
    return () => {
      kbSub.remove()
      appSub.remove()
      offImeExit()
    }
  }, [queueFocusRefresh, releaseImePassthrough, searchSystemIme])

  const handleDisappear = useCallback(() => {
    releaseImePassthrough()
    inputRef.current?.blur()
    handleCloseQr()
  }, [handleCloseQr, releaseImePassthrough])
  useNavigationComponentDidDisappear(componentId, handleDisappear)

  const handleOpenLanSearch = useCallback(async() => {
    if (qrOpeningRef.current) return
    releaseImePassthrough()
    inputRef.current?.blur()
    qrOpeningRef.current = true
    const seq = ++qrOpenSeqRef.current
    try {
      const session = await startTvLanSession()
      const searchQrUrl = `${session.url}#search`
      const qr = await generateQRCodeBase64(searchQrUrl, 560)
      if (!mountedRef.current || seq !== qrOpenSeqRef.current || !isActiveTVFocusScope(componentId)) return
      setQrUrl(searchQrUrl)
      setQrImage(qr)
    } catch (err: unknown) {
      if (!mountedRef.current || seq !== qrOpenSeqRef.current || !isActiveTVFocusScope(componentId)) return
      const detail = err instanceof Error ? err.message : ''
      showTVDialog({
        title: tvText.lanStartFailed,
        message: detail ? `${tvText.lanStartFailed}：${detail}` : tvText.lanStartFailed,
        buttons: [{ label: tvText.knowIt, tone: 'primary' }],
      })
    } finally {
      if (seq === qrOpenSeqRef.current) qrOpeningRef.current = false
    }
  }, [componentId, releaseImePassthrough])

  useEffect(() => {
    if (!qrImage) return
    setTVDialogActive(true)
    const openedAt = Date.now()
    let selectDownOnQr = false
    const unsub = onTVRemoteEvent(({ eventType, eventKeyAction, repeatCount }) => {
      if (eventType !== 'select' || repeatCount > 0) return
      if (!isActiveTVFocusScope(componentId)) return
      if (eventKeyAction === 0) {
        selectDownOnQr = !isTVDialogVisible() && Date.now() - openedAt > 400
        return
      }
      if (eventKeyAction === 1 && selectDownOnQr) {
        selectDownOnQr = false
        if (!isTVDialogVisible()) handleCloseQr()
      }
    })
    const unregisterBack = registerTVBack({
      z: 200,
      componentId,
      handler: () => {
        if (isTVDialogVisible()) return false
        handleCloseQr()
        return true
      },
    })
    return () => {
      setTVDialogActive(false)
      unsub()
      unregisterBack()
    }
  }, [componentId, handleCloseQr, qrImage])
  const getHistoryHandle = (id?: string | null) => getHandleFromMap(historyRefs, id)
  const bindHistoryRef = (id: string) => (node: FocusNode) => {
    historyRefs.current[id] = node
    // 不可在 !node 时清除 notifiedHistoryNodes：内联 ref 回调在每次 commit 都会先传 null 再传同节点，
    // 清掉缓存会造成每帧触发 queueFocusRefresh 的 60FPS 死循环（见 TVSearchKeyboard.tsx 注释）
    if (!node) return
    if (notifiedHistoryNodes.current[id] !== node) {
      notifiedHistoryNodes.current[id] = node
      queueFocusRefresh()
    }
  }
  const bindClearHistoryRef = useCallback((node: FocusNode) => {
    clearHistoryFocus.ref.current = node as any
    if (!node) return
    if (notifiedClearHistoryNodeRef.current !== node) {
      notifiedClearHistoryNodeRef.current = node
      queueFocusRefresh()
    }
  }, [clearHistoryFocus.ref, queueFocusRefresh])

  const focusFallbackAfterHistoryClear = useCallback(() => {
    requestAnimationFrame(() => {
      if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
      const hotNode = firstHotLabelRef.current ? hotRefs.current[firstHotLabelRef.current] : null
      void focusTVTargetByRef(hotNode ?? firstKeyboardKeyFocus.current ?? (searchButtonFocus.ref.current as FocusNode))
      queueFocusRefresh()
    })
  }, [componentId, queueFocusRefresh, searchButtonFocus.ref])

  // 搜索历史：加载、双向同步（手机扫码远程清空/搜索实时更新，且处理远程清空导致的焦点悬空）
  useEffect(() => {
    let alive = true
    void loadTVSearchHistory().then(saved => {
      if (!alive) return
      searchHistoryRef.current = saved
      setSearchHistory(saved)
    })
    const onHistoryUpdated = (next: string[]) => {
      if (!mountedRef.current) return
      const hadHistory = searchHistoryRef.current.length > 0
      searchHistoryRef.current = next
      setSearchHistory(next)
      const activeHistKey = focusedHistoryKeyRef.current
      if (hadHistory && next.length === 0) {
        if (activeHistKey && isActiveTVFocusScope(componentId)) {
          focusedHistoryKeyRef.current = null
          focusFallbackAfterHistoryClear()
        } else {
          queueFocusRefresh()
        }
      } else if (activeHistKey && activeHistKey !== '__clear__' && !next.includes(activeHistKey)) {
        focusedHistoryKeyRef.current = null
        if (isActiveTVFocusScope(componentId)) {
          requestAnimationFrame(() => {
            if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
            void focusTVTargetByRef(historyRefs.current[next[0]] ?? (clearHistoryFocus.ref.current as FocusNode))
            queueFocusRefresh()
          })
        }
      }
    }
    global.app_event.on('tvSearchHistoryUpdated', onHistoryUpdated)
    return () => {
      alive = false
      global.app_event.off('tvSearchHistoryUpdated', onHistoryUpdated)
    }
  }, [clearHistoryFocus.ref, componentId, focusFallbackAfterHistoryClear, queueFocusRefresh])

  // 联网实时热搜（会话级缓存，静默容错不影响首屏与离线使用）
  useEffect(() => {
    let alive = true
    void getOnlineHotSearch().then(words => {
      if (alive && words.length) setOnlineHotWords(words)
    })
    return () => { alive = false }
  }, [])

  // 本地秒出 + 联网 240ms 防抖搜索联想（支持首字母/全拼/中文，请求序号守卫防旧响应覆盖）
  useEffect(() => {
    const query = text.trim()
    const key = query.toLowerCase()
    const seq = ++tipSeqRef.current
    if (!query) {
      cancelOnlineTipSearch()
      setOnlineTipState(prev => (prev.query ? { query: '', list: [] } : prev))
      return
    }
    const cached = getCachedOnlineTipSearch(query)
    if (cached) {
      cancelOnlineTipSearch()
      setOnlineTipState({ query: key, list: cached })
      return
    }
    const timer = setTimeout(() => {
      void getOnlineTipSearch(query).then(list => {
        if (!mountedRef.current || seq !== tipSeqRef.current) return
        setOnlineTipState({ query: key, list })
      })
    }, 240)
    return () => {
      clearTimeout(timer)
      cancelOnlineTipSearch()
    }
  }, [text])

  const recordSearch = useCallback((keyword: string) => {
    const k = keyword.trim()
    if (!k) return
    void recordTVSearchHistory(k)
  }, [])

  // 历史管理（09-20 需求）：长按单条删除、一键清空（清空或删光后主动把焦点迁回热搜/键盘，防止焦点悬空）
  const removeHistory = useCallback((keyword: string) => {
    void removeTVSearchHistory(keyword).then(next => {
      if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
      if (next.length === 0) {
        focusFallbackAfterHistoryClear()
      } else {
        requestAnimationFrame(() => {
          if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
          void focusTVTargetByRef(historyRefs.current[next[0]] ?? (clearHistoryFocus.ref.current as FocusNode))
          queueFocusRefresh()
        })
      }
    })
  }, [clearHistoryFocus.ref, componentId, focusFallbackAfterHistoryClear, queueFocusRefresh])

  const clearHistory = useCallback(() => {
    void clearTVSearchHistory().then(() => {
      if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
      focusFallbackAfterHistoryClear()
    })
  }, [componentId, focusFallbackAfterHistoryClear])
  const sourceRefs = useRef<FocusRefMap>({})

  const sourceTabs = useMemo(() => {
    const all = sourceOptions.filter(s => s === 'all')
    const others = sourceOptions.filter(s => s !== 'all')
    return [...all, ...others].map(s => ({ id: s, label: getSourceName(s) ?? s }))
  }, [sourceOptions])
  const getSourceHandle = (id?: string | null) => getHandleFromMap(sourceRefs, id)
  const bindSourceRef = (id: string) => (node: FocusNode) => { sourceRefs.current[id] = node }

  const handleSourceChange = (newSource: typeof source) => {
    if (newSource === source) return
    setSource(newSource)
    if (text.trim()) {
      void handleSearch(1, undefined, newSource)
    }
  }

  useTVNavigationBack(embedded ? undefined : componentId)
  useTVRemoteActions({
    playPause: () => { if (musicInfo.id) pushTVPlayerScreen(componentId) },
  }, componentId, { enabled: !embedded })

  const getInputHandle = () => inputRef.current ? findNodeHandle(inputRef.current) : null
  const getKeyboardHandle = () => firstKeyboardKeyFocus.current ? findNodeHandle(firstKeyboardKeyFocus.current) : null
  const getHotHandle = (id?: string | null) => getHandleFromMap(hotRefs, id)
  const getResultHandle = (key?: string | null) => getHandleFromMap(resultRefs, key)
  const getResultKey = useCallback((item: LX.Music.MusicInfoOnline) => `${item.source}_${item.id}`, [])
  const getSingerKey = useCallback((item: TVSingerSummary) => `${item.source}_${item.id}`, [])
  const getSonglistKey = useCallback((item: SonglistSearchItem) => getSonglistItemKey(item), [])
  const getSingerRowHandle = (key?: string | null) => getHandleFromMap(singerRowRefs, key)
  const getSingerFollowHandle = (key?: string | null) => getHandleFromMap(singerFollowRefs, key)
  const getSonglistCardHandle = (key?: string | null) => getHandleFromMap(songlistCardRefs, key)
  const bindHotRef = (id: string) => (node: FocusNode) => {
    hotRefs.current[id] = node
    // 不可在 !node 时清 notifiedHotNodes，避免内联 ref 回调在每次 commit 先 null 后同节点触发 60FPS 死循环
    if (!node) return
    if (notifiedHotNodes.current[id] !== node) {
      notifiedHotNodes.current[id] = node
      queueFocusRefresh()
    }
  }
  const bindResultRef = (key: string, syncFirstResult = false) => (node: FocusNode) => {
    resultRefs.current[key] = node
    if (!node) return
    const needSyncFirst = syncFirstResult && firstResultFocus.ref.current !== node
    if (needSyncFirst) firstResultFocus.ref.current = node as any
    const freshNode = notifiedResultNodes.current[key] !== node
    if (freshNode) notifiedResultNodes.current[key] = node
    if (freshNode || needSyncFirst) queueFocusRefresh()
  }
  const bindSingerRowRef = (key: string, syncFirst = false) => (node: FocusNode) => {
    singerRowRefs.current[key] = node
    if (!node) return
    const needSyncFirst = syncFirst && firstSingerFocus.ref.current !== node
    if (needSyncFirst) firstSingerFocus.ref.current = node as any
    const freshNode = notifiedSingerRowNodes.current[key] !== node
    if (freshNode) notifiedSingerRowNodes.current[key] = node
    if (freshNode || needSyncFirst) queueFocusRefresh()
  }
  const bindSingerFollowRef = (key: string) => (node: FocusNode) => {
    singerFollowRefs.current[key] = node
    if (!node) return
    if (notifiedSingerFollowNodes.current[key] !== node) {
      notifiedSingerFollowNodes.current[key] = node
      queueFocusRefresh()
    }
  }
  const bindSingerLoadMoreRef = useCallback((node: FocusNode) => {
    singerLoadMoreFocus.ref.current = node as any
    if (node && notifiedSingerLoadMoreNodeRef.current !== node) {
      notifiedSingerLoadMoreNodeRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, singerLoadMoreFocus.ref])
  const bindModeSongRef = useCallback((node: FocusNode) => {
    modeSongFocus.ref.current = node as any
    if (node && notifiedModeSongNodeRef.current !== node) {
      notifiedModeSongNodeRef.current = node
      queueFocusRefresh()
    }
  }, [modeSongFocus.ref, queueFocusRefresh])
  const bindModeSingerRef = useCallback((node: FocusNode) => {
    modeSingerFocus.ref.current = node as any
    if (node && notifiedModeSingerNodeRef.current !== node) {
      notifiedModeSingerNodeRef.current = node
      queueFocusRefresh()
    }
  }, [modeSingerFocus.ref, queueFocusRefresh])
  const bindModeSonglistRef = useCallback((node: FocusNode) => {
    modeSonglistFocus.ref.current = node as any
    if (node && notifiedModeSonglistNodeRef.current !== node) {
      notifiedModeSonglistNodeRef.current = node
      queueFocusRefresh()
    }
  }, [modeSonglistFocus.ref, queueFocusRefresh])
  const bindSonglistCardRef = (key: string, syncFirst = false) => (node: FocusNode) => {
    songlistCardRefs.current[key] = node
    if (!node) return
    const needSyncFirst = syncFirst && firstSonglistFocus.ref.current !== node
    if (needSyncFirst) firstSonglistFocus.ref.current = node as any
    const freshNode = notifiedSonglistCardNodes.current[key] !== node
    if (freshNode) notifiedSonglistCardNodes.current[key] = node
    if (freshNode || needSyncFirst) queueFocusRefresh()
  }
  const bindSonglistLoadMoreRef = useCallback((node: FocusNode) => {
    songlistLoadMoreFocus.ref.current = node as any
    if (node && notifiedSonglistLoadMoreNodeRef.current !== node) {
      notifiedSonglistLoadMoreNodeRef.current = node
      queueFocusRefresh()
    }
  }, [queueFocusRefresh, songlistLoadMoreFocus.ref])

  const songlistGridLayout = useMemo(
    () => computeSonglistGridLayout(songlistPanelWidth, tvSize),
    [songlistPanelWidth],
  )
  const songlistGridLayoutRef = useRef(songlistGridLayout)
  songlistGridLayoutRef.current = songlistGridLayout
  const songlistRows = useMemo(
    () => chunkSonglistRows(songlistResults, songlistGridLayout.columns),
    [songlistGridLayout.columns, songlistResults],
  )
  const handleSonglistContainerLayout = useCallback((event: { nativeEvent: { layout: { width: number } } }) => {
    const nextWidth = Math.floor(event.nativeEvent.layout.width)
    if (nextWidth > 0 && Math.abs(nextWidth - songlistPanelWidthRef.current) >= 4) {
      songlistPanelWidthRef.current = nextWidth
      setSonglistPanelWidth(nextWidth)
      requestAnimationFrame(() => { queueFocusRefresh() })
    }
  }, [queueFocusRefresh])

  const syncPageInfo = useCallback((targetSource: typeof source) => {
    const listInfo = searchMusicState.listInfos[targetSource]
    if (!listInfo) return
    setPageInfo({ page: listInfo.page, maxPage: listInfo.maxPage, total: listInfo.total })
  }, [])

  useEffect(() => {
    const listInfo = searchMusicState.listInfos[source]
    syncPageInfo(source)
    const keyword = text.trim()
    if (!keyword) {
      singerSearchSeqRef.current += 1
      singerLoadingMoreRef.current = false
      lastSingerQueryRef.current = ''
      activeSingerQueryRef.current = { keyword: '', source }
      pendingSingerLoadMoreTargetRef.current = null
      setSingerResults([])
      setSingerTotal(0)
      setSingerPage(1)
      setSingerHasMore(false)
      setSingerError('')
      setSingerLoading(false)
      setSingerLoadingMore(false)
      songlistSearchSeqRef.current += 1
      songlistLoadingMoreRef.current = false
      lastSonglistQueryRef.current = ''
      activeSonglistQueryRef.current = { keyword: '', source }
      pendingSonglistLoadMoreTargetRef.current = null
      setSonglistResults([])
      setSonglistTotal(0)
      setSonglistPage(1)
      setSonglistHasMore(false)
      setSonglistError('')
      setSonglistLoading(false)
      setSonglistLoadingMore(false)
    }
    if (!listInfo) return
    const expectedKey = keyword ? `${listInfo.page || 1}__${keyword}` : ''
    // 复制快照：listInfo.list 是 store 里的活引用，直接进 state 违反本项目铁律
    // （上游一旦改为原地变更，setResults(同引用) 会被 Object.is 短路不刷新）
    setResults(listInfo.key === expectedKey ? [...listInfo.list] : [])
  }, [source, text, syncPageInfo])

  const runSingerSearch = useCallback(async(
    keyword: string,
    activeSource: typeof source,
    targetPage = 1,
    focusFirst = false,
  ) => {
    const cleaned = keyword.trim()
    if (!cleaned) {
      singerSearchSeqRef.current += 1
      singerLoadingMoreRef.current = false
      lastSingerQueryRef.current = ''
      activeSingerQueryRef.current = { keyword: '', source: activeSource }
      pendingSingerLoadMoreTargetRef.current = null
      setSingerResults([])
      setSingerTotal(0)
      setSingerPage(1)
      setSingerHasMore(false)
      setSingerError('')
      setSingerLoading(false)
      setSingerLoadingMore(false)
      return
    }
    if (targetPage > 1 && singerLoadingMoreRef.current) return
    const seq = ++singerSearchSeqRef.current
    if (targetPage === 1) {
      singerLoadingMoreRef.current = false
      lastSingerQueryRef.current = `${activeSource}__${cleaned}`
      activeSingerQueryRef.current = { keyword: cleaned, source: activeSource }
      pendingSingerLoadMoreTargetRef.current = null
      setSingerLoading(true)
      setSingerLoadingMore(false)
      setSingerError('')
      setSingerPage(1)
      setSingerHasMore(false)
    } else {
      singerLoadingMoreRef.current = true
      setSingerLoadingMore(true)
    }
    try {
      const res = await searchTVSingers(cleaned, { source: activeSource, page: targetPage, limit: 24 })
      if (!mountedRef.current || seq !== singerSearchSeqRef.current) return
      if (targetPage === 1) {
        setSingerResults(res.list)
        setSingerTotal(res.total)
        setSingerPage(1)
        setSingerHasMore(res.hasMore)
        if (focusFirst && res.list.length > 0 && searchModeRef.current === 'singer') {
          requestAnimationFrame(() => {
            singerListRef.current?.scrollToOffset({ offset: 0, animated: false })
            void focusTVTargetByRef(firstSingerFocus.ref.current)
          })
        }
      } else {
        const prevList = singerResultsRef.current
        const prevCount = prevList.length
        const seenIds = new Set(prevList.map(item => `${item.source}_${item.id}`))
        const seenNames = new Set(prevList.map(item => item.name.trim().toLowerCase().replace(/\s+/g, ' ')))
        const fresh = res.list.filter(item => {
          const idKey = `${item.source}_${item.id}`
          const nameKey = item.name.trim().toLowerCase().replace(/\s+/g, ' ')
          if (seenIds.has(idKey) || (nameKey && seenNames.has(nameKey))) return false
          seenIds.add(idKey)
          if (nameKey) seenNames.add(nameKey)
          return true
        })
        if (fresh.length) setSingerResults(prev => [...prev, ...fresh])
        setSingerTotal(Math.max(res.total, prevCount + fresh.length))
        setSingerPage(targetPage)
        const nextHasMore = fresh.length > 0 && res.hasMore
        setSingerHasMore(nextHasMore)

        // 歌手翻页回焦：追加新歌手后聚焦新批次首条；无新增且底部按钮卸载时回焦末条防悬空
        const firstNewKey = fresh.length > 0 ? getSingerKey(fresh[0]) : null
        const fallbackLastKey = !nextHasMore && prevList.length > 0 ? getSingerKey(prevList[prevList.length - 1]) : null
        const focusTargetKey = firstNewKey ?? fallbackLastKey
        if (focusTargetKey && searchModeRef.current === 'singer') {
          const targetIndex = firstNewKey ? prevCount : Math.max(0, prevList.length - 1)
          pendingSingerLoadMoreTargetRef.current = { index: targetIndex, key: focusTargetKey, until: Date.now() + 2500 }
          const targetOffset = Math.max(0, targetIndex * SINGER_ITEM_SIZE - SINGER_ITEM_SIZE)
          if (singerLoadMoreFocusTimerRef.current) clearTimeout(singerLoadMoreFocusTimerRef.current)
          requestAnimationFrame(() => {
            if (!mountedRef.current || pendingSingerLoadMoreTargetRef.current?.key !== focusTargetKey) return
            singerListRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
            let tries = 0
            const tryFocusSinger = async() => {
              if (!mountedRef.current || pendingSingerLoadMoreTargetRef.current?.key !== focusTargetKey) return
              const node = singerRowRefs.current[focusTargetKey]
              if (node) {
                singerListRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
                const focused = await focusTVTargetByRef(node)
                if (!mountedRef.current || pendingSingerLoadMoreTargetRef.current?.key !== focusTargetKey) return
                if (focused) {
                  pendingSingerLoadMoreTargetRef.current = null
                  queueFocusRefresh()
                  return
                }
              } else if (tries === 2 || tries === 6) {
                singerListRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
              }
              if (++tries > 20) {
                if (pendingSingerLoadMoreTargetRef.current?.key === focusTargetKey) pendingSingerLoadMoreTargetRef.current = null
                return
              }
              singerLoadMoreFocusTimerRef.current = setTimeout(() => { void tryFocusSinger() }, 55)
            }
            void tryFocusSinger()
          })
        }
      }
    } catch (err: unknown) {
      if (!mountedRef.current || seq !== singerSearchSeqRef.current) return
      if (targetPage === 1) {
        lastSingerQueryRef.current = ''
        setSingerResults([])
        setSingerTotal(0)
        setSingerHasMore(false)
      }
      setSingerError(err instanceof Error ? err.message : tvText.loadFailed)
    } finally {
      if (seq === singerSearchSeqRef.current) {
        singerLoadingMoreRef.current = false
        if (mountedRef.current) {
          if (targetPage > 1) setSingerLoadingMore(false)
          else setSingerLoading(false)
        }
      }
    }
  }, [firstSingerFocus.ref, getSingerKey, queueFocusRefresh])

  const runSonglistSearch = useCallback(async(
    keyword: string,
    activeSource: typeof source,
    targetPage = 1,
    focusFirst = false,
  ) => {
    const cleaned = keyword.trim()
    if (!cleaned) {
      songlistSearchSeqRef.current += 1
      songlistLoadingMoreRef.current = false
      lastSonglistQueryRef.current = ''
      activeSonglistQueryRef.current = { keyword: '', source: activeSource }
      pendingSonglistLoadMoreTargetRef.current = null
      setSonglistResults([])
      setSonglistTotal(0)
      setSonglistPage(1)
      setSonglistHasMore(false)
      setSonglistError('')
      setSonglistLoading(false)
      setSonglistLoadingMore(false)
      return
    }
    if (targetPage > 1 && songlistLoadingMoreRef.current) return
    const resolvedSource: SonglistSearchSource = searchSonglistState.sources.includes(activeSource as SonglistSearchSource)
      ? (activeSource as SonglistSearchSource)
      : 'all'
    const seq = ++songlistSearchSeqRef.current
    if (targetPage === 1) {
      songlistLoadingMoreRef.current = false
      lastSonglistQueryRef.current = `${activeSource}__${cleaned}`
      activeSonglistQueryRef.current = { keyword: cleaned, source: activeSource }
      pendingSonglistLoadMoreTargetRef.current = null
      setSonglistLoading(true)
      setSonglistLoadingMore(false)
      setSonglistError('')
      setSonglistPage(1)
      setSonglistHasMore(false)
    } else {
      songlistLoadingMoreRef.current = true
      setSonglistLoadingMore(true)
    }
    try {
      const rawList = await searchSonglists(cleaned, targetPage, resolvedSource)
      if (!mountedRef.current || seq !== songlistSearchSeqRef.current) return
      const info = searchSonglistState.listInfos[resolvedSource]
      const total = info?.total ?? 0
      const limit = info?.limit ?? 15
      if (targetPage === 1) {
        const nextList = dedupeSonglistItems(rawList)
        setSonglistResults(nextList)
        setSonglistTotal(Math.max(total, nextList.length))
        setSonglistPage(1)
        setSonglistHasMore(computeSonglistHasMore({
          source: resolvedSource,
          page: 1,
          total,
          limit,
          maxPages: searchSonglistState.maxPages,
          lastAddedCount: nextList.length,
        }))
        if (focusFirst && nextList.length > 0 && searchModeRef.current === 'songlist') {
          requestAnimationFrame(() => {
            songlistListRef.current?.scrollToOffset({ offset: 0, animated: false })
            void focusTVTargetByRef(firstSonglistFocus.ref.current)
          })
        }
      } else {
        const prevList = songlistResultsRef.current
        const prevCount = prevList.length
        const existingKeys = new Set(prevList.map(getSonglistKey))
        const fresh = dedupeSonglistItems(rawList, existingKeys)
        if (fresh.length) setSonglistResults(prev => [...prev, ...fresh])
        setSonglistTotal(Math.max(total, prevCount + fresh.length))
        setSonglistPage(targetPage)
        const nextHasMore = computeSonglistHasMore({
          source: resolvedSource,
          page: targetPage,
          total,
          limit,
          maxPages: searchSonglistState.maxPages,
          lastAddedCount: fresh.length,
        })
        setSonglistHasMore(nextHasMore)

        // 歌单翻页回焦：追加新歌单后聚焦新批次首张海报；无新增且加载更多卸载时回焦末张防悬空
        const firstNewKey = fresh.length > 0 ? getSonglistKey(fresh[0]) : null
        const fallbackLastKey = !nextHasMore && prevList.length > 0 ? getSonglistKey(prevList[prevList.length - 1]) : null
        const focusTargetKey = firstNewKey ?? fallbackLastKey
        if (focusTargetKey && searchModeRef.current === 'songlist') {
          const layout = songlistGridLayoutRef.current
          const targetIndex = firstNewKey ? prevCount : Math.max(0, prevList.length - 1)
          const targetRowIndex = Math.floor(targetIndex / layout.columns)
          pendingSonglistLoadMoreTargetRef.current = { rowIndex: targetRowIndex, key: focusTargetKey, until: Date.now() + 2500 }
          const targetOffset = targetRowIndex <= 1 ? 0 : (targetRowIndex - 1) * layout.rowStride
          if (songlistLoadMoreFocusTimerRef.current) clearTimeout(songlistLoadMoreFocusTimerRef.current)
          requestAnimationFrame(() => {
            if (!mountedRef.current || pendingSonglistLoadMoreTargetRef.current?.key !== focusTargetKey) return
            songlistListRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
            let tries = 0
            const tryFocusSonglist = async() => {
              if (!mountedRef.current || pendingSonglistLoadMoreTargetRef.current?.key !== focusTargetKey) return
              const node = songlistCardRefs.current[focusTargetKey]
              if (node) {
                songlistListRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
                const focused = await focusTVTargetByRef(node)
                if (!mountedRef.current || pendingSonglistLoadMoreTargetRef.current?.key !== focusTargetKey) return
                if (focused) {
                  pendingSonglistLoadMoreTargetRef.current = null
                  queueFocusRefresh()
                  return
                }
              } else if (tries === 2 || tries === 6) {
                songlistListRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
              }
              if (++tries > 20) {
                if (pendingSonglistLoadMoreTargetRef.current?.key === focusTargetKey) pendingSonglistLoadMoreTargetRef.current = null
                return
              }
              songlistLoadMoreFocusTimerRef.current = setTimeout(() => { void tryFocusSonglist() }, 55)
            }
            void tryFocusSonglist()
          })
        }
      }
    } catch (err: unknown) {
      if (!mountedRef.current || seq !== songlistSearchSeqRef.current) return
      if (targetPage === 1) {
        lastSonglistQueryRef.current = ''
        setSonglistResults([])
        setSonglistTotal(0)
        setSonglistHasMore(false)
      }
      setSonglistError(err instanceof Error ? err.message : tvText.loadFailed)
    } finally {
      if (seq === songlistSearchSeqRef.current) {
        songlistLoadingMoreRef.current = false
        if (mountedRef.current) {
          if (targetPage > 1) setSonglistLoadingMore(false)
          else setSonglistLoading(false)
        }
      }
    }
  }, [firstSonglistFocus.ref, getSonglistKey, queueFocusRefresh])

  // 搜索请求序号守卫：上游对「已被新搜索取代」的请求返回空数组，
  // 慢的旧请求晚到会把新关键词的结果整表清掉（搜 A 慢、改搜 B 先回时必现）
  const searchSeqRef = useRef(0)
  const handleSearch = async(targetPage = 1, keywordOverride?: string, sourceOverride?: typeof source) => {
    releaseImePassthrough()
    inputRef.current?.blur()
    let keyword = (keywordOverride ?? text).trim()
    if (keywordOverride == null && /^[a-zA-Z]+$/.test(keyword)) {
      const exact = matchExactPinyin(keyword)
      if (exact) keyword = exact.keyword
    }
    if (!keyword) {
      searchSeqRef.current += 1
      singerSearchSeqRef.current += 1
      songlistSearchSeqRef.current += 1
      lastSingerQueryRef.current = ''
      lastSonglistQueryRef.current = ''
      setResults([])
      setError('')
      setPageInfo({ page: 0, maxPage: 0, total: 0 })
      setSingerResults([])
      setSingerTotal(0)
      setSingerPage(1)
      setSingerHasMore(false)
      setSingerError('')
      setSonglistResults([])
      setSonglistTotal(0)
      setSonglistPage(1)
      setSonglistHasMore(false)
      setSonglistError('')
      // 序号已作废在途请求的 finally（那里的复位被 seq 守卫挡住），这里必须自己复位，
      // 否则「搜索中」永久卡住、加载更多被 loadingMore 挡死
      setLoading(false)
      setLoadingMore(false)
      setSingerLoading(false)
      setSingerLoadingMore(false)
      setSonglistLoading(false)
      setSonglistLoadingMore(false)
      return
    }
    if (keyword !== text.trim()) setText(keyword)
    recordSearch(keyword)
    const activeSource = sourceOverride ?? source
    // 首页搜索时同步并行检索歌手与歌单：无论停在哪个模式 Tab，切换即刻秒出且角标实时更新
    if (targetPage === 1) {
      void runSingerSearch(keyword, activeSource, 1, searchModeRef.current === 'singer')
      void runSonglistSearch(keyword, activeSource, 1, searchModeRef.current === 'songlist')
    }
    const seq = ++searchSeqRef.current
    const prevCount = targetPage > 1 ? results.length : 0
    if (targetPage > 1) {
      setLoadingMore(true)
    } else {
      setLoading(true)
      setLoadingMore(false)
    }
    setError('')
    try {
      const list = await search(keyword, targetPage, activeSource)
      if (!mountedRef.current || seq !== searchSeqRef.current) return // 过期响应：已有更新的搜索在途/已完成，丢弃
      const nextList = [...list]
      const firstNewKey = targetPage > 1 && nextList.length > prevCount ? getResultKey(nextList[prevCount]) : null
      if (firstNewKey) {
        pendingLoadMoreTargetRef.current = { index: prevCount, key: firstNewKey, until: Date.now() + 2500 }
      }
      setResults(nextList)
      syncPageInfo(activeSource)
      if (targetPage === 1) {
        pendingLoadMoreTargetRef.current = null
        if (searchModeRef.current === 'song') {
          requestAnimationFrame(() => {
            listRef.current?.scrollToOffset({ offset: 0, animated: false })
            // 焦点引擎已改为「preferred 不抢仍挂载的活动焦点」，搜索成功后把焦点
            // 显式移到第一条结果（对齐此前「出结果自动跳结果区」的习惯）
            void focusTVTargetByRef(firstResultFocus.ref.current)
          })
        }
      } else if (firstNewKey) {
        const targetOffset = Math.max(0, prevCount * RESULT_ITEM_SIZE - RESULT_ITEM_SIZE)
        if (loadMoreFocusTimerRef.current) clearTimeout(loadMoreFocusTimerRef.current)
        requestAnimationFrame(() => {
          if (!mountedRef.current || pendingLoadMoreTargetRef.current?.key !== firstNewKey) return
          listRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
          let tries = 0
          const tryFocusNewRow = async() => {
            if (!mountedRef.current || pendingLoadMoreTargetRef.current?.key !== firstNewKey) return
            const node = resultRefs.current[firstNewKey]
            if (node) {
              listRef.current?.scrollToOffset({ offset: targetOffset, animated: false })
              const focused = await focusTVTargetByRef(node)
              if (!mountedRef.current || pendingLoadMoreTargetRef.current?.key !== firstNewKey) return
              if (focused) {
                pendingLoadMoreTargetRef.current = null
                queueFocusRefresh()
                return
              }
            } else if (tries === 2 || tries === 6) {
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
    } catch (err: unknown) {
      if (!mountedRef.current || seq !== searchSeqRef.current) return
      if (targetPage === 1) setResults([])
      setError(err instanceof Error ? err.message : tvText.loadFailed)
    } finally {
      if (mountedRef.current && seq === searchSeqRef.current) {
        if (targetPage > 1) setLoadingMore(false)
        else setLoading(false)
      }
    }
  }

  // 单击歌曲：追加到播放列表末尾（已在列表则直接跳播该首），不覆盖已有歌曲
  // 注：不用 addListMusics（对 TEMP 列表是替换语义），用「读列表→合并→setTempList」保证追加
  const handleOpenPlayer = async(targetMusicInfo: LX.Music.MusicInfoOnline) => {
    const currentList = await getListMusics(LIST_IDS.TEMP)
    let playIndex = currentList.findIndex(m => m.id === targetMusicInfo.id)
    if (playIndex < 0) {
      await setTempList(`append_single__${targetMusicInfo.id}`, [...currentList, targetMusicInfo] as LX.Music.MusicInfoOnline[])
      playIndex = currentList.length
    }
    await playList(LIST_IDS.TEMP, playIndex)
    pushTVPlayerScreen(componentId)
  }

  // 播放全部：把搜索结果里还没有的歌追加进播放列表，从第一首结果开始播
  const handlePlayAll = async() => {
    if (!results.length) return
    const currentList = await getListMusics(LIST_IDS.TEMP)
    const currentIds = new Set(currentList.map(m => m.id))
    const missing = results.filter(m => !currentIds.has(m.id))
    let playIndex = currentList.findIndex(m => m.id === results[0].id)
    if (missing.length) {
      await setTempList(`append_all__${Date.now()}`, [...currentList, ...missing] as LX.Music.MusicInfoOnline[])
      if (playIndex < 0) playIndex = currentList.length
    }
    if (playIndex < 0) playIndex = 0
    await playList(LIST_IDS.TEMP, playIndex)
    pushTVPlayerScreen(componentId)
  }

  const handleOpenSearchSongMenu = (item: LX.Music.MusicInfoOnline) => {
    const primarySinger = extractPrimarySingerName(item.singer)
    const buttons: TVDialogButtonConfig[] = [
      {
        label: '❤ 收藏到我的收藏',
        tone: 'primary',
        onPress: () => { void addListMusics(LIST_IDS.LOVE, [item], 'top') },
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
            from: '搜索',
          })
        },
      })
    }
    buttons.push({ label: '取消', tone: 'dark' })
    showTVDialog({
      title: item.name,
      message: getMusicSubtitle(item),
      buttons,
    })
  }

  const handleResultFocus = (index: number) => {
    const pending = pendingLoadMoreTargetRef.current
    if (pending && Date.now() < pending.until && index !== pending.index) return
    listRef.current?.scrollToOffset({ offset: index === 0 ? 0 : Math.max(0, index * RESULT_ITEM_SIZE - RESULT_ITEM_SIZE), animated: true })
  }

  const handleLoadMore = async() => {
    if (loading || loadingMore || !text.trim()) return
    if (!pageInfo.maxPage || pageInfo.page >= pageInfo.maxPage) return
    await handleSearch(pageInfo.page + 1)
  }

  const handleLoadMoreSingers = async() => {
    const activeQuery = activeSingerQueryRef.current
    if (singerLoading || singerLoadingMoreRef.current || !singerHasMore || !activeQuery.keyword) return
    await runSingerSearch(activeQuery.keyword, activeQuery.source, singerPage + 1, false)
  }

  const handleLoadMoreSonglists = async() => {
    const activeQuery = activeSonglistQueryRef.current
    if (songlistLoading || songlistLoadingMoreRef.current || !songlistHasMore || !activeQuery.keyword) return
    await runSonglistSearch(activeQuery.keyword, activeQuery.source, songlistPage + 1, false)
  }

  const handleSearchModeChange = (nextMode: 'song' | 'singer' | 'songlist') => {
    if (nextMode === searchMode) return
    setSearchMode(nextMode)
    requestAnimationFrame(() => { queueFocusRefresh() })
    const keyword = text.trim()
    if (nextMode === 'singer' && keyword && lastSingerQueryRef.current !== `${source}__${keyword}`) {
      void runSingerSearch(keyword, source, 1, false)
    } else if (nextMode === 'songlist' && keyword && lastSonglistQueryRef.current !== `${source}__${keyword}`) {
      void runSonglistSearch(keyword, source, 1, false)
    }
  }

  const openSonglistDetail = (item: SonglistSearchItem) => {
    pushTVDetailScreen(componentId, {
      type: 'songlist',
      id: item.id,
      source: item.source,
      title: item.name,
      subtitle: item.desc ? item.desc : (item.author ? item.author : undefined),
      songlist: item,
    })
  }

  const handlePlaySonglistAll = async(item: SonglistSearchItem) => {
    if (songlistActionBusyRef.current) return
    songlistActionBusyRef.current = true
    try {
      const detail = await getSonglistDetail(item.id, item.source, 1)
      if (!mountedRef.current) return
      if (!detail.list.length) {
        showTVDialog({
          title: '歌单为空',
          message: `「${item.name}」暂无可播放歌曲。`,
          buttons: [{ label: tvText.knowIt, tone: 'primary' }],
        })
        return
      }
      const listId = `${item.source}__${item.id}`
      const snapshot = [...detail.list]
      await setTempList(listId, snapshot)
      await playList(LIST_IDS.TEMP, 0)
      pushTVPlayerScreen(componentId)
      void getSonglistDetailAll(item.source, item.id).then(async(fullList) => {
        if (fullList.length > snapshot.length && listState.tempListMeta.id === listId) {
          await setTempList(listId, [...fullList])
        }
      }).catch(() => { })
    } catch (err: unknown) {
      if (!mountedRef.current) return
      showTVDialog({
        title: '播放失败',
        message: err instanceof Error ? err.message : tvText.loadFailed,
        buttons: [{ label: tvText.knowIt, tone: 'primary' }],
      })
    } finally {
      songlistActionBusyRef.current = false
    }
  }

  const handleCollectSonglist = async(item: SonglistSearchItem) => {
    if (songlistActionBusyRef.current) return
    const alreadySaved = userLists.find(u => (
      u.id !== LIST_IDS.DEFAULT &&
      u.id !== LIST_IDS.LOVE &&
      'sourceListId' in u &&
      u.sourceListId === item.id &&
      u.source === item.source
    )) ?? null
    if (alreadySaved) {
      showTVDialog({
        title: '已收藏到「我的歌单」',
        message: `「${alreadySaved.name}」已在你的歌单列表中。`,
        buttons: [{ label: tvText.knowIt, tone: 'primary' }],
      })
      return
    }
    songlistActionBusyRef.current = true
    try {
      const detail = await getSonglistDetail(item.id, item.source, 1)
      if (!mountedRef.current) return
      if (!detail.list.length) {
        showTVDialog({
          title: '收藏失败',
          message: `「${item.name}」暂无可收藏歌曲。`,
          buttons: [{ label: tvText.knowIt, tone: 'primary' }],
        })
        return
      }
      const listId = `userlist_${Date.now()}`
      await createUserList(0, [{
        id: listId,
        name: item.name,
        source: item.source,
        sourceListId: item.id,
        locationUpdateTime: null,
      }])
      await addListMusics(listId, detail.list, 'bottom')
      const coverToSave = [
        detail.info?.img,
        item.img,
        detail.list.find(m => m.meta?.picUrl)?.meta?.picUrl,
      ].find(url => !!url) ?? null
      if (coverToSave) await saveTVUserListCover(listId, coverToSave)
      if (!mountedRef.current) return
      showTVDialog({
        title: '收藏成功',
        message: `已将「${item.name}」的 ${detail.list.length} 首歌曲保存到「我的歌单」。`,
        buttons: [{ label: tvText.knowIt, tone: 'primary' }],
      })
    } catch (err: unknown) {
      if (!mountedRef.current) return
      showTVDialog({
        title: '收藏失败',
        message: err instanceof Error ? err.message : tvText.loadFailed,
        buttons: [{ label: tvText.knowIt, tone: 'primary' }],
      })
    } finally {
      songlistActionBusyRef.current = false
    }
  }

  const handleOpenSonglistMenu = (item: SonglistSearchItem) => {
    const alreadySaved = userLists.some(u => (
      u.id !== LIST_IDS.DEFAULT &&
      u.id !== LIST_IDS.LOVE &&
      'sourceListId' in u &&
      u.sourceListId === item.id &&
      u.source === item.source
    ))
    const metaDesc = [
      getSourceName(item.source),
      item.author ? `创建者：${item.author}` : '',
      formatSonglistCardMeta(item, getSourceName(item.source)),
    ].filter(Boolean).join(' · ')
    showTVDialog({
      title: item.name,
      message: metaDesc || '在线歌单',
      buttons: [
        {
          label: '查看歌单详情',
          tone: 'primary',
          autoFocus: true,
          onPress: () => { openSonglistDetail(item) },
        },
        {
          label: '▶ 立即播放全部',
          tone: 'dark',
          onPress: () => { void handlePlaySonglistAll(item) },
        },
        {
          label: alreadySaved ? '✓ 已收藏到我的歌单' : '♥ 收藏到我的歌单',
          tone: 'dark',
          onPress: () => { void handleCollectSonglist(item) },
        },
        { label: '取消', tone: 'dark' },
      ],
    })
  }

  const handleSonglistRowFocus = (rowIndex: number) => {
    const pending = pendingSonglistLoadMoreTargetRef.current
    if (pending && Date.now() < pending.until && rowIndex !== pending.rowIndex) return
    const offset = rowIndex <= 1 ? 0 : (rowIndex - 1) * songlistGridLayout.rowStride
    songlistListRef.current?.scrollToOffset({ offset, animated: true })
  }

  const openSingerDetail = (singer: TVSingerSummary) => {
    pushTVSingerScreen(componentId, {
      id: singer.id,
      source: singer.source,
      name: singer.name,
      avatar: singer.avatar,
      musicCount: singer.musicCount,
      albumCount: singer.albumCount,
      from: '搜索',
    })
  }

  const handleOpenSingerMenu = (singer: TVSingerSummary) => {
    const followed = isTVSingerFollowed(followedSingers, singer)
    showTVDialog({
      title: singer.name,
      message: followed ? '已在「我的关注」中，同步展示于音乐馆 → 歌手' : '关注后将立即同步至音乐馆 → 歌手 → 我的关注',
      buttons: [
        {
          label: '查看歌手主页',
          tone: 'primary',
          autoFocus: true,
          onPress: () => { openSingerDetail(singer) },
        },
        {
          label: followed ? '取消关注' : '♥ 关注歌手',
          tone: followed ? 'danger' : 'dark',
          onPress: () => { void toggleFollowSinger(singer) },
        },
        { label: '取消', tone: 'dark' },
      ],
    })
  }

  const handleSingerFocus = (index: number) => {
    const pending = pendingSingerLoadMoreTargetRef.current
    if (pending && Date.now() < pending.until && index !== pending.index) return
    singerListRef.current?.scrollToOffset({ offset: index === 0 ? 0 : Math.max(0, index * SINGER_ITEM_SIZE - SINGER_ITEM_SIZE), animated: true })
  }

  // 键盘回调全部 useCallback 固定身份：TVSearchKeyboard 是 memo 组件，
  // 内联回调每次渲染换引用会击穿 memo，每敲一个字符整棵键盘 37 个按键全部重渲染。
  // submit 经 ref 转发拿最新一次渲染的 handleSearch，避免空依赖闭包读到旧 text
  const handleSearchRef = useRef(handleSearch)
  handleSearchRef.current = handleSearch
  const initialSearchDoneRef = useRef(false)
  useEffect(() => {
    const cleaned = initialKeyword?.trim()
    if (!cleaned || initialSearchDoneRef.current) return
    initialSearchDoneRef.current = true
    setText(cleaned)
    void handleSearchRef.current(1, cleaned)
  }, [initialKeyword])

  useEffect(() => {
    const cleaned = pendingSearchKeyword?.trim()
    if (!cleaned) return
    onPendingSearchKeywordConsumed?.()
    releaseImePassthrough()
    inputRef.current?.blur()
    handleCloseQr()
    setText(cleaned)
    void handleSearchRef.current(1, cleaned)
  }, [handleCloseQr, onPendingSearchKeywordConsumed, pendingSearchKeyword, releaseImePassthrough])

  useEffect(() => {
    const onRemoteSearch = (keyword: string) => {
      if (!isActiveTVFocusScope(componentId)) return
      const cleaned = keyword.trim()
      if (!cleaned) return
      releaseImePassthrough()
      inputRef.current?.blur()
      handleCloseQr()
      setText(cleaned)
      void handleSearchRef.current(1, cleaned)
    }
    global.app_event.on('tvLanSearch', onRemoteSearch)
    return () => { global.app_event.off('tvLanSearch', onRemoteSearch) }
  }, [componentId, handleCloseQr, releaseImePassthrough])
  const handleKeyboardKey = useCallback((key: string) => { setText(value => `${value}${key}`) }, [])
  const handleKeyboardBackspace = useCallback(() => { setText(value => value.slice(0, -1)) }, [])
  const handleKeyboardClear = useCallback(() => { setText('') }, [])
  const handleKeyboardSubmit = useCallback(() => { void handleSearchRef.current() }, [])
  const hasMore = !!pageInfo.maxPage && pageInfo.page < pageInfo.maxPage
  const trimmedQueryKey = text.trim().toLowerCase()
  const localSuggestions = useMemo(() => matchHotSearch(text, 8), [text])
  const suggestions: HotSearchItem[] = useMemo(() => {
    if (!trimmedQueryKey) return []
    const activeOnlineTips = onlineTipState.query === trimmedQueryKey ? onlineTipState.list : []
    return mergeSearchSuggestions(localSuggestions, activeOnlineTips, 8)
  }, [localSuggestions, onlineTipState, trimmedQueryKey])
  const showSuggest = suggestions.length > 0
  const fallbackHotItems = useMemo(() => mergeHotWords(onlineHotWords, hotWords, 8), [onlineHotWords])
  const displayItems: HotSearchItem[] = showSuggest ? suggestions : fallbackHotItems
  firstHotLabelRef.current = displayItems[0]?.label ?? ''
  const hasHistory = searchHistory.length > 0
  const firstHotHandle = getHotHandle(displayItems[0]?.label) ?? undefined
  const lastHotHandle = getHotHandle(displayItems[displayItems.length - 1]?.label) ?? firstHotHandle
  const firstHistoryHandle = getHistoryHandle(searchHistory[0]) ?? undefined
  const lastHistoryHandle = getHistoryHandle(searchHistory[searchHistory.length - 1]) ?? firstHistoryHandle
  const clearHistoryHandle = clearHistoryFocus.getNodeHandle() ?? undefined
  const inputBoxHandle = searchSystemIme ? (inputBoxFocus.getNodeHandle() ?? undefined) : undefined
  const lanSearchHandle = lanSearchFocus.getNodeHandle() ?? undefined
  const searchButtonHandle = searchButtonFocus.getNodeHandle() ?? undefined
  const hasResults = results.length > 0
  const hasSingerResults = singerResults.length > 0
  const hasSonglistResults = songlistResults.length > 0
  // 只有当前存在结果/按钮挂载时才取句柄，避免清空结果后残留的旧 _nativeTag 挡住回退到右侧源 Tab
  const firstResultHandle = hasResults ? (firstResultFocus.getNodeHandle() ?? undefined) : undefined
  const firstSingerHandle = hasSingerResults ? (firstSingerFocus.getNodeHandle() ?? undefined) : undefined
  const firstSonglistHandle = hasSonglistResults ? (firstSonglistFocus.getNodeHandle() ?? undefined) : undefined
  const modeSongHandle = modeSongFocus.getNodeHandle() ?? undefined
  const modeSingerHandle = modeSingerFocus.getNodeHandle() ?? undefined
  const modeSonglistHandle = modeSonglistFocus.getNodeHandle() ?? undefined
  const activeModeHandle = searchMode === 'song'
    ? modeSongHandle
    : searchMode === 'singer'
      ? modeSingerHandle
      : modeSonglistHandle
  const firstActiveResultHandle = searchMode === 'song'
    ? firstResultHandle
    : searchMode === 'singer'
      ? firstSingerHandle
      : firstSonglistHandle
  const firstSourceHandle = getSourceHandle(sourceTabs[0]?.id) ?? undefined
  const activeSourceHandle = getSourceHandle(source) ?? firstSourceHandle
  const rightEntryHandle = firstActiveResultHandle ?? activeModeHandle ?? activeSourceHandle
  const playAllHandle = searchMode === 'song' && hasResults ? (playAllFocus.getNodeHandle() ?? undefined) : undefined
  const loadMoreHandle = hasMore ? (loadMoreFocus.getNodeHandle() ?? undefined) : undefined
  const singerLoadMoreHandle = singerHasMore ? (singerLoadMoreFocus.getNodeHandle() ?? undefined) : undefined
  const songlistLoadMoreHandle = songlistHasMore ? (songlistLoadMoreFocus.getNodeHandle() ?? undefined) : undefined
  const activeSearchLoading = searchMode === 'song'
    ? loading
    : searchMode === 'singer'
      ? singerLoading
      : songlistLoading
  const keyboardHandle = getKeyboardHandle() ?? undefined
  const rawKeyboardTopRowFocusUps = Array.from({ length: 10 }, (_, colIndex) => {
    if (hasHistory) {
      if (colIndex === 9) return clearHistoryHandle ?? lastHistoryHandle ?? lastHotHandle
      const histIndex = Math.min(searchHistory.length - 1, Math.floor(colIndex * searchHistory.length / 9))
      return getHistoryHandle(searchHistory[histIndex]) ?? firstHistoryHandle ?? clearHistoryHandle ?? lastHotHandle
    }
    const hotIndex = Math.min(displayItems.length - 1, Math.floor(colIndex * displayItems.length / 10))
    return getHotHandle(displayItems[hotIndex]?.label) ?? lastHotHandle
  })
  // 保持数组引用稳定：只有句柄真正变化时才换数组，防止每次敲字击穿 memo(TVSearchKeyboard)
  const keyboardTopRowFocusUps = (
    prevKeyboardTopUpsRef.current.length === rawKeyboardTopRowFocusUps.length &&
    prevKeyboardTopUpsRef.current.every((val, idx) => val === rawKeyboardTopRowFocusUps[idx])
  )
    ? prevKeyboardTopUpsRef.current
    : (prevKeyboardTopUpsRef.current = rawKeyboardTopRowFocusUps)

  const handleKeyboardFirstKeyReady = useCallback(() => {
    reportPrimaryFocus()
    queueFocusRefresh()
  }, [queueFocusRefresh, reportPrimaryFocus])

  const contentBody = (
    <>
      <View style={styles.root}>
        <TVGlassPanel style={styles.leftPanel}>
          <View style={styles.leftHeader}>
            <TVText variant="pageTitle" style={styles.pageTitle}>{tvText.searchTitle}</TVText>
            <TVButton
              ref={lanSearchFocus.ref as any}
              label="扫码输歌"
              tone="ghost"
              style={styles.lanSearchBtn}
              onPress={() => { void handleOpenLanSearch() }}
              nextFocusUp={getActiveTabHandle() ?? lanSearchHandle}
              nextFocusLeft={lanSearchHandle}
              nextFocusDown={searchButtonHandle ?? inputBoxHandle ?? lanSearchHandle}
              nextFocusRight={activeSourceHandle ?? firstActiveResultHandle ?? lanSearchHandle}
            />
          </View>
          <View style={styles.inputRow}>
            {searchSystemIme ? (
              <Focusable
                ref={inputBoxFocus.ref as any}
                style={[styles.inputWrap, { backgroundColor: palette.inputBg, borderColor: palette.border }]}
                focusStyle={{ borderColor: palette.focusRing, backgroundColor: palette.isLight ? 'rgba(0,122,255,0.08)' : 'rgba(255,255,255,0.16)' }}
                onPress={activateSystemIme}
                nextFocusUp={lanSearchHandle ?? getActiveTabHandle() ?? inputBoxHandle}
                nextFocusLeft={inputBoxHandle}
                nextFocusRight={searchButtonHandle ?? inputBoxHandle}
                nextFocusDown={firstHotHandle ?? inputBoxHandle}
              >
                <TVTextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={setText}
                  placeholder="按 OK 调起电视输入法"
                  placeholderTextColor={palette.dimText}
                  style={[styles.inputInner, { color: palette.text }]}
                  returnKeyType="search"
                  onFocus={() => {
                    if (searchSystemIme) {
                      imeActiveRef.current = true
                      setImePassthrough(true)
                    }
                  }}
                  onBlur={releaseImePassthrough}
                  onSubmitEditing={event => {
                    releaseImePassthrough()
                    inputRef.current?.blur()
                    const submitted = event.nativeEvent.text?.trim() ?? ''
                    if (submitted) {
                      setText(submitted)
                      void handleSearch(1, submitted)
                    } else {
                      void handleSearch(1)
                    }
                  }}
                />
              </Focusable>
            ) : (
              <TVTextInput ref={inputRef} value={text} onChangeText={setText} placeholder={tvText.searchPlaceholder} placeholderTextColor={palette.dimText} style={[styles.input, { color: palette.text, backgroundColor: palette.inputBg, borderColor: palette.border }]} nextFocusUp={lanSearchHandle ?? getActiveTabHandle() ?? undefined} nextFocusRight={searchButtonHandle} nextFocusDown={firstHotHandle} onSubmitEditing={event => {
                const submitted = event.nativeEvent.text?.trim() ?? ''
                if (submitted) {
                  setText(submitted)
                  void handleSearch(1, submitted)
                } else {
                  void handleSearch(1)
                }
              }} />
            )}
            <TVButton ref={searchButtonFocus.ref as any} label={activeSearchLoading ? tvText.searching : tvText.search} tone="dark" onPress={() => { void handleSearch() }} hasTVPreferredFocus={!embedded} nextFocusUp={lanSearchHandle ?? getActiveTabHandle() ?? searchButtonHandle} nextFocusLeft={inputBoxHandle ?? getInputHandle() ?? searchButtonHandle} nextFocusRight={rightEntryHandle ?? searchButtonHandle} nextFocusDown={firstHotHandle ?? searchButtonHandle} />
          </View>
          <TVText variant="cardTitle" style={styles.blockTitle}>{showSuggest ? '猜你想搜' : tvText.hotSearch}</TVText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hotWrap} contentContainerStyle={styles.hotContent}>
            {displayItems.map((item, index) => {
              const selfHandle = getHotHandle(item.label) ?? undefined
              return (
                <Focusable
                  key={item.label}
                  ref={bindHotRef(item.label) as any}
                  style={[
                    styles.hotItem,
                    showSuggest
                      ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder }
                      : { backgroundColor: palette.pillBg, borderColor: palette.border },
                  ]}
                  focusStyle={[styles.chipFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { void handleSearch(1, item.keyword) }}
                  nextFocusLeft={getHotHandle(displayItems[index - 1]?.label) ?? selfHandle}
                  nextFocusRight={getHotHandle(displayItems[index + 1]?.label) ?? rightEntryHandle ?? selfHandle}
                  nextFocusUp={inputBoxHandle ?? searchButtonHandle ?? selfHandle}
                  nextFocusDown={(hasHistory ? (firstHistoryHandle ?? clearHistoryHandle ?? keyboardHandle) : keyboardHandle) ?? selfHandle}
                >
                  {focused => (
                    <TVText variant="body" color={focused ? palette.focusText : palette.text} style={focused ? styles.chipTextFocused : undefined}>{item.label}</TVText>
                  )}
                </Focusable>
              )
            })}
          </ScrollView>
          {hasHistory && (
            <>
              <View style={styles.historyHeader}>
                <TVText variant="cardTitle" style={styles.historyTitle}>搜索历史</TVText>
                <Focusable
                  ref={bindClearHistoryRef as any}
                  style={[styles.clearHistoryBtn, { backgroundColor: palette.warnBg, borderColor: palette.warnBorder }]}
                  focusStyle={[styles.clearHistoryBtnFocused, { backgroundColor: palette.focusWarnBg, borderColor: palette.focusBorder }]}
                  onTVFocusChange={focused => {
                    if (focused) focusedHistoryKeyRef.current = '__clear__'
                    else if (focusedHistoryKeyRef.current === '__clear__') focusedHistoryKeyRef.current = null
                  }}
                  onPress={clearHistory}
                  nextFocusLeft={firstHistoryHandle ?? lastHistoryHandle ?? clearHistoryHandle}
                  nextFocusRight={rightEntryHandle ?? clearHistoryHandle}
                  nextFocusUp={firstHotHandle ?? inputBoxHandle ?? searchButtonHandle ?? clearHistoryHandle}
                  nextFocusDown={firstHistoryHandle ?? keyboardHandle ?? clearHistoryHandle}
                >
                  {focused => (
                    <TVText variant="caption" color={focused ? palette.focusWarnText : palette.warnText} style={[styles.clearHistoryText, focused ? styles.chipTextFocused : null]}>清空历史</TVText>
                  )}
                </Focusable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hotWrap} contentContainerStyle={styles.hotContent}>
                {searchHistory.map((kw, index) => {
                  const selfHandle = getHistoryHandle(kw) ?? undefined
                  return (
                    <Focusable
                      key={`hist_${kw}`}
                      ref={bindHistoryRef(kw) as any}
                      style={[styles.hotItem, { backgroundColor: palette.pillBg, borderColor: palette.border }]}
                      focusStyle={[styles.chipFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                      onTVFocusChange={focused => {
                        if (focused) focusedHistoryKeyRef.current = kw
                        else if (focusedHistoryKeyRef.current === kw) focusedHistoryKeyRef.current = null
                      }}
                      onPress={() => { void handleSearch(1, kw) }}
                      onLongPress={() => { removeHistory(kw) }}
                      nextFocusLeft={getHistoryHandle(searchHistory[index - 1]) ?? selfHandle}
                      nextFocusRight={getHistoryHandle(searchHistory[index + 1]) ?? clearHistoryHandle ?? rightEntryHandle ?? selfHandle}
                      nextFocusUp={clearHistoryHandle ?? firstHotHandle ?? selfHandle}
                      nextFocusDown={keyboardHandle ?? selfHandle}
                    >
                      {focused => (
                        <TVText variant="body" color={focused ? palette.focusText : palette.text} style={focused ? styles.chipTextFocused : undefined}>{kw}</TVText>
                      )}
                    </Focusable>
                  )
                })}
              </ScrollView>
            </>
          )}
          <TVSearchKeyboard firstKeyRef={firstKeyboardKeyFocus} onFirstKeyReady={handleKeyboardFirstKeyReady} onKeyPress={handleKeyboardKey} onBackspace={handleKeyboardBackspace} onClear={handleKeyboardClear} onSubmit={handleKeyboardSubmit} nextFocusUp={hasHistory ? (lastHistoryHandle ?? clearHistoryHandle ?? lastHotHandle) : lastHotHandle} topRowFocusUpTargets={keyboardTopRowFocusUps} nextFocusRight={rightEntryHandle} />
        </TVGlassPanel>
        <TVGlassPanel style={[styles.resultPanel, { backgroundColor: palette.panelBg }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sourceTabWrap} contentContainerStyle={styles.sourceTabContent}>
            {sourceTabs.map((tab, index) => {
              const selfHandle = getSourceHandle(tab.id) ?? undefined
              const isSelected = source === tab.id
              return (
                <Focusable
                  key={tab.id}
                  ref={bindSourceRef(tab.id) as any}
                  style={[
                    styles.sourceTab,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    isSelected ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.chipFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { handleSourceChange(tab.id) }}
                  nextFocusUp={getActiveTabHandle() ?? selfHandle}
                  nextFocusLeft={getSourceHandle(sourceTabs[index - 1]?.id) ?? searchButtonHandle ?? selfHandle}
                  nextFocusRight={getSourceHandle(sourceTabs[index + 1]?.id) ?? selfHandle}
                  nextFocusDown={activeModeHandle ?? playAllHandle ?? firstActiveResultHandle ?? selfHandle}
                >
                  {focused => (
                    <TVText
                      variant="caption"
                      color={focused ? palette.focusText : (isSelected ? palette.accentText : palette.subtext)}
                      style={[
                        isSelected ? styles.sourceTabTextActive : styles.sourceTabText,
                        focused ? styles.sourceTabTextFocused : null,
                      ]}
                    >
                      {tab.label}
                    </TVText>
                  )}
                </Focusable>
              )
            })}
          </ScrollView>
          <View style={styles.resultHeader}>
            <View style={styles.resultHeaderLeft}>
              <View style={styles.modeTabRow}>
                <Focusable
                  ref={bindModeSongRef as any}
                  style={[
                    styles.modeTab,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    searchMode === 'song' ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.chipFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { handleSearchModeChange('song') }}
                  nextFocusUp={activeSourceHandle ?? getActiveTabHandle() ?? modeSongHandle}
                  nextFocusLeft={searchButtonHandle ?? modeSongHandle}
                  nextFocusRight={modeSingerHandle ?? modeSongHandle}
                  nextFocusDown={firstActiveResultHandle ?? modeSongHandle}
                >
                  {focused => (
                    <TVText
                      variant="body"
                      color={focused ? palette.focusText : (searchMode === 'song' ? palette.accentText : palette.subtext)}
                      style={[styles.modeTabText, focused ? styles.sourceTabTextFocused : null]}
                    >
                      {results.length ? `歌曲 (${results.length})` : '歌曲'}
                    </TVText>
                  )}
                </Focusable>
                <Focusable
                  ref={bindModeSingerRef as any}
                  style={[
                    styles.modeTab,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    searchMode === 'singer' ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.chipFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { handleSearchModeChange('singer') }}
                  nextFocusUp={activeSourceHandle ?? getActiveTabHandle() ?? modeSingerHandle}
                  nextFocusLeft={modeSongHandle ?? modeSingerHandle}
                  nextFocusRight={modeSonglistHandle ?? (searchMode === 'song' ? playAllHandle : undefined) ?? modeSingerHandle}
                  nextFocusDown={firstActiveResultHandle ?? modeSingerHandle}
                >
                  {focused => (
                    <TVText
                      variant="body"
                      color={focused ? palette.focusText : (searchMode === 'singer' ? palette.accentText : palette.subtext)}
                      style={[styles.modeTabText, focused ? styles.sourceTabTextFocused : null]}
                    >
                      {singerResults.length ? `歌手 (${singerResults.length})` : '歌手'}
                    </TVText>
                  )}
                </Focusable>
                <Focusable
                  ref={bindModeSonglistRef as any}
                  style={[
                    styles.modeTab,
                    { backgroundColor: palette.pillBg, borderColor: palette.border },
                    searchMode === 'songlist' ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                  ]}
                  focusStyle={[styles.chipFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
                  onPress={() => { handleSearchModeChange('songlist') }}
                  nextFocusUp={activeSourceHandle ?? getActiveTabHandle() ?? modeSonglistHandle}
                  nextFocusLeft={modeSingerHandle ?? modeSongHandle ?? modeSonglistHandle}
                  nextFocusRight={(searchMode === 'song' ? playAllHandle : undefined) ?? modeSonglistHandle}
                  nextFocusDown={firstActiveResultHandle ?? modeSonglistHandle}
                >
                  {focused => (
                    <TVText
                      variant="body"
                      color={focused ? palette.focusText : (searchMode === 'songlist' ? palette.accentText : palette.subtext)}
                      style={[styles.modeTabText, focused ? styles.sourceTabTextFocused : null]}
                    >
                      {songlistResults.length ? `歌单 (${songlistResults.length})` : '歌单'}
                    </TVText>
                  )}
                </Focusable>
              </View>
              <TVText variant="caption" color={palette.dimText} style={styles.line} numberOfLines={1}>
                {searchMode === 'song'
                  ? (loading
                      ? tvText.searching
                      : `${results.length} ${tvText.songs}${pageInfo.total ? ` / 共 ${pageInfo.total}` : ''}${pageInfo.page ? ` / 第 ${pageInfo.page}/${pageInfo.maxPage || pageInfo.page} 页` : ''}`)
                  : searchMode === 'singer'
                    ? (singerLoading
                        ? '正在搜索歌手…'
                        : singerResults.length
                          ? `已找到 ${singerTotal || singerResults.length} 位歌手 · 点击查看详情，按右键可关注`
                          : '搜索歌手并关注，将与音乐馆「我的关注」实时联动')
                    : (songlistLoading
                        ? '正在搜索歌单…'
                        : songlistResults.length
                          ? `已找到 ${songlistTotal || songlistResults.length} 张歌单 · 按 OK 查看曲目，长按 OK 可播放/收藏`
                          : '按关键词搜索全网歌单（支持聚合及 KW/KG/TX/WY/MG 分源检索）')}
              </TVText>
            </View>
            {searchMode === 'song' && results.length ? (
              <TVButton ref={playAllFocus.ref as any} label={tvText.playAll} tone="dark" onPress={() => { void handlePlayAll() }} nextFocusUp={activeSourceHandle ?? getActiveTabHandle() ?? playAllHandle} nextFocusLeft={modeSonglistHandle ?? modeSingerHandle ?? modeSongHandle ?? searchButtonHandle ?? playAllHandle} nextFocusRight={playAllHandle} nextFocusDown={firstResultHandle ?? playAllHandle} />
            ) : null}
          </View>
          {searchMode === 'song' ? (
            <>
              {error ? <TVText variant="caption" color={palette.warnText} style={styles.error}>{error}</TVText> : null}
              <FlatList
                ref={listRef}
                data={results}
                keyExtractor={getResultKey}
                getItemLayout={(_, index) => ({ length: RESULT_ITEM_SIZE, offset: RESULT_ITEM_SIZE * index, index })}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={false}
                contentContainerStyle={styles.resultContent}
                ListEmptyComponent={!loading && !error ? <TVText variant="meta">{tvText.emptySearchHint}</TVText> : null}
                ListFooterComponent={hasMore ? <View style={styles.footer}><TVButton ref={loadMoreFocus.ref as any} label={loadingMore ? tvText.loading : tvText.loadMore} tone="dark" onTVFocusChange={focused => { if (focused && !pendingLoadMoreTargetRef.current) listRef.current?.scrollToEnd({ animated: true }) }} onPress={() => { void handleLoadMore() }} nextFocusUp={results.length ? (getResultHandle(getResultKey(results[results.length - 1])) ?? undefined) : loadMoreHandle} nextFocusLeft={searchButtonHandle ?? loadMoreHandle} nextFocusRight={loadMoreHandle} nextFocusDown={loadMoreHandle} /></View> : null}
                renderItem={({ item, index }) => {
                  const itemKey = getResultKey(item)
                  const prevKey = results[index - 1] ? getResultKey(results[index - 1]) : null
                  const nextKey = results[index + 1] ? getResultKey(results[index + 1]) : null
                  const selfHandle = getResultHandle(itemKey) ?? undefined
                  const isLast = index === results.length - 1
                  return <TVMusicRow ref={bindResultRef(itemKey, index === 0) as any} hasTVPreferredFocus={!embedded && index === 0 && !!results.length} index={index} title={item.name} subtitle={getMusicSubtitle(item)} meta={item.interval ?? undefined} onTVFocusChange={focused => { if (focused) handleResultFocus(index) }} onPress={() => { void handleOpenPlayer(item) }} onLongPress={() => { handleOpenSearchSongMenu(item) }} nextFocusLeft={searchButtonHandle ?? selfHandle} nextFocusRight={selfHandle} nextFocusUp={index === 0 ? (modeSongHandle ?? playAllHandle ?? activeSourceHandle ?? searchButtonHandle ?? selfHandle) : (getResultHandle(prevKey) ?? undefined)} nextFocusDown={isLast ? (hasMore ? loadMoreHandle : selfHandle) : (getResultHandle(nextKey) ?? undefined)} />
                }}
              />
            </>
          ) : searchMode === 'singer' ? (
            <>
              {singerError ? <TVText variant="caption" color={palette.warnText} style={styles.error}>{singerError}</TVText> : null}
              <FlatList
                ref={singerListRef}
                data={singerResults}
                keyExtractor={getSingerKey}
                getItemLayout={(_, index) => ({ length: SINGER_ITEM_SIZE, offset: SINGER_ITEM_SIZE * index, index })}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={false}
                contentContainerStyle={styles.resultContent}
                ListEmptyComponent={!singerLoading && !singerError ? <TVText variant="meta">{text.trim() ? '未找到匹配歌手，可换个关键词试试' : '输入歌手名（支持首字母/全拼/扫码输歌），搜到的歌手可直接关注并同步到音乐馆「我的关注」'}</TVText> : null}
                ListFooterComponent={singerHasMore ? <View style={styles.footer}><TVButton ref={bindSingerLoadMoreRef as any} label={singerLoadingMore ? tvText.loading : '加载更多歌手'} tone="dark" onTVFocusChange={focused => { if (focused && !pendingSingerLoadMoreTargetRef.current) singerListRef.current?.scrollToEnd({ animated: true }) }} onPress={() => { void handleLoadMoreSingers() }} nextFocusUp={singerResults.length ? (getSingerRowHandle(getSingerKey(singerResults[singerResults.length - 1])) ?? undefined) : singerLoadMoreHandle} nextFocusLeft={searchButtonHandle ?? singerLoadMoreHandle} nextFocusRight={singerLoadMoreHandle} nextFocusDown={singerLoadMoreHandle} /></View> : null}
                renderItem={({ item, index }) => {
                  const key = getSingerKey(item)
                  const prevKey = singerResults[index - 1] ? getSingerKey(singerResults[index - 1]) : null
                  const nextKey = singerResults[index + 1] ? getSingerKey(singerResults[index + 1]) : null
                  const selfMainHandle = getSingerRowHandle(key) ?? undefined
                  const selfFollowHandle = getSingerFollowHandle(key) ?? undefined
                  const isLast = index === singerResults.length - 1
                  const followed = isTVSingerFollowed(followedSingers, item)
                  const metaParts: string[] = [getSourceName(item.source) ?? item.source.toUpperCase()]
                  if (item.musicCount) metaParts.push(`${item.musicCount} 首歌曲`)
                  if (item.albumCount) metaParts.push(`${item.albumCount} 张专辑`)
                  if (metaParts.length === 1) metaParts.push('点击查看歌曲、专辑与详情')

                  return (
                    <View style={styles.singerRowWrap}>
                      <Focusable
                        ref={bindSingerRowRef(key, index === 0) as any}
                        style={[
                          styles.singerMainCard,
                          { backgroundColor: palette.rowBg, borderColor: palette.isLight ? palette.line : 'transparent' },
                        ]}
                        focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
                        onTVFocusChange={focused => { if (focused) handleSingerFocus(index) }}
                        onPress={() => { openSingerDetail(item) }}
                        onLongPress={() => { handleOpenSingerMenu(item) }}
                        nextFocusLeft={searchButtonHandle ?? selfMainHandle}
                        nextFocusRight={selfFollowHandle ?? selfMainHandle}
                        nextFocusUp={index === 0 ? (modeSingerHandle ?? activeSourceHandle ?? searchButtonHandle ?? selfMainHandle) : (getSingerRowHandle(prevKey) ?? undefined)}
                        nextFocusDown={isLast ? (singerHasMore ? singerLoadMoreHandle : selfMainHandle) : (getSingerRowHandle(nextKey) ?? undefined)}
                      >
                        {focused => (
                          <>
                            <View style={[styles.singerAvatarBox, { backgroundColor: palette.coverSurface, borderColor: focused ? palette.focusSurfaceBorder : palette.border }]}>
                              {item.avatar
                                ? <TVImage url={item.avatar} style={styles.singerAvatarImg as ImageStyle} resizeMode="cover" />
                                : <TVText variant="cardTitle" color={focused ? palette.focusSurfaceAccent : palette.accentText}>{item.name.slice(0, 1)}</TVText>}
                            </View>
                            <View style={styles.singerInfoCol}>
                              <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                                {item.name}
                              </TVText>
                              <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.singerMetaText} numberOfLines={1}>
                                {metaParts.join(' · ')}
                              </TVText>
                            </View>
                          </>
                        )}
                      </Focusable>

                      <Focusable
                        ref={bindSingerFollowRef(key) as any}
                        style={[
                          styles.singerFollowBtn,
                          followed
                            ? { backgroundColor: palette.dangerBg, borderColor: palette.dangerBorder }
                            : { backgroundColor: palette.pillBg, borderColor: palette.border },
                        ]}
                        focusStyle={[
                          styles.chipFocused,
                          {
                            backgroundColor: followed ? palette.focusDangerBg : palette.focusBg,
                            borderColor: palette.focusBorder,
                          },
                        ]}
                        onTVFocusChange={focused => { if (focused) handleSingerFocus(index) }}
                        onPress={() => { void toggleFollowSinger(item) }}
                        nextFocusLeft={selfMainHandle ?? selfFollowHandle}
                        nextFocusRight={selfFollowHandle}
                        nextFocusUp={index === 0 ? (modeSingerHandle ?? activeSourceHandle ?? selfFollowHandle) : (getSingerFollowHandle(prevKey) ?? getSingerRowHandle(prevKey) ?? undefined)}
                        nextFocusDown={isLast ? (singerHasMore ? singerLoadMoreHandle : selfFollowHandle) : (getSingerFollowHandle(nextKey) ?? getSingerRowHandle(nextKey) ?? undefined)}
                      >
                        {focused => (
                          <TVText
                            variant="caption"
                            color={focused ? (followed ? '#FFFFFF' : palette.focusText) : (followed ? palette.dangerText : palette.accentText)}
                            style={[styles.singerFollowText, focused ? styles.sourceTabTextFocused : null]}
                            numberOfLines={1}
                          >
                            {followed ? '♥ 已关注' : '+ 关注'}
                          </TVText>
                        )}
                      </Focusable>
                    </View>
                  )
                }}
              />
            </>
          ) : (
            <View style={styles.songlistContainer} onLayout={handleSonglistContainerLayout}>
              {songlistError ? <TVText variant="caption" color={palette.warnText} style={styles.error}>{songlistError}</TVText> : null}
              <FlatList
                ref={songlistListRef}
                data={songlistRows}
                keyExtractor={(row, rowIdx) => `sl_row_${rowIdx}_${row[0] ? getSonglistKey(row[0]) : 'empty'}`}
                getItemLayout={(_, rowIndex) => ({
                  length: songlistGridLayout.rowStride,
                  offset: songlistGridLayout.rowStride * rowIndex,
                  index: rowIndex,
                })}
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={false}
                contentContainerStyle={styles.songlistContent}
                ListEmptyComponent={!songlistLoading && !songlistError ? <TVText variant="meta">{text.trim() ? '未找到匹配歌单，可换个关键词或切换音源试试' : '输入歌单主题或歌手名（如「周杰伦」「健身」「车载」），发现全网精选歌单'}</TVText> : null}
                ListFooterComponent={songlistHasMore ? (
                  <View style={styles.footer}>
                    <TVButton
                      ref={bindSonglistLoadMoreRef as any}
                      label={songlistLoadingMore ? tvText.loading : '加载更多歌单'}
                      tone="dark"
                      onTVFocusChange={focused => { if (focused && !pendingSonglistLoadMoreTargetRef.current) songlistListRef.current?.scrollToEnd({ animated: true }) }}
                      onPress={() => { void handleLoadMoreSonglists() }}
                      nextFocusUp={songlistResults.length ? (getSonglistCardHandle(getSonglistKey(songlistResults[songlistResults.length - 1])) ?? modeSonglistHandle ?? songlistLoadMoreHandle) : songlistLoadMoreHandle}
                      nextFocusLeft={searchButtonHandle ?? songlistLoadMoreHandle}
                      nextFocusRight={songlistLoadMoreHandle}
                      nextFocusDown={songlistLoadMoreHandle}
                    />
                  </View>
                ) : null}
                renderItem={({ item: rowItems, index: rowIndex }) => (
                  <View style={[styles.songlistRow, { gap: songlistGridLayout.gap, height: songlistGridLayout.rowStride, paddingBottom: songlistGridLayout.rowGap }]}>
                    {rowItems.map((item, colIndex) => {
                      const flatIndex = rowIndex * songlistGridLayout.columns + colIndex
                      const key = getSonglistKey(item)
                      const selfHandle = getSonglistCardHandle(key) ?? undefined
                      const neighbors = getSonglistGridNeighbors(rowIndex, colIndex, songlistResults.length, songlistGridLayout.columns)
                      const prevColHandle = neighbors.prevColIndex != null ? (getSonglistCardHandle(getSonglistKey(songlistResults[neighbors.prevColIndex])) ?? undefined) : undefined
                      const nextColHandle = neighbors.nextColIndex != null ? (getSonglistCardHandle(getSonglistKey(songlistResults[neighbors.nextColIndex])) ?? undefined) : undefined
                      const upHandle = neighbors.upIndex != null ? (getSonglistCardHandle(getSonglistKey(songlistResults[neighbors.upIndex])) ?? undefined) : undefined
                      const downHandle = neighbors.downIndex != null ? (getSonglistCardHandle(getSonglistKey(songlistResults[neighbors.downIndex])) ?? undefined) : undefined
                      const sourceLabel = getSourceName(item.source)
                      const metaLine = formatSonglistCardMeta(item, sourceLabel)

                      return (
                        <Focusable
                          key={key}
                          ref={bindSonglistCardRef(key, flatIndex === 0) as any}
                          style={[
                            styles.songlistCard,
                            {
                              width: songlistGridLayout.cardWidth,
                              height: songlistGridLayout.cardHeight,
                              padding: songlistGridLayout.cardPad,
                              backgroundColor: palette.rowBg,
                              borderColor: palette.isLight ? palette.line : palette.border,
                            },
                          ]}
                          focusStyle={[
                            styles.songlistCardFocused,
                            {
                              backgroundColor: palette.focusSurfaceBg,
                              borderColor: palette.focusRing,
                            },
                          ]}
                          onTVFocusChange={focused => { if (focused) handleSonglistRowFocus(rowIndex) }}
                          onPress={() => { openSonglistDetail(item) }}
                          onLongPress={() => { handleOpenSonglistMenu(item) }}
                          nextFocusLeft={neighbors.isFirstCol ? (searchButtonHandle ?? selfHandle) : (prevColHandle ?? selfHandle)}
                          nextFocusRight={nextColHandle ?? selfHandle}
                          nextFocusUp={neighbors.isFirstRow ? (modeSonglistHandle ?? activeSourceHandle ?? searchButtonHandle ?? selfHandle) : (upHandle ?? modeSonglistHandle ?? selfHandle)}
                          nextFocusDown={neighbors.isLastRow ? (songlistHasMore ? songlistLoadMoreHandle : selfHandle) : (downHandle ?? (songlistHasMore ? songlistLoadMoreHandle : selfHandle))}
                        >
                          {focused => (
                            <>
                              <View
                                style={[
                                  styles.songlistArt,
                                  {
                                    height: songlistGridLayout.coverHeight,
                                    backgroundColor: palette.coverSurface,
                                    borderColor: focused ? palette.focusRing : palette.border,
                                  },
                                ]}
                              >
                                {item.img
                                  ? <TVImage url={item.img} style={styles.songlistArtImg as ImageStyle} resizeMode="cover" />
                                  : <TVText style={styles.songlistArtGlyph}>♪</TVText>}
                                {!focused ? <View pointerEvents="none" style={styles.songlistArtOverlay} /> : null}
                                <View pointerEvents="none" style={styles.songlistSourceBadge}>
                                  <TVText variant="caption" color="#FFFFFF" style={styles.songlistSourceBadgeText}>{sourceLabel}</TVText>
                                </View>
                              </View>
                              <TVText
                                variant="body"
                                color={focused ? palette.focusSurfaceText : palette.text}
                                style={[styles.songlistCardTitle, focused ? styles.songlistCardTitleFocused : null]}
                                numberOfLines={1}
                              >
                                {item.name}
                              </TVText>
                              <TVText
                                variant="caption"
                                color={focused ? palette.focusSurfaceSubtext : palette.subtext}
                                style={styles.songlistCardMeta}
                                numberOfLines={1}
                              >
                                {metaLine}
                              </TVText>
                            </>
                          )}
                        </Focusable>
                      )
                    })}
                  </View>
                )}
              />
            </View>
          )}
        </TVGlassPanel>
      </View>
      {qrImage ? (
        <Pressable focusable={false} onPress={handleCloseQr} style={styles.qrOverlay}>
          <View style={styles.qrCard}>
            <Image source={{ uri: qrImage }} style={styles.qrBigImage} />
          </View>
          <TVText variant="body" color="#F7F8FB" style={styles.qrOverlayHint}>手机扫码打开页面，在「远程搜歌」输入中文歌名即可推到电视搜索</TVText>
          <TVText variant="caption" color="rgba(247,248,251,0.72)" style={styles.qrUrlText} numberOfLines={2}>{qrUrl}</TVText>
          <TVText variant="caption" color={tvColors.warn} style={styles.qrOverlayHint}>⚠ 手机与电视需同一局域网 · 按 OK / 返回键或轻点屏幕关闭二维码</TVText>
        </Pressable>
      ) : null}
    </>
  )

  if (embedded) return contentBody

  return (
    <TVAppleScaffold image={musicInfo.pic}>
      <TVTopTabs items={createTVTabs(componentId, 'search')} activeId="search" backComponentId={componentId} nextFocusDown={inputBoxHandle ?? keyboardHandle ?? searchButtonHandle ?? lanSearchHandle} activeTabRef={activeTabFocus} onActiveTabReady={queueFocusRefresh} />
      {contentBody}
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  root: { flex: 1, flexDirection: 'row', gap: tvSize(24) },
  leftPanel: { width: tvSize(420), paddingHorizontal: tvSize(30), paddingVertical: tvSize(18) },
  leftHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tvSize(10) },
  pageTitle: { fontSize: tvFont(32), lineHeight: tvFont(38), flexShrink: 1 },
  lanSearchBtn: { minHeight: tvSize(38), paddingHorizontal: tvSize(12), paddingVertical: tvSize(6) },
  inputRow: { flexDirection: 'row', gap: tvSize(12), marginTop: tvSize(12) },
  inputWrap: { flex: 1, minHeight: tvSize(46), borderRadius: tvSize(20), paddingHorizontal: tvSize(14), justifyContent: 'center', borderWidth: 1 },
  inputInner: { fontSize: tvFont(17), paddingVertical: 0 },
  input: { flex: 1, minHeight: tvSize(46), borderRadius: tvSize(20), paddingHorizontal: tvSize(16), fontSize: tvFont(17), borderWidth: 1 },
  blockTitle: { marginTop: tvSize(12), fontSize: tvFont(20) },
  historyHeader: { marginTop: tvSize(10), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tvSize(10) },
  historyTitle: { fontSize: tvFont(20) },
  clearHistoryBtn: { minHeight: tvSize(28), borderRadius: 999, paddingHorizontal: tvSize(11), paddingVertical: tvSize(3), alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  clearHistoryBtnFocused: { transform: [{ scale: 1.04 }] },
  clearHistoryText: { fontWeight: '700' },
  hotWrap: { marginTop: tvSize(8), marginBottom: tvSize(12), minHeight: tvSize(42), flexGrow: 0 },
  hotContent: { flexDirection: 'row', gap: tvSize(8), alignItems: 'center', minHeight: tvSize(42), paddingHorizontal: tvSize(4), paddingRight: tvSize(10) },
  hotItem: { minHeight: tvSize(34), borderRadius: 999, paddingHorizontal: tvSize(13), alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  chipFocused: { transform: [{ scale: 1.04 }] },
  chipTextFocused: { fontWeight: '900' },
  resultPanel: { flex: 1, paddingHorizontal: tvSize(30), paddingVertical: tvSize(22) },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tvSize(12), marginBottom: tvSize(12), minHeight: tvSize(58) },
  resultHeaderLeft: { flex: 1, minWidth: 0 },
  modeTabRow: { flexDirection: 'row', alignItems: 'center', gap: tvSize(10) },
  modeTab: { minHeight: tvSize(36), borderRadius: 999, paddingHorizontal: tvSize(16), alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  modeTabText: { fontWeight: '800', fontSize: tvFont(16) },
  resultContent: { paddingBottom: tvSize(20) },
  footer: { alignItems: 'center', paddingVertical: tvSize(18) },
  line: { marginTop: tvSize(6) },
  error: { marginBottom: tvSize(12) },
  sourceTabWrap: { marginBottom: tvSize(12), flexGrow: 0 },
  sourceTabContent: { flexDirection: 'row', gap: tvSize(8), alignItems: 'center', minHeight: tvSize(42), paddingHorizontal: tvSize(4), paddingRight: tvSize(10) },
  sourceTab: { minHeight: tvSize(34), borderRadius: 999, paddingHorizontal: tvSize(15), alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  sourceTabText: { fontWeight: '700' },
  sourceTabTextActive: { fontWeight: '800' },
  sourceTabTextFocused: { fontWeight: '900' },
  singerRowWrap: {
    height: SINGER_ITEM_SIZE,
    paddingBottom: tvSize(10),
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(12),
  },
  singerMainCard: {
    flex: 1,
    height: tvSize(78),
    borderRadius: tvSize(18),
    paddingHorizontal: tvSize(16),
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(14),
    borderWidth: 2,
  },
  singerAvatarBox: {
    width: tvSize(54),
    height: tvSize(54),
    borderRadius: tvSize(27),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    flexShrink: 0,
  },
  singerAvatarImg: {
    width: '100%',
    height: '100%',
  },
  singerInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: tvSize(4),
  },
  singerMetaText: {
    fontSize: tvFont(14),
  },
  singerFollowBtn: {
    minWidth: tvSize(112),
    height: tvSize(44),
    borderRadius: 999,
    paddingHorizontal: tvSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    flexShrink: 0,
  },
  singerFollowText: {
    fontWeight: '800',
  },
  songlistContainer: {
    flex: 1,
    minHeight: 0,
  },
  songlistContent: {
    paddingHorizontal: tvSize(4),
    paddingTop: tvSize(6),
    paddingBottom: tvSize(20),
  },
  songlistRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  songlistCard: {
    borderRadius: tvTokens.radiusLg,
    borderWidth: 2,
    overflow: 'hidden',
  },
  songlistCardFocused: {
    transform: [{ scale: 1.025 }],
  },
  songlistArt: {
    width: '100%',
    borderRadius: tvSize(12),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  songlistArtImg: {
    width: '100%',
    height: '100%',
  },
  songlistArtOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.10)',
  },
  songlistArtGlyph: {
    fontSize: tvFont(44),
    fontWeight: '900',
    color: 'rgba(255,255,255,0.72)',
  },
  songlistSourceBadge: {
    position: 'absolute',
    top: tvSize(6),
    left: tvSize(6),
    paddingHorizontal: tvSize(7),
    paddingVertical: tvSize(2),
    borderRadius: 999,
    backgroundColor: 'rgba(8,10,18,0.72)',
  },
  songlistSourceBadgeText: {
    fontSize: tvFont(11),
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  songlistCardTitle: {
    marginTop: tvSize(8),
    fontSize: tvFont(16),
    lineHeight: tvFont(21),
    fontWeight: '700',
  },
  songlistCardTitleFocused: {
    fontWeight: '900',
  },
  songlistCardMeta: {
    marginTop: tvSize(3),
    fontSize: tvFont(13),
    lineHeight: tvFont(17),
  },
  qrOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(2,3,8,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 900, elevation: 24, gap: tvSize(18), paddingHorizontal: tvSize(80) },
  qrCard: { backgroundColor: '#FFFFFF', borderRadius: tvSize(24), padding: tvSize(28), elevation: 26 },
  qrBigImage: { width: tvSize(420), height: tvSize(420) },
  qrOverlayHint: { textAlign: 'center' },
  qrUrlText: { textAlign: 'center', marginTop: tvSize(6) },
}

export default memo(TVSearch)
