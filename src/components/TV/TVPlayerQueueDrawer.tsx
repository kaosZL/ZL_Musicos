import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, Text, View, type TextStyle, type ViewStyle } from 'react-native'
import { onTVRemoteEvent, setImePassthrough } from '@/utils/nativeModules/utils'
import { isActiveTVFocusScope, setTVDialogActive } from './tvFocusManager'
import { registerTVBack } from './tvBackManager'
import { isTVDialogVisible } from './TVDialog'
import { isTVPactModalVisible } from './TVPactModal'
import TVText from './TVText'
import { useTVTopSafeInset } from './useTVTopSafeInset'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVTheme, type TVPalette } from '@/theme/tvTheme'
import { getMusicSubtitle, getSourceName } from '@/screens/TV/utils'

interface Props {
  visible: boolean
  componentId: string
  queue: LX.Music.MusicInfo[]
  currentMusicId?: string | null
  playModeLabel: string
  queueSourceName?: string | null
  onPlayIndex: (index: number) => void
  onManageItem: (item: LX.Music.MusicInfo, index: number) => void
  onSaveAll: () => void
  onClearAll: () => void
  onClose: () => void
}

type FocusZone = 'actions' | 'list'

const ROW_HEIGHT = tvSize(64)
const ROW_GAP = tvSize(6)
const ROW_STRIDE = ROW_HEIGHT + ROW_GAP
const LONG_PRESS_FALLBACK_MS = 550

interface QueueDrawerRowProps {
  item: LX.Music.MusicInfo
  index: number
  focused: boolean
  isPlaying: boolean
  palette: TVPalette
  onPlayIndex: (index: number) => void
  onManageItem: (item: LX.Music.MusicInfo, index: number) => void
}

/** 独立 memo 行组件：抽屉上下移动焦点时仅重绘离开/进入的那 2 行，其余可见行直接跳过 diff */
const QueueDrawerRow = memo(({
  item,
  index,
  focused,
  isPlaying,
  palette,
  onPlayIndex,
  onManageItem,
}: QueueDrawerRowProps) => {
  const titleColor = focused
    ? palette.focusSurfaceText
    : (isPlaying ? palette.accentText : palette.text)
  const subColor = focused ? palette.focusSurfaceSubtext : palette.subtext
  const metaColor = focused
    ? palette.focusSurfaceSubtext
    : (isPlaying ? palette.accentText : palette.dimText)
  const handlePress = useCallback(() => { onPlayIndex(index) }, [index, onPlayIndex])
  const handleLongPress = useCallback(() => { onManageItem(item, index) }, [index, item, onManageItem])

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      style={[
        styles.row,
        { backgroundColor: palette.cardBg, borderColor: 'transparent' },
        isPlaying ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
        focused ? { backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder } : null,
      ]}
    >
      <View style={styles.indexCol}>
        <Text
          style={[
            styles.indexText,
            { color: focused ? palette.focusSurfaceAccent : (isPlaying ? palette.accentText : palette.dimText) },
            isPlaying || focused ? styles.indexTextBold : null,
          ]}
          numberOfLines={1}
        >
          {isPlaying ? '▶' : String(index + 1).padStart(2, '0')}
        </Text>
      </View>
      <View style={styles.infoCol}>
        <TVText
          variant="body"
          color={titleColor}
          style={[styles.songTitle, isPlaying || focused ? styles.songTitleBold : null]}
          numberOfLines={1}
        >
          {item.name || '未知歌曲'}
        </TVText>
        <TVText variant="caption" color={subColor} style={styles.songSub} numberOfLines={1}>
          {getMusicSubtitle(item)}
        </TVText>
      </View>
      <Text style={[styles.metaText, { color: metaColor }]} numberOfLines={1}>
        {isPlaying ? '播放中' : (item.interval ? item.interval : getSourceName(item.source))}
      </Text>
    </Pressable>
  )
})

/**
 * 播放页右侧毛玻璃「播放列表」抽屉（方案 C）：
 * - 打开时通过 setTVDialogActive(true) 完整隔离底层播放页按钮与直控门控，不串键、不误暂停；
 * - 自动定位并聚焦当前正在播放的歌曲；支持 OK 秒切歌、长按 OK 呼出统一二级菜单、按上进入顶部快捷操作；
 * - 返回键层级 z=240（高于播放页 z=100、低于二级弹窗 z=300），点击左侧暗遮罩同样可一键收起。
 */
const TVPlayerQueueDrawer = ({
  visible,
  componentId,
  queue,
  currentMusicId,
  playModeLabel,
  queueSourceName,
  onPlayIndex,
  onManageItem,
  onSaveAll,
  onClearAll,
  onClose,
}: Props) => {
  const palette = useTVTheme()
  const { topSafeInset } = useTVTopSafeInset()
  const [zone, setZone] = useState<FocusZone>('list')
  const [rowIdx, setRowIdx] = useState(0)
  // actionIdx: 0 = 存为歌单，1 = 清空列表
  const [actionIdx, setActionIdx] = useState<0 | 1>(0)

  const zoneRef = useRef<FocusZone>('list')
  const rowIdxRef = useRef(0)
  const actionIdxRef = useRef<0 | 1>(0)
  const queueRef = useRef(queue)
  queueRef.current = queue
  const currentIdRef = useRef(currentMusicId)
  currentIdRef.current = currentMusicId

  const callbacksRef = useRef({ onPlayIndex, onManageItem, onSaveAll, onClearAll, onClose })
  callbacksRef.current = { onPlayIndex, onManageItem, onSaveAll, onClearAll, onClose }

  const listRef = useRef<FlatList<LX.Music.MusicInfo>>(null)
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const openedAtRef = useRef(0)

  const scrollRowIntoView = (targetIndex: number, animated = true) => {
    const scroller = listRef.current
    const viewport = viewportHRef.current
    if (!scroller || viewport <= 0) return
    const margin = tvSize(12)
    const top = targetIndex * ROW_STRIDE
    const bottom = top + ROW_HEIGHT
    const y = scrollYRef.current
    if (bottom > y + viewport - margin) {
      const nextY = Math.max(0, bottom - viewport + margin)
      scrollYRef.current = nextY
      scroller.scrollToOffset({ offset: nextY, animated })
    } else if (top < y + margin) {
      const nextY = Math.max(0, top - margin)
      scrollYRef.current = nextY
      scroller.scrollToOffset({ offset: nextY, animated })
    }
  }

  // 删除或清空歌曲后列表变短时收口焦点索引，防止越界悬空
  useEffect(() => {
    if (!visible) return
    if (queue.length === 0) {
      zoneRef.current = 'actions'
      actionIdxRef.current = 0
      setZone('actions')
      setActionIdx(0)
      return
    }
    if (rowIdxRef.current >= queue.length) {
      const clamped = queue.length - 1
      rowIdxRef.current = clamped
      setRowIdx(clamped)
    }
  }, [queue.length, visible])

  useEffect(() => {
    if (!visible) return
    setImePassthrough(false)
    setTVDialogActive(true)
    openedAtRef.current = Date.now()

    const list = queueRef.current
    if (list.length > 0) {
      const activeIdx = currentIdRef.current ? list.findIndex(item => item.id === currentIdRef.current) : -1
      const initialIdx = activeIdx >= 0 ? activeIdx : 0
      zoneRef.current = 'list'
      rowIdxRef.current = initialIdx
      setZone('list')
      setRowIdx(initialIdx)
      requestAnimationFrame(() => {
        const viewport = viewportHRef.current
        const centerOffset = viewport > ROW_STRIDE
          ? Math.max(0, initialIdx * ROW_STRIDE - (viewport - ROW_HEIGHT) * 0.5)
          : Math.max(0, initialIdx * ROW_STRIDE - ROW_STRIDE * 2)
        scrollYRef.current = centerOffset
        listRef.current?.scrollToOffset({
          offset: centerOffset,
          animated: false,
        })
      })
    } else {
      zoneRef.current = 'actions'
      actionIdxRef.current = 0
      setZone('actions')
      setActionIdx(0)
    }

    let longTimer: ReturnType<typeof setTimeout> | null = null
    let longFired = false
    let selectDownInside = false
    const clearLongTimer = () => {
      if (longTimer) {
        clearTimeout(longTimer)
        longTimer = null
      }
    }

    const triggerManageCurrent = () => {
      const idx = rowIdxRef.current
      const item = queueRef.current[idx]
      if (item) callbacksRef.current.onManageItem(item, idx)
    }

    const unsub = onTVRemoteEvent(({ eventType, eventKeyAction, repeatCount }) => {
      if (!isActiveTVFocusScope(componentId) || isTVDialogVisible() || isTVPactModalVisible()) {
        clearLongTimer()
        selectDownInside = false
        return
      }

      if (eventType === 'select') {
        if (Date.now() - openedAtRef.current < 350) return
        const onSongRow = zoneRef.current === 'list' && !!queueRef.current[rowIdxRef.current]
        if (eventKeyAction === 0 && repeatCount === 0) {
          selectDownInside = true
          longFired = false
          clearLongTimer()
          if (!onSongRow) {
            selectDownInside = false
            if (zoneRef.current === 'actions' && queueRef.current.length > 0) {
              if (actionIdxRef.current === 0) callbacksRef.current.onSaveAll()
              else callbacksRef.current.onClearAll()
            }
            return
          }
          longTimer = setTimeout(() => {
            longTimer = null
            if (!selectDownInside || longFired) return
            if (!isActiveTVFocusScope(componentId) || isTVDialogVisible() || isTVPactModalVisible()) {
              selectDownInside = false
              return
            }
            longFired = true
            selectDownInside = false
            triggerManageCurrent()
          }, LONG_PRESS_FALLBACK_MS)
          return
        }
        if (eventKeyAction === 0 && repeatCount > 0 && onSongRow && selectDownInside && !longFired) {
          clearLongTimer()
          longFired = true
          selectDownInside = false
          triggerManageCurrent()
          return
        }
        if (eventKeyAction === 1) {
          clearLongTimer()
          const matched = selectDownInside
          selectDownInside = false
          if (longFired || !matched) return
          if (onSongRow) {
            callbacksRef.current.onPlayIndex(rowIdxRef.current)
          }
        }
        return
      }

      if (eventKeyAction !== 0) return

      if (eventType === 'up' || eventType === 'down' || eventType === 'left' || eventType === 'right') {
        clearLongTimer()
        selectDownInside = false
      }

      const currentQueue = queueRef.current
      if (eventType === 'up') {
        if (zoneRef.current === 'list') {
          if (rowIdxRef.current > 0) {
            const next = rowIdxRef.current - 1
            rowIdxRef.current = next
            setRowIdx(next)
            scrollRowIntoView(next)
          } else if (currentQueue.length > 0) {
            zoneRef.current = 'actions'
            actionIdxRef.current = 0
            setZone('actions')
            setActionIdx(0)
          }
        }
        return
      }

      if (eventType === 'down') {
        if (zoneRef.current === 'actions') {
          if (currentQueue.length > 0) {
            zoneRef.current = 'list'
            rowIdxRef.current = 0
            setZone('list')
            setRowIdx(0)
            scrollRowIntoView(0)
          }
          return
        }
        if (rowIdxRef.current < currentQueue.length - 1) {
          const next = rowIdxRef.current + 1
          rowIdxRef.current = next
          setRowIdx(next)
          scrollRowIntoView(next)
        }
        return
      }

      if (repeatCount > 0) return

      if (zoneRef.current === 'actions') {
        if (eventType === 'left' && actionIdxRef.current === 1) {
          actionIdxRef.current = 0
          setActionIdx(0)
        } else if (eventType === 'right' && actionIdxRef.current === 0) {
          actionIdxRef.current = 1
          setActionIdx(1)
        }
      }
    })

    const unregisterBack = registerTVBack({
      z: 240,
      componentId,
      handler: () => {
        if (isTVDialogVisible() || isTVPactModalVisible()) return false
        callbacksRef.current.onClose()
        return true
      },
    })

    return () => {
      clearLongTimer()
      setTVDialogActive(false)
      unsub()
      unregisterBack()
    }
  }, [componentId, visible])

  if (!visible) return null

  const hasItems = queue.length > 0
  const subtitle = `${queueSourceName ? `来自「${queueSourceName}」 · ` : ''}${playModeLabel}`

  return (
    <View style={styles.root}>
      {/* 左侧暗遮罩：保留专辑封面与流光氛围透出，触屏轻点即可收起抽屉 */}
      <Pressable
        focusable={false}
        onPress={onClose}
        style={[styles.scrim, { backgroundColor: palette.isLight ? 'rgba(15,23,42,0.34)' : 'rgba(2,4,10,0.52)' }]}
      />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: palette.modalCardBg,
            borderLeftColor: palette.border,
          },
          topSafeInset > 0 ? { paddingTop: topSafeInset + tvSize(14) } : null,
        ]}
      >
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <TVText variant="sectionTitle" style={styles.title}>播放列表</TVText>
            <View style={[styles.countPill, { backgroundColor: palette.accentBg, borderColor: palette.accentBorder }]}>
              <Text style={[styles.countText, { color: palette.accentText }]}>{queue.length} 首</Text>
            </View>
          </View>
          <TVText variant="caption" color={palette.subtext} numberOfLines={1}>{subtitle}</TVText>
          <TVText variant="caption" color={palette.dimText} style={styles.hint} numberOfLines={1}>
            OK 立即切歌 · 长按 OK 管理 · 返回键关闭
          </TVText>
        </View>

        {hasItems ? (
          <View style={styles.actionRow}>
            <Pressable
              onPress={onSaveAll}
              style={[
                styles.actionBtn,
                { backgroundColor: palette.pillBg, borderColor: palette.border },
                zone === 'actions' && actionIdx === 0
                  ? [styles.actionBtnFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]
                  : null,
              ]}
            >
              <Text
                style={[
                  styles.actionText,
                  { color: zone === 'actions' && actionIdx === 0 ? palette.focusText : palette.text },
                  zone === 'actions' && actionIdx === 0 ? styles.actionTextFocused : null,
                ]}
                numberOfLines={1}
              >
                全部加入歌单
              </Text>
            </Pressable>
            <Pressable
              onPress={onClearAll}
              style={[
                styles.actionBtn,
                { backgroundColor: palette.dangerBg, borderColor: palette.dangerBorder },
                zone === 'actions' && actionIdx === 1
                  ? [styles.actionBtnFocused, { backgroundColor: palette.focusDangerBg, borderColor: palette.focusBorder }]
                  : null,
              ]}
            >
              <Text
                style={[
                  styles.actionText,
                  { color: zone === 'actions' && actionIdx === 1 ? '#FFFFFF' : palette.dangerText },
                  zone === 'actions' && actionIdx === 1 ? styles.actionTextFocused : null,
                ]}
                numberOfLines={1}
              >
                清空列表
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={[styles.divider, { backgroundColor: palette.line }]} />

        <View
          style={styles.listWrap}
          onLayout={event => { viewportHRef.current = event.nativeEvent.layout.height }}
        >
          <FlatList
            ref={listRef}
            data={queue}
            keyExtractor={(item, index) => `${item.id}_${index}`}
            getItemLayout={(_, index) => ({ length: ROW_STRIDE, offset: ROW_STRIDE * index, index })}
            showsVerticalScrollIndicator={queue.length > 7}
            scrollEventThrottle={80}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            onScroll={event => { scrollYRef.current = event.nativeEvent.contentOffset.y }}
            contentContainerStyle={styles.listContent}
            extraData={`${zone}_${rowIdx}_${currentMusicId ?? ''}`}
            ListEmptyComponent={(
              <View style={styles.emptyBox}>
                <TVText variant="body" color={palette.subtext}>当前播放列表为空</TVText>
                <TVText variant="caption" color={palette.dimText}>去推荐、音乐馆或搜索页挑首歌开始播放吧</TVText>
              </View>
            )}
            renderItem={({ item, index }) => (
              <QueueDrawerRow
                item={item}
                index={index}
                focused={zone === 'list' && rowIdx === index}
                isPlaying={Boolean(currentMusicId && item.id === currentMusicId)}
                palette={palette}
                onPlayIndex={onPlayIndex}
                onManageItem={onManageItem}
              />
            )}
          />
        </View>
      </View>
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 820,
    // 必须高于 Player.tsx 封面 coverWrap(elevation=28)，且严格低于 TVDialog(48) 与 TVPactModal(60)
    elevation: 36,
    shadowColor: 'transparent',
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    width: tvSize(520),
    maxWidth: '48%',
    height: '100%',
    borderLeftWidth: 1,
    paddingTop: tvSize(28),
    paddingBottom: tvSize(22),
    paddingHorizontal: tvSize(24),
  },
  header: {
    gap: tvSize(5),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(12),
  },
  title: {
    fontSize: tvFont(28),
    lineHeight: tvFont(34),
  },
  countPill: {
    paddingHorizontal: tvSize(12),
    paddingVertical: tvSize(4),
    borderRadius: 999,
    borderWidth: 1,
  },
  countText: {
    fontSize: tvFont(13),
    fontWeight: '800',
  },
  hint: {
    fontSize: tvFont(13),
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
    marginTop: tvSize(14),
  },
  actionBtn: {
    flex: 1,
    minHeight: tvSize(42),
    paddingHorizontal: tvSize(14),
    paddingVertical: tvSize(8),
    borderRadius: tvSize(14),
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnFocused: {
    transform: [{ scale: 1.03 }],
  },
  actionText: {
    fontSize: tvFont(15),
    fontWeight: '700',
  },
  actionTextFocused: {},
  divider: {
    height: 1,
    marginTop: tvSize(14),
    marginBottom: tvSize(10),
  },
  listWrap: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingVertical: tvSize(2),
    paddingBottom: tvSize(18),
  },
  emptyBox: {
    paddingVertical: tvSize(64),
    alignItems: 'center',
    justifyContent: 'center',
    gap: tvSize(8),
  },
  row: {
    height: ROW_HEIGHT,
    marginBottom: ROW_GAP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(12),
    paddingHorizontal: tvSize(14),
    borderRadius: tvSize(14),
    borderWidth: 2,
  },
  indexCol: {
    width: tvSize(28),
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    fontSize: tvFont(14),
    fontWeight: '700',
  },
  indexTextBold: {},
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: tvSize(2),
  },
  songTitle: {
    fontSize: tvFont(17),
    lineHeight: tvFont(22),
  },
  songTitleBold: {
    fontWeight: '800',
  },
  songSub: {
    fontSize: tvFont(13),
    lineHeight: tvFont(18),
  },
  metaText: {
    fontSize: tvFont(13),
    fontWeight: '700',
    flexShrink: 0,
  },
}

export default memo(TVPlayerQueueDrawer)
