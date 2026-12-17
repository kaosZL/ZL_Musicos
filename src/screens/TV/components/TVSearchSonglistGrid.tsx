import { memo, useCallback, useMemo, type ComponentRef, type MutableRefObject, type RefObject } from 'react'
import { FlatList, View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import TVImage from '@/components/common/Image'
import Focusable from '@/components/TV/Focusable'
import TVButton from '@/components/TV/TVButton'
import TVText from '@/components/TV/TVText'
import { TVPosterGridSkeleton } from '@/components/TV/TVSkeleton'
import { tvFont, tvSize, tvTokens } from '@/theme/tv'
import type { TVPalette } from '@/theme/tvTheme'
import type { ListInfoItem as SonglistSearchItem } from '@/store/search/songlist/state'
import { tvText } from '../labels'
import { getSourceName } from '../utils'
import {
  formatSonglistCardMeta,
  getSonglistGridNeighbors,
  type TVSonglistGridLayout,
} from '../tvSearchSonglistLogic'

type FocusNode = ComponentRef<typeof Focusable> | null

export interface TVSearchSonglistGridProps {
  palette: TVPalette
  listRef: RefObject<FlatList<SonglistSearchItem[]>>
  rows: SonglistSearchItem[][]
  flatItems: SonglistSearchItem[]
  gridLayout: TVSonglistGridLayout
  loading: boolean
  loadingMore: boolean
  error: string
  hasMore: boolean
  hasQuery: boolean
  pendingLoadMoreRef: MutableRefObject<{ rowIndex: number, key: string, until: number } | null>
  modeSonglistHandle?: number
  activeSourceHandle?: number
  searchButtonHandle?: number
  loadMoreHandle?: number
  getSonglistKey: (item: SonglistSearchItem) => string
  getSonglistCardHandle: (key?: string | null) => number | null
  bindSonglistCardRef: (key: string, syncFirst?: boolean) => (node: FocusNode) => void
  bindLoadMoreRef: (node: FocusNode) => void
  onContainerLayout: (event: { nativeEvent: { layout: { width: number } } }) => void
  onRowFocus: (rowIndex: number) => void
  onScrollOffset?: (y: number) => void
  onViewportHeight?: (h: number) => void
  onPressItem: (item: SonglistSearchItem) => void
  onLongPressItem: (item: SonglistSearchItem) => void
  onLoadMore: () => void
}

const TVSearchSonglistGrid = ({
  palette,
  listRef,
  rows,
  flatItems,
  gridLayout,
  loading,
  loadingMore,
  error,
  hasMore,
  hasQuery,
  pendingLoadMoreRef,
  modeSonglistHandle,
  activeSourceHandle,
  searchButtonHandle,
  loadMoreHandle,
  getSonglistKey,
  getSonglistCardHandle,
  bindSonglistCardRef,
  bindLoadMoreRef,
  onContainerLayout,
  onRowFocus,
  onScrollOffset,
  onViewportHeight,
  onPressItem,
  onLongPressItem,
  onLoadMore,
}: TVSearchSonglistGridProps) => {
  const lastCardHandle = flatItems.length
    ? (getSonglistCardHandle(getSonglistKey(flatItems[flatItems.length - 1])) ?? modeSonglistHandle ?? loadMoreHandle)
    : loadMoreHandle
  const keyExtractor = useCallback((row: SonglistSearchItem[], rowIdx: number) => (
    `sl_row_${rowIdx}_${row[0] ? getSonglistKey(row[0]) : 'empty'}`
  ), [getSonglistKey])
  const getItemLayout = useCallback((_: unknown, rowIndex: number) => ({
    length: gridLayout.rowStride,
    offset: gridLayout.rowStride * rowIndex,
    index: rowIndex,
  }), [gridLayout.rowStride])
  const handleScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    onScrollOffset?.(e.nativeEvent.contentOffset.y)
  }, [onScrollOffset])
  const handleLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    onViewportHeight?.(e.nativeEvent.layout.height)
  }, [onViewportHeight])
  const handleLoadMoreFocus = useCallback((focused: boolean) => {
    if (focused && !pendingLoadMoreRef.current) listRef.current?.scrollToEnd({ animated: true })
  }, [listRef, pendingLoadMoreRef])
  const listFooter = useMemo(() => (hasMore ? (
    <View style={styles.footer}>
      <TVButton
        ref={bindLoadMoreRef as any}
        label={loadingMore ? tvText.loading : '加载更多歌单'}
        tone="dark"
        onTVFocusChange={handleLoadMoreFocus}
        onPress={onLoadMore}
        nextFocusUp={lastCardHandle}
        nextFocusLeft={searchButtonHandle ?? loadMoreHandle}
        nextFocusRight={loadMoreHandle}
        nextFocusDown={loadMoreHandle}
      />
    </View>
  ) : null), [bindLoadMoreRef, handleLoadMoreFocus, hasMore, lastCardHandle, loadMoreHandle, loadingMore, onLoadMore, searchButtonHandle])

  return (
  <View style={styles.container} onLayout={onContainerLayout}>
    {error ? <TVText variant="caption" color={palette.warnText} style={styles.error}>{error}</TVText> : null}
    <FlatList
      ref={listRef}
      data={rows}
      keyExtractor={keyExtractor}
      getItemLayout={getItemLayout}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={false}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={5}
      updateCellsBatchingPeriod={50}
      scrollEventThrottle={80}
      onScroll={handleScroll}
      onLayout={handleLayout}
      contentContainerStyle={styles.content}
      ListEmptyComponent={loading ? (
        <TVPosterGridSkeleton
          columns={gridLayout.columns}
          rows={2}
          cardWidth={gridLayout.cardWidth}
          coverHeight={gridLayout.coverHeight}
          gap={gridLayout.gap}
        />
      ) : !error ? (
        <TVText variant="meta">
          {hasQuery ? '未找到匹配歌单，可换个关键词或切换音源试试' : '输入歌单主题或歌手名（如「周杰伦」「健身」「车载」），发现全网精选歌单'}
        </TVText>
      ) : null}
      ListFooterComponent={listFooter}
      renderItem={({ item: rowItems, index: rowIndex }) => (
        <View style={[styles.row, { gap: gridLayout.gap, height: gridLayout.rowStride, paddingBottom: gridLayout.rowGap }]}>
          {rowItems.map((item, colIndex) => {
            const flatIndex = rowIndex * gridLayout.columns + colIndex
            const key = getSonglistKey(item)
            const selfHandle = getSonglistCardHandle(key) ?? undefined
            const neighbors = getSonglistGridNeighbors(rowIndex, colIndex, flatItems.length, gridLayout.columns)
            const prevColHandle = neighbors.prevColIndex != null ? (getSonglistCardHandle(getSonglistKey(flatItems[neighbors.prevColIndex])) ?? undefined) : undefined
            const nextColHandle = neighbors.nextColIndex != null ? (getSonglistCardHandle(getSonglistKey(flatItems[neighbors.nextColIndex])) ?? undefined) : undefined
            const upHandle = neighbors.upIndex != null ? (getSonglistCardHandle(getSonglistKey(flatItems[neighbors.upIndex])) ?? undefined) : undefined
            const downHandle = neighbors.downIndex != null ? (getSonglistCardHandle(getSonglistKey(flatItems[neighbors.downIndex])) ?? undefined) : undefined
            const sourceLabel = getSourceName(item.source)
            const metaLine = formatSonglistCardMeta(item, sourceLabel)

            return (
              <Focusable
                key={key}
                ref={bindSonglistCardRef(key, flatIndex === 0) as any}
                skipNativeFocus
                style={[
                  styles.card,
                  {
                    width: gridLayout.cardWidth,
                    height: gridLayout.cardHeight,
                    padding: gridLayout.cardPad,
                    backgroundColor: palette.rowBg,
                    borderColor: palette.isLight ? palette.line : palette.border,
                  },
                ]}
                focusStyle={[
                  styles.cardFocused,
                  {
                    backgroundColor: palette.focusSurfaceBg,
                    borderColor: palette.focusRing,
                  },
                ]}
                onTVFocusChange={focused => { if (focused) onRowFocus(rowIndex) }}
                onPress={() => { onPressItem(item) }}
                onLongPress={() => { onLongPressItem(item) }}
                nextFocusLeft={neighbors.isFirstCol ? (searchButtonHandle ?? selfHandle) : (prevColHandle ?? selfHandle)}
                nextFocusRight={nextColHandle ?? selfHandle}
                nextFocusUp={neighbors.isFirstRow ? (modeSonglistHandle ?? activeSourceHandle ?? searchButtonHandle ?? selfHandle) : (upHandle ?? modeSonglistHandle ?? selfHandle)}
                nextFocusDown={neighbors.isLastRow ? (hasMore ? loadMoreHandle : selfHandle) : (downHandle ?? (hasMore ? loadMoreHandle : selfHandle))}
              >
                {focused => (
                  <>
                    <View
                      style={[
                        styles.art,
                        {
                          height: gridLayout.coverHeight,
                          backgroundColor: palette.coverSurface,
                          borderColor: focused ? palette.focusRing : palette.border,
                        },
                      ]}
                    >
                      {item.img
                        ? <TVImage url={item.img} preferredSize={280} style={styles.artImg as ImageStyle} resizeMode="cover" />
                        : <TVText style={styles.artGlyph}>♪</TVText>}
                      <View pointerEvents="none" style={[styles.artOverlay, { opacity: focused ? 0 : 1 }]} />
                      <View pointerEvents="none" style={styles.sourceBadge}>
                        <TVText variant="caption" color="#FFFFFF" style={styles.sourceBadgeText}>{sourceLabel}</TVText>
                      </View>
                    </View>
                    <TVText
                      variant="body"
                      color={focused ? palette.focusSurfaceText : palette.text}
                      style={[styles.cardTitle, focused ? styles.cardTitleFocused : null]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </TVText>
                    <TVText
                      variant="caption"
                      color={focused ? palette.focusSurfaceSubtext : palette.subtext}
                      style={styles.cardMeta}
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
  )
}

const styles: Record<string, ViewStyle | TextStyle | ImageStyle> = {
  container: { flex: 1, minHeight: 0 },
  error: { marginBottom: tvSize(12) },
  content: { paddingHorizontal: tvSize(4), paddingTop: tvSize(6), paddingBottom: tvSize(20) },
  footer: { alignItems: 'center', paddingVertical: tvSize(18) },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  card: { borderRadius: tvTokens.radiusLg, borderWidth: 2 },
  cardFocused: { transform: [{ scale: 1.025 }] },
  art: { width: '100%', borderRadius: tvSize(12), alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  artImg: { width: '100%', height: '100%', borderRadius: tvSize(11) },
  artOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: tvSize(11), backgroundColor: 'rgba(0,0,0,0.10)' },
  artGlyph: { fontSize: tvFont(44), fontWeight: '900', color: 'rgba(255,255,255,0.72)' },
  sourceBadge: { position: 'absolute', top: tvSize(6), left: tvSize(6), paddingHorizontal: tvSize(7), paddingVertical: tvSize(2), borderRadius: 999, backgroundColor: 'rgba(8,10,18,0.72)' },
  sourceBadgeText: { fontSize: tvFont(11), fontWeight: '800', letterSpacing: 0.4 },
  cardTitle: { marginTop: tvSize(8), fontSize: tvFont(16), lineHeight: tvFont(21), fontWeight: '700' },
  cardTitleFocused: {},
  cardMeta: { marginTop: tvSize(3), fontSize: tvFont(13), lineHeight: tvFont(17) },
}

export default memo(TVSearchSonglistGrid)
