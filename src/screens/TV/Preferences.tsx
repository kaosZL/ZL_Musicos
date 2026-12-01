import { memo, useCallback, useMemo, useRef, type ComponentRef } from 'react'
import { ScrollView, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import Focusable from '@/components/TV/Focusable'
import { tvColors, tvFont, tvSize } from '@/theme/tv'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { pushTVPlayerScreen } from '@/navigation/navigation'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { debugLog } from '@/utils/nativeModules/utils'
import { createTVTabs } from './utils'
import { tvText } from './labels'
import { TV_PREFERENCE_GROUPS, type TVPreferenceItem, type TVPreferenceKey } from './tvPreferences'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>

interface SwitchRowProps {
  groupId: string
  item: TVPreferenceItem
  enabled: boolean
  isFirst: boolean
  onToggle: (item: TVPreferenceItem, next: boolean) => void
  onFocusRow: (groupId: string, itemKey: TVPreferenceKey) => void
  bindRef: (node: FocusNode) => void
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
}

const PreferenceSwitchRow = memo(({
  groupId,
  item,
  enabled,
  isFirst,
  onToggle,
  onFocusRow,
  bindRef,
  nextFocusUp,
  nextFocusDown,
  nextFocusLeft,
  nextFocusRight,
}: SwitchRowProps) => {
  const statusText = enabled ? (item.onLabel ?? '已开启') : (item.offLabel ?? '已关闭')
  const handleFocusChange = useCallback((focused: boolean) => {
    if (focused) onFocusRow(groupId, item.key)
  }, [groupId, item.key, onFocusRow])
  const handlePress = useCallback(() => {
    onToggle(item, !enabled)
  }, [enabled, item, onToggle])

  return (
    <Focusable
      ref={bindRef as any}
      style={[styles.row, enabled ? styles.rowEnabled : null]}
      focusStyle={styles.rowFocused}
      hasTVPreferredFocus={isFirst}
      onTVFocusChange={handleFocusChange}
      onPress={handlePress}
      nextFocusUp={nextFocusUp}
      nextFocusDown={nextFocusDown}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
    >
      {focused => (
        <>
          <View style={styles.rowBody}>
            <TVText variant="cardTitle" color={focused ? tvColors.focusText : tvColors.text} numberOfLines={1}>{item.title}</TVText>
            <TVText variant="caption" color={focused ? tvColors.focusSubtext : tvColors.subtext} style={styles.rowDesc} numberOfLines={2}>{item.desc}</TVText>
          </View>
          <View style={styles.rowControl}>
            <TVText
              variant="caption"
              color={focused ? (enabled ? tvColors.focusAccent : tvColors.focusSubtext) : (enabled ? tvColors.primaryHigh : tvColors.dimText)}
              style={styles.statusText}
            >
              {statusText}
            </TVText>
            <View style={[
              styles.track,
              enabled
                ? (focused ? styles.trackOnFocused : styles.trackOn)
                : (focused ? styles.trackOffFocused : styles.trackOff),
            ]}
            >
              <View style={[
                styles.thumb,
                enabled
                  ? styles.thumbOn
                  : (focused ? styles.thumbOffFocused : styles.thumbOff),
              ]}
              />
            </View>
          </View>
        </>
      )}
    </Focusable>
  )
})

function TVPreferences({ componentId }: { componentId: string }) {
  const musicInfo = usePlayerMusicInfo()
  const playerLightTheme = useSettingValue('tv.playerLightTheme')
  const showPlayerSource = useSettingValue('tv.showPlayerSource')
  const backgroundPlay = useSettingValue('tv.backgroundPlay')
  const showTouchBackButton = useSettingValue('tv.showTouchBackButton')
  const searchSystemIme = useSettingValue('tv.searchSystemIme')
  const rememberLastSource = useSettingValue('tv.rememberLastSource')
  const autoCheckUpdate = useSettingValue('tv.autoCheckUpdate')

  const values: Record<TVPreferenceKey, boolean> = useMemo(() => ({
    'tv.playerLightTheme': playerLightTheme,
    'tv.showPlayerSource': showPlayerSource,
    'tv.backgroundPlay': backgroundPlay,
    'tv.showTouchBackButton': showTouchBackButton,
    'tv.searchSystemIme': searchSystemIme,
    'tv.rememberLastSource': rememberLastSource,
    'tv.autoCheckUpdate': autoCheckUpdate,
  }), [playerLightTheme, showPlayerSource, backgroundPlay, showTouchBackButton, searchSystemIme, rememberLastSource, autoCheckUpdate])

  const flatKeys = useMemo(
    () => TV_PREFERENCE_GROUPS.flatMap(group => group.items.map(item => item.key)),
    [],
  )

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const groupTopRef = useRef<Record<string, number>>({})
  const groupListTopRef = useRef<Record<string, number>>({})
  const itemBoxRef = useRef<Record<string, { y: number, height: number }>>({})
  const itemRefs = useRef<FocusRefMap>({})
  const itemRefCallbacks = useRef<Record<string, (node: FocusNode) => void>>({})
  const notifiedNodes = useRef<FocusRefMap>({})
  const firstItemFocus = useTVFocusRef()
  const activeTabFocus = useRef<FocusNode>(null)
  const queueFocusRefresh = useTVFocusRefresh()
  const getActiveTabHandle = () => (activeTabFocus.current ? findNodeHandle(activeTabFocus.current) : null)
  const getItemHandle = (key?: string) => (key && itemRefs.current[key] ? findNodeHandle(itemRefs.current[key]) : null)

  useTVNavigationBack(componentId)
  useTVRemoteActions({
    playPause: () => { if (musicInfo.id) pushTVPlayerScreen(componentId) },
  }, componentId)

  const handleToggle = useCallback((item: TVPreferenceItem, next: boolean) => {
    const patch: Partial<LX.AppSetting> = { [item.key]: next }
    updateSetting(patch)
    debugLog(`[偏好] ${item.title}: ${next ? '开启' : '关闭'}`)
  }, [])

  // 视口感知滚动：精确累加 groupWrap + groupList + row 坐标，首项滚回 y=0 保持页头完整露出；
  // 每组首项向上滚入时以分组顶部为基准，避免把「交互与输入」「音源与更新」分组标题裁掉一半
  const scrollToItem = useCallback((groupId: string, itemKey: TVPreferenceKey) => {
    const scroller = scrollRef.current
    if (!scroller) return
    if (itemKey === flatKeys[0]) {
      if (scrollYRef.current > 0) scroller.scrollTo({ y: 0, animated: true })
      return
    }
    const box = itemBoxRef.current[itemKey]
    const viewport = viewportHRef.current
    if (!box || viewport <= 0) return
    const margin = tvSize(20)
    const group = TV_PREFERENCE_GROUPS.find(g => g.id === groupId)
    const isGroupFirst = group?.items[0]?.key === itemKey
    const groupTop = groupTopRef.current[groupId] ?? 0
    const rowTop = groupTop + (groupListTopRef.current[groupId] ?? 0) + box.y
    const revealTop = isGroupFirst ? groupTop : rowTop
    const rowBottom = rowTop + box.height
    const y = scrollYRef.current
    if (rowBottom > y + viewport - margin) {
      scroller.scrollTo({ y: rowBottom - viewport + margin, animated: true })
    } else if (revealTop < y + margin) {
      scroller.scrollTo({ y: Math.max(0, revealTop - margin), animated: true })
    }
  }, [flatKeys])

  const getItemRefCallback = (key: TVPreferenceKey, isFirst: boolean) => {
    const cacheKey = `${key}_${isFirst ? 1 : 0}`
    let callback = itemRefCallbacks.current[cacheKey]
    if (!callback) {
      callback = (node: FocusNode) => {
        itemRefs.current[key] = node
        if (!node) return
        const needSyncFirst = isFirst && firstItemFocus.ref.current !== node
        if (needSyncFirst) firstItemFocus.ref.current = node as any
        const fresh = notifiedNodes.current[key] !== node
        if (fresh) notifiedNodes.current[key] = node
        if (fresh || needSyncFirst) queueFocusRefresh()
      }
      itemRefCallbacks.current[cacheKey] = callback
    }
    return callback
  }

  return (
    <TVAppleScaffold image={musicInfo.pic}>
      <TVTopTabs
        items={createTVTabs(componentId, 'preferences')}
        activeId="preferences"
        subtitle={tvText.preferences}
        backComponentId={componentId}
        nextFocusDown={firstItemFocus.getNodeHandle() ?? undefined}
        activeTabRef={activeTabFocus}
        onActiveTabReady={queueFocusRefresh}
      />
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        scrollEventThrottle={16}
        onScroll={event => { scrollYRef.current = event.nativeEvent.contentOffset.y }}
        onLayout={event => { viewportHRef.current = event.nativeEvent.layout.height }}
      >
        <View style={styles.header}>
          <TVText variant="pageTitle" style={styles.title}>功能偏好</TVText>
          <TVText variant="body" style={styles.subtitle}>按 OK 键立即切换开关，实时生效并自动保存</TVText>
        </View>

        {TV_PREFERENCE_GROUPS.map(group => (
          <View
            key={group.id}
            style={styles.groupWrap}
            onLayout={event => { groupTopRef.current[group.id] = event.nativeEvent.layout.y }}
          >
            <TVGlassPanel style={styles.groupPanel}>
              <View style={styles.groupHead}>
                <TVText variant="sectionTitle" style={styles.groupTitle}>{group.title}</TVText>
                <TVText variant="caption" color={tvColors.dimText}>{group.subtitle}</TVText>
              </View>
              <View
                style={styles.groupList}
                onLayout={event => { groupListTopRef.current[group.id] = event.nativeEvent.layout.y }}
              >
                {group.items.map(item => {
                  const flatIndex = flatKeys.indexOf(item.key)
                  const prevKey = flatIndex > 0 ? flatKeys[flatIndex - 1] : undefined
                  const nextKey = flatIndex >= 0 && flatIndex < flatKeys.length - 1 ? flatKeys[flatIndex + 1] : undefined
                  const isFirst = flatIndex === 0
                  const selfHandle = getItemHandle(item.key) ?? undefined
                  return (
                    <View
                      key={item.key}
                      onLayout={event => {
                        itemBoxRef.current[item.key] = {
                          y: event.nativeEvent.layout.y,
                          height: event.nativeEvent.layout.height,
                        }
                      }}
                    >
                      <PreferenceSwitchRow
                        groupId={group.id}
                        item={item}
                        enabled={values[item.key]}
                        isFirst={isFirst}
                        onToggle={handleToggle}
                        onFocusRow={scrollToItem}
                        bindRef={getItemRefCallback(item.key, isFirst)}
                        nextFocusUp={isFirst ? getActiveTabHandle() ?? undefined : getItemHandle(prevKey) ?? undefined}
                        nextFocusDown={getItemHandle(nextKey) ?? selfHandle}
                        nextFocusLeft={selfHandle}
                        nextFocusRight={selfHandle}
                      />
                    </View>
                  )
                })}
              </View>
            </TVGlassPanel>
          </View>
        ))}
      </ScrollView>
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: tvSize(48) },
  header: { marginBottom: tvSize(20) },
  title: { fontSize: tvFont(40), lineHeight: tvFont(48) },
  subtitle: { marginTop: tvSize(6), color: tvColors.subtext },
  groupWrap: { marginBottom: tvSize(20) },
  groupPanel: { padding: tvSize(24) },
  groupHead: { marginBottom: tvSize(16), gap: tvSize(4) },
  groupTitle: { fontSize: tvFont(24) },
  groupList: { gap: tvSize(12) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(20),
    paddingHorizontal: tvSize(20),
    paddingVertical: tvSize(16),
    borderRadius: tvSize(20),
    backgroundColor: 'rgba(255,255,255,0.065)',
    borderWidth: 1,
    borderColor: tvColors.border,
  },
  rowEnabled: {
    backgroundColor: 'rgba(138,173,255,0.13)',
    borderColor: 'rgba(138,173,255,0.34)',
  },
  rowFocused: {
    backgroundColor: tvColors.focusBg,
    borderColor: tvColors.focusRing,
  },
  rowBody: { flex: 1, minWidth: 0, gap: tvSize(6) },
  rowDesc: { lineHeight: tvFont(21) },
  rowControl: { flexDirection: 'row', alignItems: 'center', gap: tvSize(14), flexShrink: 0 },
  statusText: { fontWeight: '800', minWidth: tvSize(64), textAlign: 'right' },
  track: {
    width: tvSize(54),
    height: tvSize(30),
    borderRadius: 999,
    padding: tvSize(3),
    justifyContent: 'center',
  },
  trackOn: {
    backgroundColor: tvColors.primary,
    alignItems: 'flex-end',
  },
  trackOnFocused: {
    backgroundColor: tvColors.focusAccent,
    alignItems: 'flex-end',
  },
  trackOff: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'flex-start',
  },
  trackOffFocused: {
    backgroundColor: 'rgba(15,23,42,0.22)',
    alignItems: 'flex-start',
  },
  thumb: {
    width: tvSize(24),
    height: tvSize(24),
    borderRadius: 999,
  },
  thumbOn: {
    backgroundColor: '#FFFFFF',
  },
  thumbOff: {
    backgroundColor: 'rgba(247,248,251,0.68)',
  },
  thumbOffFocused: {
    backgroundColor: '#FFFFFF',
  },
}

export default memo(TVPreferences)
