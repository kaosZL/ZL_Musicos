import { memo, useEffect, useRef, useState, type ComponentRef } from 'react'
import { FlatList, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVMusicRow from '@/components/TV/TVMusicRow'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import type Focusable from '@/components/TV/Focusable'
import TVDialog, { resolveDismissedDialogRequest, type TVDialogButtonConfig, type TVDialogRequest } from '@/components/TV/TVDialog'
import { tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useMyList } from '@/store/list/hook'
import { getUserLists } from '@/utils/listManage'
import listState from '@/store/list/state'
import { useSettingValue } from '@/store/setting/hook'
import { clearListMusics, removeListMusics, addListMusics, getListMusics } from '@/core/list'
import { playList } from '@/core/player/player'
import { LIST_IDS, MUSIC_TOGGLE_MODE_LIST } from '@/config/constant'
import { pushTVPlayerScreen, pushTVSingerScreen } from '@/navigation/navigation'
import { extractPrimarySingerName } from '@/core/tvSinger'
import { updateSetting } from '@/core/common'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { tvText } from './labels'
import { createTVTabs, getMusicSubtitle, getSourceName } from './utils'
import { useTVFetchedMusicList } from './useTVFetchedMusicList'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
const ITEM_SIZE = tvSize(78)

const PLAY_MODE_LABELS: Record<string, string> = {
  listLoop: '列表循环',
  random: '随机播放',
  list: '顺序播放',
  singleLoop: '单曲循环',
  none: '播完停止',
}

function TVQueue({ componentId }: { componentId: string }) {
  const currentMusicInfo = usePlayerMusicInfo()
  const fetchedMusicList = useTVFetchedMusicList()
  const playMode = useSettingValue('player.togglePlayMethod')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const playModeFocus = useTVFocusRef()
  const clearFocus = useTVFocusRef()
  const addAllFocus = useTVFocusRef()
  const firstQueueFocus = useTVFocusRef()
  const activeTabFocus = useRef<FocusNode>(null)
  const tabRefresh = useTVFocusRefresh()
  const getActiveTabHandle = () => (activeTabFocus.current ? findNodeHandle(activeTabFocus.current) : null)
  const listRef = useRef<FlatList<LX.Music.MusicInfo>>(null)
  const queueRefs = useRef<FocusRefMap>({})
  const notifiedQueueNodes = useRef<FocusRefMap>({})
  const [localDialog, setLocalDialog] = useState<TVDialogRequest | null>(null)

  // 加歌到自建歌单：前后快照对比，如实区分「新加 / 已存在 / 未写入」。
  // 注：musicInfos/label 必须走参数传入（旧版从 songlistDialog 状态里取，
  // 但那个状态在弹窗改为 localDialog 后已无人写入，守卫直接 return →
  // 按 OK 变成完全空操作、连结果弹窗都没有，09-20 老板实测发现）
  // 加歌位置：默认加到最前（新歌置顶更好找，09-20 需求）；弹窗里可一键切换
  const [addPosition, setAddPosition] = useState<'top' | 'bottom'>('top')

  const handleAddToSonglist = async(listId: string, musicInfos: LX.Music.MusicInfo[], label: string, position: 'top' | 'bottom' = 'top') => {
    try {
      const before = await getListMusics(listId)
      const beforeIds = new Set(before.map(m => m.id))
      const alreadyCount = musicInfos.filter(m => beforeIds.has(m.id)).length
      await addListMusics(listId, musicInfos, position === 'top' ? 'top' : 'bottom')
      const after = await getListMusics(listId)
      const afterIds = new Set(after.map(m => m.id))
      const newlyLanded = musicInfos.filter(m => afterIds.has(m.id) && !beforeIds.has(m.id)).length
      if (newlyLanded === 0 && alreadyCount === musicInfos.length) {
        showLocalDialog({
          title: '无需重复添加',
          message: `「${label}」的 ${musicInfos.length} 首都已在这个歌单里（现共 ${after.length} 首）`,
          buttons: [{ label: '确定', tone: 'primary' }],
        })
        return
      }
      if (newlyLanded + alreadyCount < musicInfos.length) {
        showLocalDialog({
          title: '部分未写入',
          message: `${musicInfos.length - newlyLanded - alreadyCount} 首未写入，歌单现共 ${after.length} 首，可到「我的歌单」核对`,
          buttons: [{ label: '确定', tone: 'primary' }],
        })
        return
      }
      showLocalDialog({
        title: '添加成功',
        message: `已添加 ${newlyLanded} 首${alreadyCount ? `（${alreadyCount} 首已存在跳过）` : ''}，歌单现共 ${after.length} 首`,
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    } catch (err) {
      showLocalDialog({
        title: '添加失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }

  const openSonglistPicker = async(musicInfos: LX.Music.MusicInfo[], label: string, nextPosition?: 'top' | 'bottom') => {
    try {
      const lists = await getUserLists()
      // 「我的收藏」常驻第一项（09-20 需求）：上游一直有这个列表，之前 TV 端没有任何收藏入口
      const loveCount = (await getListMusics(LIST_IDS.LOVE)).length
      // 只展示最近创建的几个：弹窗按钮太多难选；自动命名的歌单名几乎一样，
      // 按钮里必须带歌曲数才能分出哪张是哪张（老板 09-19 实测：加完歌不知道加到哪张了）
      const maxButtons = 5
      const start = Math.max(0, lists.length - maxButtons)
      const visible = lists.slice(start)
      const counted = await Promise.all(visible.map(async(list) => ({
        id: list.id,
        name: list.name,
        count: (await getListMusics(list.id)).length,
      })))
      // 位置必须走参数：递归重开弹窗时若从 state 闭包回读，读到的还是本次渲染的旧值，
      // 「改为加到末尾」当场不生效（只有取消后重开才对）
      const position = nextPosition ?? addPosition
      const positionLabel = position === 'top' ? '最前（新歌置顶）' : '末尾'
      showLocalDialog({
        title: '选择要添加到的歌单',
        message: `将「${label}」${musicInfos.length > 1 ? `（${musicInfos.length} 首）` : ''}添加到【${positionLabel}】${lists.length > visible.length ? `，共 ${lists.length} 个歌单仅列出最近 ${visible.length} 个` : ''}`,
        buttons: [
          {
            label: `❤ 我的收藏（${loveCount} 首）`,
            tone: 'primary' as const,
            onPress: () => { void handleAddToSonglist(LIST_IDS.LOVE, musicInfos, label, position) },
          },
          ...counted.map(item => ({
            label: `${item.name}（${item.count} 首）`,
            tone: 'primary' as const,
            onPress: () => { void handleAddToSonglist(item.id, musicInfos, label, position) },
          })),
          {
            label: `📍 改为加到${position === 'top' ? '末尾' : '最前'}`,
            tone: 'dark' as const,
            onPress: () => {
              const toggled = position === 'top' ? 'bottom' : 'top'
              setAddPosition(toggled)
              void openSonglistPicker(musicInfos, label, toggled)
            },
          },
          { label: '取消', tone: 'dark' as const },
        ],
      })
    } catch {
      showLocalDialog({
        title: '获取歌单失败',
        message: '无法读取歌单列表',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }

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
      setSelectedIndex(playingIndex)
      requestAnimationFrame(() => {
        listRef.current?.scrollToOffset({ offset: Math.max(0, playingIndex * ITEM_SIZE - ITEM_SIZE * 2), animated: false })
      })
    }
  }, [currentMusicInfo.id, fetchedMusicList])

  useEffect(() => {
    if (!fetchedMusicList.length) {
      setSelectedIndex(0)
      return
    }
    if (selectedIndex >= fetchedMusicList.length) setSelectedIndex(fetchedMusicList.length - 1)
  }, [selectedIndex, fetchedMusicList.length])

  const selectedMusicInfo = fetchedMusicList[selectedIndex] ?? null
  const getQueueItemKey = (item: LX.Music.MusicInfo, index: number) => `${item.id}_${index}`
  const getQueueHandle = (key?: string | null) => key && queueRefs.current[key] ? findNodeHandle(queueRefs.current[key]) : null
  const bindQueueRef = (key: string, syncFirst = false) => (node: FocusNode) => {
    queueRefs.current[key] = node
    if (!node) return
    const needSyncFirst = syncFirst && firstQueueFocus.ref.current !== node
    if (needSyncFirst) firstQueueFocus.ref.current = node as any
    const freshNode = notifiedQueueNodes.current[key] !== node
    if (freshNode) notifiedQueueNodes.current[key] = node
    if (freshNode || needSyncFirst) tabRefresh()
  }

  const handleQueueFocus = (index: number) => {
    setSelectedIndex(index)
    listRef.current?.scrollToOffset({ offset: index === 0 ? 0 : Math.max(0, index * ITEM_SIZE - ITEM_SIZE), animated: true })
  }

  const handlePlayNow = async(index: number) => {
    const item = fetchedMusicList[index]
    if (!item) return
    await playList(LIST_IDS.TEMP, index)
    pushTVPlayerScreen(componentId)
  }

  const showLocalDialog = (request: TVDialogRequest) => {
    setLocalDialog(request)
  }

  const handleRemoveMusic = (item: LX.Music.MusicInfo, _index: number) => {
    const primarySinger = extractPrimarySingerName(item.singer)
    const buttons: TVDialogButtonConfig[] = [
      { label: '加入我的歌单', tone: 'primary', onPress: () => { void openSonglistPicker([item], item.name ?? '未知歌曲') } },
    ]
    if (primarySinger) {
      buttons.push({
        label: `查看歌手：${primarySinger}`,
        tone: 'dark',
        onPress: () => {
          pushTVSingerScreen(componentId, {
            name: primarySinger,
            source: item.source === 'wy' ? 'wy' : 'tx',
            from: '播放列表',
          })
        },
      })
    }
    buttons.push(
      { label: '从播放列表删除', tone: 'danger', onPress: () => { void removeListMusics(LIST_IDS.TEMP, [item.id]) } },
      { label: '取消', tone: 'dark' },
    )
    showLocalDialog({
      title: item.name ?? '未知歌曲',
      message: '选择要执行的操作',
      buttons,
    })
  }

  const handleClear = () => {
    showLocalDialog({
      title: '清空播放列表',
      message: `确定清空全部 ${fetchedMusicList.length} 首歌曲吗？`,
      buttons: [
        { label: '取消', tone: 'dark' },
        { label: '清空', tone: 'danger', autoFocus: true, onPress: () => { void clearListMusics([LIST_IDS.TEMP]) } },
      ],
    })
  }

  const handleCyclePlayMode = () => {
    const currentIndex = MUSIC_TOGGLE_MODE_LIST.indexOf(playMode)
    const nextIndex = (currentIndex + 1) % MUSIC_TOGGLE_MODE_LIST.length
    updateSetting({ 'player.togglePlayMethod': MUSIC_TOGGLE_MODE_LIST[nextIndex] })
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
      if (selectedMusicInfo) void handlePlayNow(selectedIndex)
    },
  }, componentId)

  const palette = useTVTheme()
  const playModeHandle = playModeFocus.getNodeHandle() ?? undefined
  const addAllHandle = addAllFocus.getNodeHandle() ?? undefined
  const clearHandle = clearFocus.getNodeHandle() ?? undefined
  const hasQueueItems = fetchedMusicList.length > 0
  const firstQueueHandle = hasQueueItems ? (firstQueueFocus.getNodeHandle() ?? undefined) : undefined

  return (
    <TVAppleScaffold image={currentMusicInfo.pic}>
      <TVTopTabs items={createTVTabs(componentId, 'queue')} activeId="queue" backComponentId={componentId} nextFocusDown={playModeHandle ?? firstQueueHandle} activeTabRef={activeTabFocus} onActiveTabReady={tabRefresh} />
      <View style={styles.root}>
        <TVGlassPanel style={styles.listPanel}>
          <View style={styles.header}>
            <View>
              <TVText variant="pageTitle" style={styles.title}>播放列表</TVText>
              <TVText variant="body" color={palette.subtext} style={styles.subtitle}>{fetchedMusicList.length} 首 · {playModeLabel}</TVText>
            </View>
            <View style={styles.actions}>
              <TVButton ref={playModeFocus.ref as any} label={`模式: ${playModeLabel}`} tone="dark" onPress={handleCyclePlayMode} hasTVPreferredFocus nextFocusUp={getActiveTabHandle() ?? playModeHandle} nextFocusLeft={playModeHandle} nextFocusRight={addAllHandle ?? playModeHandle} nextFocusDown={hasQueueItems ? firstQueueHandle : playModeHandle} />
              <TVButton ref={addAllFocus.ref as any} label="全部加入歌单" tone={fetchedMusicList.length ? 'ghost' : 'dark'} onPress={() => { void openSonglistPicker(fetchedMusicList, `播放列表全部 ${fetchedMusicList.length} 首`) }} nextFocusUp={getActiveTabHandle() ?? addAllHandle} nextFocusLeft={playModeHandle ?? addAllHandle} nextFocusRight={clearHandle ?? addAllHandle} nextFocusDown={hasQueueItems ? firstQueueHandle : addAllHandle} />
              <TVButton ref={clearFocus.ref as any} label={tvText.clearList} tone={fetchedMusicList.length ? 'ghost' : 'dark'} onPress={handleClear} nextFocusUp={getActiveTabHandle() ?? clearHandle} nextFocusLeft={addAllHandle ?? clearHandle} nextFocusRight={clearHandle} nextFocusDown={hasQueueItems ? firstQueueHandle : clearHandle} />
            </View>
          </View>
          <FlatList
            ref={listRef}
            data={fetchedMusicList}
            showsVerticalScrollIndicator={false}
            keyExtractor={getQueueItemKey}
            getItemLayout={(_, index) => ({ length: ITEM_SIZE, offset: ITEM_SIZE * index, index })}
            removeClippedSubviews={false}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={<TVText variant="meta">{tvText.emptyQueueHint}</TVText>}
            ListHeaderComponent={fetchedMusicList.length ? (
              <TVText variant="caption" color={palette.dimText} style={styles.hint}>{queueHint}</TVText>
            ) : null}
            renderItem={({ item, index }) => {
              const itemKey = getQueueItemKey(item, index)
              const prevKey = fetchedMusicList[index - 1] ? getQueueItemKey(fetchedMusicList[index - 1], index - 1) : null
              const nextKey = fetchedMusicList[index + 1] ? getQueueItemKey(fetchedMusicList[index + 1], index + 1) : null
              const selfHandle = getQueueHandle(itemKey) ?? undefined
              const isLast = index === fetchedMusicList.length - 1
              const isCurrentPlaying = currentMusicInfo.id === item.id
              return (
                <TVMusicRow
                  ref={bindQueueRef(itemKey, index === 0) as any}
                  index={index}
                  title={item.name ?? tvText.unknownSong}
                  subtitle={getMusicSubtitle(item)}
                  meta={item.interval ?? getSourceName(item.source)}
                  badge={isCurrentPlaying ? '▶ 正在播放' : undefined}
                  lazyMusicInfo={item as unknown as LX.Music.MusicInfoOnline}
                  active={isCurrentPlaying || selectedIndex === index}
                  onFocus={() => { handleQueueFocus(index) }}
                  onPress={() => { void handlePlayNow(index) }}
                  onLongPress={() => { handleRemoveMusic(item, index) }}
                  nextFocusUp={index === 0 ? (playModeHandle ?? getActiveTabHandle() ?? selfHandle) : (getQueueHandle(prevKey) ?? undefined)}
                  nextFocusLeft={selfHandle}
                  nextFocusRight={selfHandle}
                  nextFocusDown={isLast ? selfHandle : (getQueueHandle(nextKey) ?? undefined)}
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
        onDismiss={() => {
          const closing = localDialog
          setLocalDialog(prev => resolveDismissedDialogRequest(prev, closing))
          closing?.onDismiss?.()
        }}
      />
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  root: { flex: 1 },
  listPanel: { flex: 1, paddingHorizontal: 34, paddingVertical: 30 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 24 },
  title: { fontSize: 48, lineHeight: 56 },
  subtitle: { marginTop: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { marginBottom: 12, textAlign: 'center' },
  listContent: { paddingBottom: 28 },
}

export default memo(TVQueue)
