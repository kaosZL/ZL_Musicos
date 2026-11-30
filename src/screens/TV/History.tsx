import { memo, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { FlatList, ScrollView, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVMusicRow from '@/components/TV/TVMusicRow'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import Focusable from '@/components/TV/Focusable'
import searchMusicState from '@/store/search/music/state'
import { tvColors, tvFont, tvSize } from '@/theme/tv'
import { getBoardsList } from '@/core/leaderboard'
import { getBoardCovers, getCachedBoardCovers } from '@/core/boardCovers'
import leaderboardState, { type BoardItem } from '@/store/leaderboard/state'
import { pushTVDetailScreen, pushTVPlayerScreen } from '@/navigation/navigation'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { focusTVTargetByRef } from '@/components/TV/tvFocusManager'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { dot, tvText } from './labels'
import { createTVTabs, getSourceName } from './utils'
import { getData, saveData } from '@/plugins/storage'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
const ITEM_SIZE = tvSize(78)

function TVHistory({ componentId }: { componentId: string }) {
  const currentMusicInfo = usePlayerMusicInfo()
  const [boards, setBoards] = useState<BoardItem[]>([])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [loadingText, setLoadingText] = useState(tvText.loading + tvText.hotChart)
  const playerFocus = useTVFocusRef()
  const firstBoardFocus = useTVFocusRef()
  const activeTabFocus = useRef<FocusNode>(null)
  const listRef = useRef<FlatList<BoardItem>>(null)
  const boardRefs = useRef<FocusRefMap>({})
  const notifiedBoardNodes = useRef<FocusRefMap>({})
  const queueFocusRefresh = useTVFocusRefresh()
  // 首次加载焦点补偿只做一次（见 load effect 内注释）
  const initialFocusDoneRef = useRef(false)

  useTVNavigationBack(componentId)
  const [sourceSel, setSourceSel] = useState<string>(leaderboardState.sources[0] ?? '')
  const boardSource = sourceSel as typeof leaderboardState.sources[0]
  const [boardCovers, setBoardCovers] = useState<Record<string, string>>(() => (boardSource ? getCachedBoardCovers(boardSource) : {}))
  const sourceRefs = useRef<FocusRefMap>({})
  const sourceOptions = useMemo(() => searchMusicState.sources.filter(s => s !== 'all'), [searchMusicState.sources])
  const sourceTabs = useMemo(() => sourceOptions.map(s => ({ id: s, label: getSourceName(s) ?? s })), [sourceOptions])
  // 首选源持久化（09-22 老板需求）：排行榜页选过的源记住，首页推荐架跟随同一源
  useEffect(() => {
    void getData<string>('tv_board_source').then(saved => {
      if (saved && (sourceOptions as readonly string[]).includes(saved) && saved !== sourceSel) setSourceSel(saved)
    }).catch(() => { })
  }, [])
  const getSourceHandle = (id?: string | null) => id && sourceRefs.current[id] ? findNodeHandle(sourceRefs.current[id]) : null
  const bindSourceRef = (id: string) => (node: FocusNode) => { sourceRefs.current[id] = node }
  const handleSourceChange = (newSource: string) => {
    if (newSource === sourceSel) return
    setSourceSel(newSource)
    setSelectedIndex(0)
    setLoadingText(tvText.loading + tvText.hotChart)
    void saveData('tv_board_source', newSource).catch(() => { })
  }
  const selectedBoard = boards[selectedIndex] ?? null

  useEffect(() => {
    let mounted = true
    const load = async() => {
      try {
        const result = boardSource ? await getBoardsList(boardSource) : []
        if (!mounted) return
        // 复制快照：getBoardsList 返回 store 活引用，进 state 必须复制（项目铁律）
        setBoards([...result])
        setLoadingText(result.length ? '' : tvText.noAvailableCharts)
        // 焦点引擎已改为「preferred 不抢仍挂载的活动焦点」：榜单行是异步挂载的 preferred，
        // 冷加载慢时进屏初始焦点已落在顶部导航、晚到的 preferred 不再抢到首行——首次加载
        // 成功后显式补偿。切源不补偿：焦点留在源 Tab 方便连续对比，与旧版由用户自己下键一致
        if (!initialFocusDoneRef.current && result.length) {
          initialFocusDoneRef.current = true
          requestAnimationFrame(() => { void focusTVTargetByRef(firstBoardFocus.ref.current) })
        }
      } catch (err: unknown) {
        if (!mounted) return
        setBoards([])
        setLoadingText(err instanceof Error ? `${tvText.chartLoadFailed}${dot}${err.message}` : tvText.chartLoadFailed)
      }
    }
    void load()
    return () => { mounted = false }
  }, [boardSource])

  // 异步拉取各榜单官方封面（飙升榜/热歌榜/新歌榜等），会话级缓存，不阻塞榜单首屏加载
  useEffect(() => {
    if (!boardSource) return
    let mounted = true
    setBoardCovers(getCachedBoardCovers(boardSource))
    void getBoardCovers(boardSource).then(covers => {
      if (!mounted) return
      setBoardCovers(covers)
    })
    return () => { mounted = false }
  }, [boardSource])

  const getBoardKey = (item: BoardItem, index: number) => `${boardSource}_${item.bangid}_${index}`
  const getActiveTabHandle = () => activeTabFocus.current ? findNodeHandle(activeTabFocus.current) : null
  const getBoardHandle = (key?: string | null) => key && boardRefs.current[key] ? findNodeHandle(boardRefs.current[key]) : null
  const bindBoardRef = (key: string, syncFirst = false) => (node: FocusNode) => {
    boardRefs.current[key] = node
    if (!node) return
    const needSyncFirst = syncFirst && firstBoardFocus.ref.current !== node
    if (needSyncFirst) firstBoardFocus.ref.current = node as any
    const freshNode = notifiedBoardNodes.current[key] !== node
    if (freshNode) notifiedBoardNodes.current[key] = node
    if (freshNode || needSyncFirst) queueFocusRefresh()
  }

  const handleBoardFocus = (index: number) => {
    setSelectedIndex(index)
    listRef.current?.scrollToOffset({ offset: Math.max(0, index * ITEM_SIZE - ITEM_SIZE), animated: true })
  }

  const openBoard = (board = selectedBoard) => {
    if (!board || !boardSource) return
    pushTVDetailScreen(componentId, {
      type: 'board',
      id: `${boardSource}__${board.bangid}`,
      source: boardSource,
      title: board.name,
      subtitle: tvText.platformHot,
      cover: boardCovers[String(board.bangid)] ?? null,
      board,
    })
  }

  useTVRemoteActions({
    playPause: () => {
      if (currentMusicInfo.id) {
        pushTVPlayerScreen(componentId)
        return
      }
      openBoard()
    },
  }, componentId)

  return (
    <TVAppleScaffold image={currentMusicInfo.pic}>
      <TVTopTabs items={createTVTabs(componentId, 'new')} activeId="new" backComponentId={componentId} nextFocusDown={getSourceHandle(sourceTabs[0]?.id) ?? firstBoardFocus.getNodeHandle() ?? undefined} activeTabRef={activeTabFocus as any} onActiveTabReady={queueFocusRefresh} />
      <View style={styles.root}>
        <TVGlassPanel style={styles.listPanel}>
         <View style={styles.header}>
           <View>
             <TVText variant="pageTitle" style={styles.title}>{tvText.ranking}</TVText>
             <TVText variant="body" style={styles.subtitle}>{boardSource ? getSourceName(boardSource) : tvText.noMusic} · {boards.length} {tvText.charts}</TVText>
           </View>
          <View style={styles.actions}>
            <TVButton ref={playerFocus.ref as any} label={tvText.nowPlaying} tone="ghost" onPress={() => { pushTVPlayerScreen(componentId) }} />
          </View>
         </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sourceTabWrap} contentContainerStyle={styles.sourceTabContent}>
            {sourceTabs.map((tab, index) => (
              <Focusable
                key={tab.id}
                ref={bindSourceRef(tab.id) as any}
                style={[styles.sourceTab, sourceSel === tab.id && styles.sourceTabActive]}
                onPress={() => { handleSourceChange(tab.id) }}
                nextFocusLeft={getSourceHandle(sourceTabs[index - 1]?.id) ?? undefined}
                nextFocusRight={getSourceHandle(sourceTabs[index + 1]?.id) ?? undefined}
                nextFocusDown={firstBoardFocus.getNodeHandle() ?? undefined}
                nextFocusUp={getActiveTabHandle() ?? undefined}
              >
                <TVText variant="caption" style={sourceSel === tab.id ? styles.sourceTabTextActive : styles.sourceTabText}>
                  {tab.label}
                </TVText>
              </Focusable>
            ))}
          </ScrollView>
          <FlatList
            ref={listRef}
            data={boards}
            showsVerticalScrollIndicator={false}
            keyExtractor={getBoardKey}
            removeClippedSubviews={false}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={<TVText variant="meta">{loadingText}</TVText>}
            renderItem={({ item, index }) => {
              const itemKey = getBoardKey(item, index)
              const prevKey = boards[index - 1] ? getBoardKey(boards[index - 1], index - 1) : null
              const nextKey = boards[index + 1] ? getBoardKey(boards[index + 1], index + 1) : null
              return (
               <TVMusicRow
                 ref={bindBoardRef(itemKey, index === 0) as any}
                 index={index}
                 hasTVPreferredFocus={index === 0}
                 title={item.name}
                 subtitle={`${getSourceName(boardSource)}${dot}${tvText.realSongs}`}
                 meta={index === 0 ? tvText.hotChart : tvText.charts}
                 badge={index < 3 ? tvText.hotChart : undefined}
                 image={boardCovers[String(item.bangid)] ?? null}
                 artFallback="icon"
                 active={selectedIndex === index}
                 onFocus={() => { handleBoardFocus(index) }}
                 onPress={() => { openBoard(item) }}
                 nextFocusUp={index === 0 ? getSourceHandle(sourceTabs[sourceTabs.length - 1]?.id) ?? getActiveTabHandle() ?? undefined : getBoardHandle(prevKey) ?? undefined}
                 nextFocusRight={playerFocus.getNodeHandle() ?? undefined}
                 nextFocusDown={getBoardHandle(nextKey) ?? undefined}
               />
              )
            }}
          />
        </TVGlassPanel>
      </View>
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  root: { flex: 1 },
  listPanel: { flex: 1, paddingHorizontal: 34, paddingVertical: 30 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: tvSize(12), gap: tvSize(24) },
  title: { fontSize: tvFont(48), lineHeight: tvFont(56) },
  subtitle: { marginTop: tvSize(8), color: tvColors.subtext },
  actions: { flexDirection: 'row', alignItems: 'center', gap: tvSize(12) },
  listContent: { paddingBottom: tvSize(44) },
  sourceTabWrap: { marginBottom: tvSize(14), flexGrow: 0 },
  sourceTabContent: { flexDirection: 'row', gap: tvSize(8), alignItems: 'center', minHeight: tvSize(40), paddingRight: tvSize(28) },
  sourceTab: { minHeight: tvSize(30), borderRadius: 999, paddingHorizontal: tvSize(14), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: tvColors.border },
  sourceTabActive: { backgroundColor: 'rgba(0,103,192,0.25)', borderColor: tvColors.primary },
  sourceTabText: { color: tvColors.subtext },
  sourceTabTextActive: { color: tvColors.text, fontWeight: '700' },
}

export default memo(TVHistory)
