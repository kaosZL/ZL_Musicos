import { memo, useCallback, useEffect, useMemo, useRef, type ComponentRef } from 'react'
import { FlatList, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVSubPageHeader from '@/components/TV/TVSubPageHeader'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVMusicRow from '@/components/TV/TVMusicRow'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import type Focusable from '@/components/TV/Focusable'
import TVDialog from '@/components/TV/TVDialog'
import { showTVToast } from '@/components/TV/TVToast'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { computeTVListRevealOffset } from './tvListScrollLogic'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useMyList } from '@/store/list/hook'
import listState from '@/store/list/state'
import { useSettingValue } from '@/store/setting/hook'
import { playList } from '@/core/player/player'
import { LIST_IDS, MUSIC_TOGGLE_MODE_LIST } from '@/config/constant'
import { pushTVPlayerScreen } from '@/navigation/navigation'
import { useNavigationScreenVisible } from '@/navigation/hooks'
import { updateSetting } from '@/core/common'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { dot, tvText } from './labels'
import { getMusicSubtitle, getSourceName } from './utils'
import { useTVFetchedMusicList } from './useTVFetchedMusicList'
import { useTVQueueDialogActions } from './useTVQueueDialogActions'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
const ITEM_SIZE = tvSize(78)
const getQueueItemLayout = (_: unknown, index: number) => ({
  length: ITEM_SIZE,
  offset: ITEM_SIZE * index,
  index,
})

interface QueueSongRowActions {
  onFocusIndex: (index: number) => void
  onPressIndex: (index: number) => void
  onLongPressItem: (item: LX.Music.MusicInfo, index: number) => void
}

const QueueSongRow = memo(({
  item,
  index,
  isCurrentPlaying,
  bindRef,
  actionsRef,
  nextFocusUp,
  nextFocusLeft,
  nextFocusRight,
  nextFocusDown,
}: {
  item: LX.Music.MusicInfo
  index: number
  isCurrentPlaying: boolean
  bindRef: (node: FocusNode) => void
  actionsRef: React.MutableRefObject<QueueSongRowActions>
  nextFocusUp?: number
  nextFocusLeft?: number
  nextFocusRight?: number
  nextFocusDown?: number
}) => {
  const handleTVFocusChange = useCallback((focused: boolean) => {
    if (focused) actionsRef.current.onFocusIndex(index)
  }, [actionsRef, index])
  const handlePress = useCallback(() => {
    actionsRef.current.onPressIndex(index)
  }, [actionsRef, index])
  const handleLongPress = useCallback(() => {
    actionsRef.current.onLongPressItem(item, index)
  }, [actionsRef, index, item])

  return (
    <TVMusicRow
      ref={bindRef as any}
      skipNativeFocus
      index={index}
      title={item.name ?? tvText.unknownSong}
      subtitle={getMusicSubtitle(item)}
      meta={item.interval ?? getSourceName(item.source)}
      badge={isCurrentPlaying ? '▶ 正在播放' : undefined}
      lazyMusicInfo={item as unknown as LX.Music.MusicInfoOnline}
      active={isCurrentPlaying}
      onTVFocusChange={handleTVFocusChange}
      onPress={handlePress}
      onLongPress={handleLongPress}
      nextFocusUp={nextFocusUp}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      nextFocusDown={nextFocusDown}
    />
  )
})

const PLAY_MODE_LABELS: Record<string, string> = {
  listLoop: '列表循环',
  random: '随机播放',
  list: '顺序播放',
  singleLoop: '单曲循环',
  none: '播完停止',
}

function TVQueue({ componentId }: { componentId: string }) {
  const screenVisible = useNavigationScreenVisible(componentId)
  const currentMusicInfo = usePlayerMusicInfo(screenVisible)
  const fetchedMusicList = useTVFetchedMusicList()
  const playMode = useSettingValue('player.togglePlayMethod')
  const showTouchBack = !!useSettingValue('tv.showTouchBackButton')
  const selectedIndexRef = useRef(0)
  const playModeFocus = useTVFocusRef()
  const clearFocus = useTVFocusRef()
  const addAllFocus = useTVFocusRef()
  const firstQueueFocus = useTVFocusRef()
  const headerBackRef = useRef<FocusNode>(null)
  const tabRefresh = useTVFocusRefresh()
  const getHeaderBackHandle = () => (showTouchBack && headerBackRef.current ? findNodeHandle(headerBackRef.current) : null)
  const listRef = useRef<FlatList<LX.Music.MusicInfo>>(null)
  const listScrollYRef = useRef(0)
  const listViewportHRef = useRef(0)
  const queueRefs = useRef<FocusRefMap>({})
  const queueRefCbs = useRef<Record<string, (node: FocusNode) => void>>({})
  const notifiedQueueNodes = useRef<FocusRefMap>({})
  const {
    localDialog,
    handleDismissDialog,
    openSonglistPicker,
    openTrackActionMenu,
    openClearQueueConfirm,
  } = useTVQueueDialogActions(componentId)

  // 页面挂载后补一次延迟刷新，确保所有按钮/行的 nextFocus 句柄就位（
  // 首次渲染时 ref 为空 → getNodeHandle 返回 null → nextFocusUp 为 undefined → 引擎找不到目标）
  const mountRefreshRef = useRef(false)
  useEffect(() => {
    if (mountRefreshRef.current) return
    mountRefreshRef.current = true
    const timer = setTimeout(() => { tabRefresh() }, 350)
    return () => { clearTimeout(timer) }
  }, [tabRefresh])

  useTVNavigationBack(componentId)

  // 进入页面时自动滚动到当前播放歌曲（仅首次定位）：
  // deps 不能带整个 fetchedMusicList——本页删歌、外部改 TEMP 都会重跑，
  // 把视图从用户所在位置猛地拽回播放歌曲处并重置选中态
  const locatedRef = useRef(false)
  useEffect(() => {
    if (locatedRef.current) return
    if (!fetchedMusicList.length || !currentMusicInfo.id) return
    const playingIndex = fetchedMusicList.findIndex(m => m.id === currentMusicInfo.id)
    if (playingIndex >= 0) {
      locatedRef.current = true
      selectedIndexRef.current = playingIndex
      requestAnimationFrame(() => {
        const initOffset = Math.max(0, playingIndex * ITEM_SIZE - ITEM_SIZE * 2)
        listScrollYRef.current = initOffset
        listRef.current?.scrollToOffset({ offset: initOffset, animated: false })
      })
    }
  }, [currentMusicInfo.id, fetchedMusicList])

  useEffect(() => {
    if (!fetchedMusicList.length) {
      selectedIndexRef.current = 0
      return
    }
    if (selectedIndexRef.current >= fetchedMusicList.length) {
      selectedIndexRef.current = fetchedMusicList.length - 1
    }
  }, [fetchedMusicList.length])

  const getQueueItemKey = (item: LX.Music.MusicInfo, index: number) => `${item.id}_${index}`
  const getQueueHandle = (key?: string | null) => key && queueRefs.current[key] ? findNodeHandle(queueRefs.current[key]) : null
  const bindQueueRef = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let cb = queueRefCbs.current[cacheKey]
    if (!cb) {
      cb = (node: FocusNode) => {
        queueRefs.current[key] = node
        if (!node) return
        const needSyncFirst = syncFirst && firstQueueFocus.ref.current !== node
        if (needSyncFirst) firstQueueFocus.ref.current = node as any
        const freshNode = notifiedQueueNodes.current[key] !== node
        if (freshNode) notifiedQueueNodes.current[key] = node
        if (freshNode || needSyncFirst) tabRefresh()
      }
      queueRefCbs.current[cacheKey] = cb
    }
    return cb
  }

  const handleQueueFocus = useCallback((index: number) => {
    selectedIndexRef.current = index
    const nextOffset = computeTVListRevealOffset({
      index,
      itemSize: ITEM_SIZE,
      scrollY: listScrollYRef.current,
      viewportHeight: listViewportHRef.current,
    })
    if (nextOffset !== null) {
      listScrollYRef.current = nextOffset
      listRef.current?.scrollToOffset({ offset: nextOffset, animated: true })
    }
  }, [])

  const handlePlayNow = async(index: number) => {
    const item = fetchedMusicList[index]
    if (!item) return
    await playList(LIST_IDS.TEMP, index)
    pushTVPlayerScreen(componentId)
  }

  const handleRemoveMusic = (item: LX.Music.MusicInfo, _index: number) => {
    openTrackActionMenu(item, '播放列表')
  }

  const handleClear = () => {
    openClearQueueConfirm(fetchedMusicList.length)
  }

  const handleCyclePlayMode = () => {
    const currentIndex = MUSIC_TOGGLE_MODE_LIST.indexOf(playMode)
    const nextIndex = (currentIndex + 1) % MUSIC_TOGGLE_MODE_LIST.length
    const nextMode = MUSIC_TOGGLE_MODE_LIST[nextIndex]
    updateSetting({ 'player.togglePlayMethod': nextMode })
    showTVToast(`播放模式：${PLAY_MODE_LABELS[nextMode] ?? '列表循环'}`)
  }

  const playModeLabel = PLAY_MODE_LABELS[playMode] ?? '列表循环'

  // 队列的出处：从「我的歌单」播进来的话，tempListMeta.id 就是那个歌单的 id。
  // 显示出来用户才能确认「我现在放的到底是不是我那张歌单」。
  const myLists = useMyList()
  const queueSourceName = myLists.find(l => l.id === listState.tempListMeta.id)?.name
  const queueHint = `${queueSourceName ? `${tvText.queueFromSonglist}「${queueSourceName}」 · ` : ''}OK 播放歌曲 · 长按 OK 加入歌单/删除`

  useTVRemoteActions({
    playPause: () => {
      if (currentMusicInfo.id) {
        pushTVPlayerScreen(componentId)
        return
      }
      const idx = selectedIndexRef.current
      if (fetchedMusicList[idx]) void handlePlayNow(idx)
    },
  }, componentId)

  const palette = useTVTheme()
  const playModeHandle = playModeFocus.getNodeHandle() ?? undefined
  const addAllHandle = addAllFocus.getNodeHandle() ?? undefined
  const clearHandle = clearFocus.getNodeHandle() ?? undefined
  const hasQueueItems = fetchedMusicList.length > 0
  const firstQueueHandle = hasQueueItems ? (firstQueueFocus.getNodeHandle() ?? undefined) : undefined

  const headerBackHandle = getHeaderBackHandle() ?? undefined
  const rowActionsRef = useRef<QueueSongRowActions>({
    onFocusIndex: handleQueueFocus,
    onPressIndex: idx => { void handlePlayNow(idx) },
    onLongPressItem: handleRemoveMusic,
  })
  rowActionsRef.current.onFocusIndex = handleQueueFocus
  rowActionsRef.current.onPressIndex = idx => { void handlePlayNow(idx) }
  rowActionsRef.current.onLongPressItem = handleRemoveMusic

  const handleListScroll = useCallback((event: { nativeEvent: { contentOffset: { y: number } } }) => {
    listScrollYRef.current = event.nativeEvent.contentOffset.y
  }, [])
  const handleListLayout = useCallback((event: { nativeEvent: { layout: { height: number } } }) => {
    listViewportHRef.current = event.nativeEvent.layout.height
  }, [])
  const listEmpty = useMemo(() => <TVText variant="meta">{tvText.emptyQueueHint}</TVText>, [])
  const listHeader = useMemo(() => (hasQueueItems ? (
    <TVText variant="caption" color={palette.dimText} style={styles.hint}>{queueHint}</TVText>
  ) : null), [hasQueueItems, palette.dimText, queueHint])

  return (
    <TVAppleScaffold image={currentMusicInfo.pic}>
      <TVSubPageHeader
        componentId={componentId}
        breadcrumb={`${tvText.mySonglists}${dot}播放列表`}
        backButtonRef={headerBackRef}
        onReady={tabRefresh}
        nextFocusDown={playModeHandle ?? firstQueueHandle}
      />
      <View style={styles.root}>
        <TVGlassPanel style={styles.listPanel}>
          <View style={styles.header}>
            <View>
              <TVText variant="pageTitle" style={styles.title}>播放列表</TVText>
              <TVText variant="body" color={palette.subtext} style={styles.subtitle}>{fetchedMusicList.length} 首 · {playModeLabel}</TVText>
            </View>
            <View style={styles.actions}>
              <TVButton ref={playModeFocus.ref as any} label={`模式: ${playModeLabel}`} tone="dark" onPress={handleCyclePlayMode} hasTVPreferredFocus nextFocusUp={headerBackHandle ?? playModeHandle} nextFocusLeft={playModeHandle} nextFocusRight={addAllHandle ?? playModeHandle} nextFocusDown={hasQueueItems ? firstQueueHandle : playModeHandle} />
              <TVButton ref={addAllFocus.ref as any} label="全部加入歌单" tone={fetchedMusicList.length ? 'ghost' : 'dark'} onPress={() => { void openSonglistPicker(fetchedMusicList, `播放列表全部 ${fetchedMusicList.length} 首`) }} nextFocusUp={headerBackHandle ?? addAllHandle} nextFocusLeft={playModeHandle ?? addAllHandle} nextFocusRight={clearHandle ?? addAllHandle} nextFocusDown={hasQueueItems ? firstQueueHandle : addAllHandle} />
              <TVButton ref={clearFocus.ref as any} label={tvText.clearList} tone={fetchedMusicList.length ? 'ghost' : 'dark'} onPress={handleClear} nextFocusUp={headerBackHandle ?? clearHandle} nextFocusLeft={addAllHandle ?? clearHandle} nextFocusRight={clearHandle} nextFocusDown={hasQueueItems ? firstQueueHandle : clearHandle} />
            </View>
          </View>
          <FlatList
            ref={listRef}
            data={fetchedMusicList}
            showsVerticalScrollIndicator={false}
            keyExtractor={getQueueItemKey}
            getItemLayout={getQueueItemLayout}
            removeClippedSubviews={false}
            initialNumToRender={10}
            maxToRenderPerBatch={6}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            scrollEventThrottle={80}
            onScroll={handleListScroll}
            onLayout={handleListLayout}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={listEmpty}
            ListHeaderComponent={listHeader}
            renderItem={({ item, index }) => {
              const itemKey = getQueueItemKey(item, index)
              const prevKey = fetchedMusicList[index - 1] ? getQueueItemKey(fetchedMusicList[index - 1], index - 1) : null
              const nextKey = fetchedMusicList[index + 1] ? getQueueItemKey(fetchedMusicList[index + 1], index + 1) : null
              const selfHandle = getQueueHandle(itemKey) ?? undefined
              const isLast = index === fetchedMusicList.length - 1
              return (
                <QueueSongRow
                  item={item}
                  index={index}
                  isCurrentPlaying={currentMusicInfo.id === item.id}
                  bindRef={bindQueueRef(itemKey, index === 0)}
                  actionsRef={rowActionsRef}
                  nextFocusUp={index === 0 ? (playModeHandle ?? headerBackHandle ?? selfHandle) : (getQueueHandle(prevKey) ?? selfHandle)}
                  nextFocusLeft={selfHandle}
                  nextFocusRight={selfHandle}
                  nextFocusDown={isLast ? selfHandle : (getQueueHandle(nextKey) ?? selfHandle)}
                />
              )
            }}
          />
        </TVGlassPanel>
      </View>
      <TVDialog
        visible={!!localDialog}
        resetKey={localDialog}
        title={localDialog?.title ?? ''}
        message={localDialog?.message}
        buttons={localDialog?.buttons ?? []}
        onDismiss={() => { handleDismissDialog(localDialog) }}
      />
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  root: { flex: 1 },
  listPanel: { flex: 1, paddingHorizontal: tvSize(34), paddingVertical: tvSize(28) },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: tvSize(14), gap: tvSize(24) },
  title: { fontSize: tvFont(44), lineHeight: tvFont(52) },
  subtitle: { marginTop: tvSize(8) },
  actions: { flexDirection: 'row', alignItems: 'center', gap: tvSize(12) },
  hint: { marginBottom: tvSize(12), textAlign: 'center' },
  listContent: { paddingBottom: tvSize(28) },
}

export default memo(TVQueue)
