import { memo, useCallback, useMemo, type ComponentRef, type MutableRefObject, type RefObject } from 'react'
import { FlatList, View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import TVImage from '@/components/common/Image'
import Focusable from '@/components/TV/Focusable'
import TVButton from '@/components/TV/TVButton'
import TVText from '@/components/TV/TVText'
import { TVRowListSkeleton } from '@/components/TV/TVSkeleton'
import { isTVSingerFollowed, type TVSingerSummary } from '@/core/tvSinger'
import { tvFont, tvSize } from '@/theme/tv'
import type { TVPalette } from '@/theme/tvTheme'
import { tvText } from '../labels'
import { getSourceName } from '../utils'

type FocusNode = ComponentRef<typeof Focusable> | null

export interface TVSearchSingerListProps {
  palette: TVPalette
  listRef: RefObject<FlatList<TVSingerSummary>>
  singers: TVSingerSummary[]
  followedSingers: TVSingerSummary[]
  itemSize: number
  loading: boolean
  loadingMore: boolean
  error: string
  hasMore: boolean
  hasQuery: boolean
  pendingLoadMoreRef: MutableRefObject<{ index: number, key: string, until: number } | null>
  modeSingerHandle?: number
  activeSourceHandle?: number
  searchButtonHandle?: number
  loadMoreHandle?: number
  getSingerKey: (item: TVSingerSummary) => string
  getSingerRowHandle: (key?: string | null) => number | null
  getSingerFollowHandle: (key?: string | null) => number | null
  bindSingerRowRef: (key: string, syncFirst?: boolean) => (node: FocusNode) => void
  bindSingerFollowRef: (key: string) => (node: FocusNode) => void
  bindLoadMoreRef: (node: FocusNode) => void
  onFocusItem: (index: number) => void
  onScrollOffset?: (y: number) => void
  onViewportHeight?: (h: number) => void
  onPressSinger: (singer: TVSingerSummary) => void
  onLongPressSinger: (singer: TVSingerSummary) => void
  onToggleFollow: (singer: TVSingerSummary) => void
  onLoadMore: () => void
}

const TVSearchSingerList = ({
  palette,
  listRef,
  singers,
  followedSingers,
  itemSize,
  loading,
  loadingMore,
  error,
  hasMore,
  hasQuery,
  pendingLoadMoreRef,
  modeSingerHandle,
  activeSourceHandle,
  searchButtonHandle,
  loadMoreHandle,
  getSingerKey,
  getSingerRowHandle,
  getSingerFollowHandle,
  bindSingerRowRef,
  bindSingerFollowRef,
  bindLoadMoreRef,
  onFocusItem,
  onScrollOffset,
  onViewportHeight,
  onPressSinger,
  onLongPressSinger,
  onToggleFollow,
  onLoadMore,
}: TVSearchSingerListProps) => {
  const lastSingerHandle = singers.length
    ? (getSingerRowHandle(getSingerKey(singers[singers.length - 1])) ?? undefined)
    : loadMoreHandle
  const getItemLayout = useCallback((_: unknown, index: number) => ({
    length: itemSize,
    offset: itemSize * index,
    index,
  }), [itemSize])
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
        label={loadingMore ? tvText.loading : '加载更多歌手'}
        tone="dark"
        onTVFocusChange={handleLoadMoreFocus}
        onPress={onLoadMore}
        nextFocusUp={lastSingerHandle}
        nextFocusLeft={searchButtonHandle ?? loadMoreHandle}
        nextFocusRight={loadMoreHandle}
        nextFocusDown={loadMoreHandle}
      />
    </View>
  ) : null), [bindLoadMoreRef, handleLoadMoreFocus, hasMore, lastSingerHandle, loadMoreHandle, loadingMore, onLoadMore, searchButtonHandle])

  return (
  <>
    {error ? <TVText variant="caption" color={palette.warnText} style={styles.error}>{error}</TVText> : null}
    <FlatList
      ref={listRef}
      data={singers}
      keyExtractor={getSingerKey}
      getItemLayout={getItemLayout}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={false}
      initialNumToRender={8}
      maxToRenderPerBatch={6}
      windowSize={5}
      updateCellsBatchingPeriod={50}
      scrollEventThrottle={80}
      onScroll={handleScroll}
      onLayout={handleLayout}
      contentContainerStyle={styles.content}
      ListEmptyComponent={loading ? (
        <TVRowListSkeleton count={5} rowHeight={tvSize(76)} showAvatar />
      ) : !error ? (
        <TVText variant="meta">
          {hasQuery ? '未找到匹配歌手，可换个关键词试试' : '输入歌手名（支持首字母/全拼/扫码输歌），搜到的歌手可直接关注并同步到音乐馆「我的关注」'}
        </TVText>
      ) : null}
      ListFooterComponent={listFooter}
      renderItem={({ item, index }) => {
        const key = getSingerKey(item)
        const prevKey = singers[index - 1] ? getSingerKey(singers[index - 1]) : null
        const nextKey = singers[index + 1] ? getSingerKey(singers[index + 1]) : null
        const selfMainHandle = getSingerRowHandle(key) ?? undefined
        const selfFollowHandle = getSingerFollowHandle(key) ?? undefined
        const isLast = index === singers.length - 1
        const followed = isTVSingerFollowed(followedSingers, item)
        const metaParts: string[] = [getSourceName(item.source) ?? item.source.toUpperCase()]
        if (item.musicCount) metaParts.push(`${item.musicCount} 首歌曲`)
        if (item.albumCount) metaParts.push(`${item.albumCount} 张专辑`)
        if (metaParts.length === 1) metaParts.push('点击查看歌曲、专辑与详情')

        return (
          <View style={[styles.rowWrap, { height: itemSize }]}>
            <Focusable
              ref={bindSingerRowRef(key, index === 0) as any}
              skipNativeFocus
              style={[
                styles.mainCard,
                { backgroundColor: palette.rowBg, borderColor: palette.isLight ? palette.line : 'transparent' },
              ]}
              focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
              onTVFocusChange={focused => { if (focused) onFocusItem(index) }}
              onPress={() => { onPressSinger(item) }}
              onLongPress={() => { onLongPressSinger(item) }}
              nextFocusLeft={searchButtonHandle ?? selfMainHandle}
              nextFocusRight={selfFollowHandle ?? selfMainHandle}
              nextFocusUp={index === 0 ? (modeSingerHandle ?? activeSourceHandle ?? searchButtonHandle ?? selfMainHandle) : (getSingerRowHandle(prevKey) ?? selfMainHandle)}
              nextFocusDown={isLast ? (hasMore ? (loadMoreHandle ?? selfMainHandle) : selfMainHandle) : (getSingerRowHandle(nextKey) ?? selfMainHandle)}
            >
              {focused => (
                <>
                  <View style={[styles.avatarBox, { backgroundColor: palette.coverSurface, borderColor: focused ? palette.focusSurfaceBorder : palette.border }]}>
                    {item.avatar
                      ? <TVImage url={item.avatar} preferredSize={150} style={styles.avatarImg as ImageStyle} resizeMode="cover" />
                      : <TVText variant="cardTitle" color={focused ? palette.focusSurfaceAccent : palette.accentText}>{item.name.slice(0, 1)}</TVText>}
                  </View>
                  <View style={styles.infoCol}>
                    <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                      {item.name}
                    </TVText>
                    <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.metaText} numberOfLines={1}>
                      {metaParts.join(' · ')}
                    </TVText>
                  </View>
                </>
              )}
            </Focusable>

            <Focusable
              ref={bindSingerFollowRef(key) as any}
              skipNativeFocus
              style={[
                styles.followBtn,
                followed
                  ? { backgroundColor: palette.dangerBg, borderColor: palette.dangerBorder }
                  : { backgroundColor: palette.pillBg, borderColor: palette.border },
              ]}
              focusStyle={[
                styles.followFocused,
                {
                  backgroundColor: followed ? palette.focusDangerBg : palette.focusBg,
                  borderColor: palette.focusBorder,
                },
              ]}
              onTVFocusChange={focused => { if (focused) onFocusItem(index) }}
              onPress={() => { onToggleFollow(item) }}
              nextFocusLeft={selfMainHandle ?? selfFollowHandle}
              nextFocusRight={selfFollowHandle}
              nextFocusUp={index === 0 ? (modeSingerHandle ?? activeSourceHandle ?? selfFollowHandle) : (getSingerFollowHandle(prevKey) ?? getSingerRowHandle(prevKey) ?? selfFollowHandle)}
              nextFocusDown={isLast ? (hasMore ? (loadMoreHandle ?? selfFollowHandle) : selfFollowHandle) : (getSingerFollowHandle(nextKey) ?? getSingerRowHandle(nextKey) ?? selfFollowHandle)}
            >
              {focused => (
                <TVText
                  variant="caption"
                  color={focused ? (followed ? '#FFFFFF' : palette.focusText) : (followed ? palette.dangerText : palette.accentText)}
                  style={[styles.followText, focused ? styles.followTextFocused : null]}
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
  )
}

const styles: Record<string, ViewStyle | TextStyle | ImageStyle> = {
  error: { marginBottom: tvSize(12) },
  content: { paddingBottom: tvSize(20) },
  footer: { alignItems: 'center', paddingVertical: tvSize(18) },
  rowWrap: { paddingBottom: tvSize(10), flexDirection: 'row', alignItems: 'center', gap: tvSize(12) },
  mainCard: { flex: 1, height: tvSize(78), borderRadius: tvSize(18), paddingHorizontal: tvSize(16), flexDirection: 'row', alignItems: 'center', gap: tvSize(14), borderWidth: 2 },
  avatarBox: { width: tvSize(54), height: tvSize(54), borderRadius: tvSize(27), alignItems: 'center', justifyContent: 'center', borderWidth: 2, flexShrink: 0 },
  avatarImg: { width: '100%', height: '100%', borderRadius: tvSize(25) },
  infoCol: { flex: 1, minWidth: 0, gap: tvSize(4) },
  metaText: { fontSize: tvFont(14) },
  followBtn: { minWidth: tvSize(112), height: tvSize(44), borderRadius: 999, paddingHorizontal: tvSize(16), alignItems: 'center', justifyContent: 'center', borderWidth: 2, flexShrink: 0 },
  followFocused: { transform: [{ scale: 1.04 }] },
  followText: { fontWeight: '800' },
  followTextFocused: {},
}

export default memo(TVSearchSingerList)
