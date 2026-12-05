import { memo, useCallback, useEffect, useMemo, useRef, type ComponentRef } from 'react'
import { ScrollView, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import { showTVDialog, type TVDialogButtonConfig } from '@/components/TV/TVDialog'
import { showTVToast } from '@/components/TV/TVToast'
import Focusable from '@/components/TV/Focusable'
import { tvFont, tvSize } from '@/theme/tv'
import {
  TV_THEME_MODE_OPTIONS,
  useTVTheme,
  useTVThemeMode,
  type TVPalette,
  type TVThemeMode,
} from '@/theme/tvTheme'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { pushTVPlayerScreen } from '@/navigation/navigation'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { debugLog, previewBootAnimation, syncBootSplashPrefs } from '@/utils/nativeModules/utils'
import { createTVTabs } from './utils'
import { tvText } from './labels'
import type { TVTabPanelProps } from './tvTabShell'
import {
  DEFAULT_TV_HOME_QUICK_SLOTS,
  getTVHomeQuickSlotOption,
  resolveTVFullscreenLyricSize,
  resolveTVHomeQuickSlots,
  resolveTVStartupTab,
  TV_FULLSCREEN_LYRIC_SIZE_OPTIONS,
  TV_HOME_QUICK_SLOT_OPTIONS,
  TV_PREFERENCE_GROUPS,
  TV_STARTUP_TAB_OPTIONS,
  updateTVHomeQuickSlot,
  type TVFullscreenLyricSize,
  type TVHomeQuickSlotId,
  type TVPreferenceItem,
  type TVPreferenceKey,
  type TVStartupTab,
} from './tvPreferences'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
type BooleanPreferenceKey = Exclude<TVPreferenceKey, 'tv.themeMode' | 'tv.bootAnimation' | 'tv.startupTab' | 'tv.fullscreenLyricSize' | 'tv.homeQuickSlots'>

interface SwitchRowProps {
  groupId: string
  item: TVPreferenceItem
  enabled: boolean
  palette: TVPalette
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
  palette,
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
      style={[
        styles.row,
        { backgroundColor: palette.cardBg, borderColor: palette.border },
        enabled ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
      ]}
      focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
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
            <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>{item.title}</TVText>
            <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.rowDesc} numberOfLines={2}>{item.desc}</TVText>
          </View>
          <View style={styles.rowControl}>
            <TVText
              variant="caption"
              color={focused ? (enabled ? palette.focusSurfaceAccent : palette.focusSurfaceSubtext) : (enabled ? palette.accentText : palette.dimText)}
              style={styles.statusText}
            >
              {statusText}
            </TVText>
            <View style={[
              styles.track,
              enabled
                ? [styles.trackAlignEnd, { backgroundColor: focused ? palette.focusSurfaceAccent : palette.accent }]
                : [styles.trackAlignStart, { backgroundColor: focused ? palette.trackOffFocused : palette.trackOff }],
            ]}
            >
              <View style={[
                styles.thumb,
                { backgroundColor: enabled || focused ? '#FFFFFF' : palette.thumbOff },
              ]}
              />
            </View>
          </View>
        </>
      )}
    </Focusable>
  )
})

function TVPreferences({
  componentId,
  embedded,
  topTabRef,
  onPrimaryFocusNodeChange,
  onRegisterScrollTop,
}: TVTabPanelProps) {
  const palette = useTVTheme()
  const themeMode = useTVThemeMode()
  const initialThemeModeRef = useRef<TVThemeMode>(themeMode)
  const musicInfo = usePlayerMusicInfo()
  const bootAnimationEnabled = useSettingValue('tv.bootAnimation')
  const showPlayerSource = useSettingValue('tv.showPlayerSource')
  const backgroundPlay = useSettingValue('tv.backgroundPlay')
  const showHomeQuickCards = useSettingValue('tv.showHomeQuickCards')
  const rawHomeQuickSlots = useSettingValue('tv.homeQuickSlots')
  const homeQuickSlots = useMemo(() => resolveTVHomeQuickSlots(rawHomeQuickSlots), [rawHomeQuickSlots])
  const showTouchBackButton = useSettingValue('tv.showTouchBackButton')
  const searchSystemIme = useSettingValue('tv.searchSystemIme')
  const rememberLastSource = useSettingValue('tv.rememberLastSource')
  const autoCheckUpdate = useSettingValue('tv.autoCheckUpdate')
  const startupTab = resolveTVStartupTab(useSettingValue('tv.startupTab'))
  const fullscreenLyricSize = resolveTVFullscreenLyricSize(useSettingValue('tv.fullscreenLyricSize'))

  const switchValues: Record<BooleanPreferenceKey, boolean> = useMemo(() => ({
    'tv.showPlayerSource': showPlayerSource,
    'tv.backgroundPlay': backgroundPlay,
    'tv.showHomeQuickCards': showHomeQuickCards,
    'tv.showTouchBackButton': showTouchBackButton,
    'tv.searchSystemIme': searchSystemIme,
    'tv.rememberLastSource': rememberLastSource,
    'tv.autoCheckUpdate': autoCheckUpdate,
  }), [showPlayerSource, backgroundPlay, showHomeQuickCards, showTouchBackButton, searchSystemIme, rememberLastSource, autoCheckUpdate])

  const visibleGroups = useMemo(
    () => TV_PREFERENCE_GROUPS.map(group => ({
      ...group,
      items: group.items.filter(item => !(item.key === 'tv.homeQuickSlots' && !showHomeQuickCards)),
    })),
    [showHomeQuickCards],
  )

  const flatKeys = useMemo(
    () => visibleGroups.flatMap(group => group.items.map(item => item.key)),
    [visibleGroups],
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
  const themePillRefs = useRef<Record<TVThemeMode, FocusNode>>({ dark: null, light: null, system: null })
  const notifiedThemePills = useRef<Record<TVThemeMode, FocusNode>>({ dark: null, light: null, system: null })
  const startupPillRefs = useRef<Record<TVStartupTab, FocusNode>>({
    home: null,
    new: null,
    mylist: null,
    search: null,
    preferences: null,
    settings: null,
  })
  const notifiedStartupPills = useRef<Record<TVStartupTab, FocusNode>>({
    home: null,
    new: null,
    mylist: null,
    search: null,
    preferences: null,
    settings: null,
  })
  const lyricSizePillRefs = useRef<Record<TVFullscreenLyricSize, FocusNode>>({
    compact: null,
    standard: null,
    large: null,
    xlarge: null,
    huge: null,
  })
  const notifiedLyricSizePills = useRef<Record<TVFullscreenLyricSize, FocusNode>>({
    compact: null,
    standard: null,
    large: null,
    xlarge: null,
    huge: null,
  })
  const quickSlotPillRefs = useRef<FocusNode[]>([null, null, null, null])
  const notifiedQuickSlotPills = useRef<FocusNode[]>([null, null, null, null])
  const bootAnimPillRefs = useRef<FocusNode[]>([null, null, null])
  const notifiedBootAnimPills = useRef<FocusNode[]>([null, null, null])
  const activeTabFocus = useRef<FocusNode>(null)
  const queueFocusRefresh = useTVFocusRefresh()
  useEffect(() => {
    queueFocusRefresh()
  }, [queueFocusRefresh, showHomeQuickCards])
  const getActiveTabHandle = () => {
    const node = embedded ? topTabRef?.current : activeTabFocus.current
    return node ? findNodeHandle(node) : null
  }
  const getThemePillHandle = (mode: TVThemeMode) => (themePillRefs.current[mode] ? findNodeHandle(themePillRefs.current[mode]) : null)
  const getStartupPillHandle = (tab: TVStartupTab) => (startupPillRefs.current[tab] ? findNodeHandle(startupPillRefs.current[tab]) : null)
  const getLyricSizePillHandle = (size: TVFullscreenLyricSize) => (lyricSizePillRefs.current[size] ? findNodeHandle(lyricSizePillRefs.current[size]) : null)
  const getQuickSlotPillHandle = (index: number) => (quickSlotPillRefs.current[index] ? findNodeHandle(quickSlotPillRefs.current[index]) : null)
  const getBootAnimPillHandle = (index: number) => (bootAnimPillRefs.current[index] ? findNodeHandle(bootAnimPillRefs.current[index]) : null)
  const getItemHandle = (key?: string) => {
    if (!key) return null
    if (key === 'tv.themeMode') {
      return getThemePillHandle(themeMode) ?? getThemePillHandle('dark')
    }
    if (key === 'tv.bootAnimation') {
      return getBootAnimPillHandle(0) ?? getBootAnimPillHandle(1)
    }
    if (key === 'tv.fullscreenLyricSize') {
      return getLyricSizePillHandle(fullscreenLyricSize) ?? getLyricSizePillHandle('standard')
    }
    if (key === 'tv.homeQuickSlots') {
      return getQuickSlotPillHandle(0) ?? getQuickSlotPillHandle(1)
    }
    if (key === 'tv.startupTab') {
      return getStartupPillHandle(startupTab) ?? getStartupPillHandle('home')
    }
    return itemRefs.current[key] ? findNodeHandle(itemRefs.current[key]) : null
  }

  useTVNavigationBack(embedded ? undefined : componentId)
  useTVRemoteActions({
    playPause: () => { if (musicInfo.id) pushTVPlayerScreen(componentId) },
  }, componentId, { enabled: !embedded })

  const primaryFocusCbRef = useRef(onPrimaryFocusNodeChange)
  primaryFocusCbRef.current = onPrimaryFocusNodeChange
  useEffect(() => {
    primaryFocusCbRef.current?.(themePillRefs.current[themeMode] ?? themePillRefs.current.dark)
  }, [themeMode])
  useEffect(() => {
    return () => { primaryFocusCbRef.current?.(null) }
  }, [])
  useEffect(() => {
    if (!onRegisterScrollTop) return
    onRegisterScrollTop(() => {
      scrollYRef.current = 0
      scrollRef.current?.scrollTo({ y: 0, animated: true })
    })
    return () => { onRegisterScrollTop(null) }
  }, [onRegisterScrollTop])

  const handleToggle = useCallback((item: TVPreferenceItem, next: boolean) => {
    if (item.key === 'tv.themeMode' || item.key === 'tv.bootAnimation' || item.key === 'tv.startupTab' || item.key === 'tv.fullscreenLyricSize' || item.key === 'tv.homeQuickSlots') return
    const patch: Partial<LX.AppSetting> = { [item.key]: next }
    updateSetting(patch)
    debugLog(`[偏好] ${item.title}: ${next ? '开启' : '关闭'}`)
    if (item.key === 'tv.showHomeQuickCards') {
      showTVToast(next ? '已开启首页快捷入口卡片' : '已隐藏首页快捷入口卡片')
    }
  }, [])

  const handleToggleBootAnimation = useCallback(() => {
    const next = !bootAnimationEnabled
    updateSetting({ 'tv.bootAnimation': next })
    syncBootSplashPrefs(next, themeMode, themeMode === 'light')
    showTVToast(next ? '已开启开机启动动画' : '已关闭开机启动动画')
    debugLog(`[偏好] 开机启动动画: ${next ? '开启' : '关闭'}`)
  }, [bootAnimationEnabled, themeMode])

  const handlePreviewBootAnimation = useCallback((isLightPreview: boolean) => {
    previewBootAnimation(isLightPreview)
    debugLog(`[偏好] 预览开机动画: ${isLightPreview ? '亮色' : '暗黑'}`)
  }, [])

  const handleOpenQuickSlotPicker = useCallback((slotIndex: number) => {
    const currentId = homeQuickSlots[slotIndex]
    const currentOpt = getTVHomeQuickSlotOption(currentId)
    const buttons: TVDialogButtonConfig[] = TV_HOME_QUICK_SLOT_OPTIONS.map(opt => {
      const existingIdx = homeQuickSlots.indexOf(opt.id)
      const isCurrent = existingIdx === slotIndex
      const suffix = isCurrent ? ' ✓' : (existingIdx >= 0 ? ` · 位置 ${existingIdx + 1}` : '')
      return {
        label: `${opt.label}${suffix}`,
        tone: isCurrent ? 'primary' : 'dark',
        autoFocus: isCurrent,
        onPress: () => {
          const result = updateTVHomeQuickSlot(homeQuickSlots, slotIndex, opt.id as TVHomeQuickSlotId)
          if (!result.changed) return
          updateSetting({ 'tv.homeQuickSlots': result.slots })
          debugLog(`[偏好] 首页快捷卡位置 ${slotIndex + 1} → ${opt.id}`)
          if (result.swappedWithIndex != null) {
            showTVToast(`位置 ${slotIndex + 1} 已与位置 ${result.swappedWithIndex + 1} 互换为「${opt.label}」`, { tone: 'success' })
          } else {
            showTVToast(`位置 ${slotIndex + 1} 已设为「${opt.label}」`, { tone: 'success' })
          }
        },
      }
    })
    buttons.push({ label: '取消', tone: 'dark', fullWidth: true })
    showTVDialog({
      title: `自定义快捷入口 · 位置 ${slotIndex + 1}`,
      message: `当前：${currentOpt.label}（${currentOpt.desc}）· 若选择其他位置已绑定的页面，将自动互换`,
      buttons,
    })
  }, [homeQuickSlots])

  const handleResetQuickSlots = useCallback(() => {
    updateSetting({ 'tv.homeQuickSlots': [...DEFAULT_TV_HOME_QUICK_SLOTS] })
    showTVToast('已恢复默认 4 项快捷入口', { tone: 'success' })
    debugLog('[偏好] 首页快捷入口已恢复默认')
  }, [])

  const handleSelectThemeMode = useCallback((nextMode: TVThemeMode) => {
    updateSetting({
      'tv.themeMode': nextMode,
      'tv.playerLightTheme': nextMode === 'light',
    })
    syncBootSplashPrefs(bootAnimationEnabled, nextMode, nextMode === 'light')
    debugLog(`[偏好] 全局界面主题: ${nextMode}`)
  }, [bootAnimationEnabled])

  const handleSelectFullscreenLyricSize = useCallback((nextSize: TVFullscreenLyricSize) => {
    updateSetting({ 'tv.fullscreenLyricSize': nextSize })
    debugLog(`[偏好] 全屏歌词字号: ${nextSize}`)
  }, [])

  const handleSelectStartupTab = useCallback((nextTab: TVStartupTab) => {
    updateSetting({ 'tv.startupTab': nextTab })
    debugLog(`[偏好] 默认启动页: ${nextTab}`)
  }, [])

  // 视口感知滚动：精确累加 groupWrap + groupList + row 坐标，首项滚回 y=0 保持页头完整露出；
  // 每组首项向上滚入时以分组顶部为基准，避免把「操控与设备适配」「音源与启动」分组标题裁掉一半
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

  const getItemRefCallback = (key: TVPreferenceKey) => {
    let callback = itemRefCallbacks.current[key]
    if (!callback) {
      callback = (node: FocusNode) => {
        itemRefs.current[key] = node
        if (!node) return
        if (notifiedNodes.current[key] !== node) {
          notifiedNodes.current[key] = node
          queueFocusRefresh()
        }
      }
      itemRefCallbacks.current[key] = callback
    }
    return callback
  }

  const bindThemePillRef = (mode: TVThemeMode) => (node: FocusNode) => {
    themePillRefs.current[mode] = node
    if (!node) return
    if (mode === themeMode || (!themePillRefs.current[themeMode] && mode === 'dark')) {
      primaryFocusCbRef.current?.(node)
    }
    if (notifiedThemePills.current[mode] !== node) {
      notifiedThemePills.current[mode] = node
      queueFocusRefresh()
    }
  }

  const bindStartupPillRef = (tab: TVStartupTab) => (node: FocusNode) => {
    startupPillRefs.current[tab] = node
    if (!node) return
    if (notifiedStartupPills.current[tab] !== node) {
      notifiedStartupPills.current[tab] = node
      queueFocusRefresh()
    }
  }

  const bindLyricSizePillRef = (size: TVFullscreenLyricSize) => (node: FocusNode) => {
    lyricSizePillRefs.current[size] = node
    if (!node) return
    if (notifiedLyricSizePills.current[size] !== node) {
      notifiedLyricSizePills.current[size] = node
      queueFocusRefresh()
    }
  }

  const bindQuickSlotPillRef = (slotIndex: number) => (node: FocusNode) => {
    quickSlotPillRefs.current[slotIndex] = node
    if (!node) return
    if (notifiedQuickSlotPills.current[slotIndex] !== node) {
      notifiedQuickSlotPills.current[slotIndex] = node
      queueFocusRefresh()
    }
  }

  const bindBootAnimPillRef = (idx: number) => (node: FocusNode) => {
    bootAnimPillRefs.current[idx] = node
    if (!node) return
    if (notifiedBootAnimPills.current[idx] !== node) {
      notifiedBootAnimPills.current[idx] = node
      queueFocusRefresh()
    }
  }

  const firstRowDownHandle = getThemePillHandle(themeMode) ?? getThemePillHandle('dark') ?? undefined
  const activeSystemHint = themeMode === 'system'
    ? ` · 当前跟随系统：${palette.isLight ? '浅色' : '深色'}`
    : ''

  const contentBody = (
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
          <TVText variant="body" color={palette.subtext} style={styles.subtitle}>按 OK 键立即切换选项，实时生效并自动保存</TVText>
        </View>

        {visibleGroups.map(group => (
          <View
            key={group.id}
            style={styles.groupWrap}
            onLayout={event => { groupTopRef.current[group.id] = event.nativeEvent.layout.y }}
          >
            <TVGlassPanel style={styles.groupPanel}>
              <View style={styles.groupHead}>
                <TVText variant="sectionTitle" style={styles.groupTitle}>{group.title}</TVText>
                <TVText variant="caption" color={palette.dimText}>{group.subtitle}</TVText>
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

                  if (item.key === 'tv.themeMode') {
                    const downHandle = getItemHandle(nextKey) ?? undefined
                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.row,
                          styles.themeRow,
                          { backgroundColor: palette.cardBg, borderColor: palette.border },
                        ]}
                        onLayout={event => {
                          itemBoxRef.current[item.key] = {
                            y: event.nativeEvent.layout.y,
                            height: event.nativeEvent.layout.height,
                          }
                        }}
                      >
                        <View style={styles.rowBody}>
                          <TVText variant="cardTitle" color={palette.text} numberOfLines={1}>{item.title}</TVText>
                          <TVText variant="caption" color={palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                            {`${item.desc}${activeSystemHint}`}
                          </TVText>
                        </View>
                        <View style={[styles.segmentBar, { backgroundColor: palette.subtleBg, borderColor: palette.line }]}>
                          {TV_THEME_MODE_OPTIONS.map((opt, idx) => {
                            const selected = themeMode === opt.id
                            const selfHandle = getThemePillHandle(opt.id) ?? undefined
                            const leftHandle = idx > 0 ? (getThemePillHandle(TV_THEME_MODE_OPTIONS[idx - 1].id) ?? undefined) : selfHandle
                            const rightHandle = idx < TV_THEME_MODE_OPTIONS.length - 1
                              ? (getThemePillHandle(TV_THEME_MODE_OPTIONS[idx + 1].id) ?? undefined)
                              : selfHandle
                            return (
                              <Focusable
                                key={opt.id}
                                ref={bindThemePillRef(opt.id) as any}
                                style={[
                                  styles.segmentPill,
                                  { borderColor: 'transparent' },
                                  selected ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                                ]}
                                focusStyle={[
                                  styles.segmentPillFocused,
                                  { backgroundColor: palette.focusBg, borderColor: palette.focusBorder },
                                ]}
                                hasTVPreferredFocus={!embedded && opt.id === initialThemeModeRef.current}
                                onTVFocusChange={focused => { if (focused) scrollToItem(group.id, item.key) }}
                                onPress={() => { handleSelectThemeMode(opt.id) }}
                                nextFocusUp={isFirst ? (getActiveTabHandle() ?? selfHandle) : (getItemHandle(prevKey) ?? undefined)}
                                nextFocusDown={downHandle ?? selfHandle}
                                nextFocusLeft={leftHandle}
                                nextFocusRight={rightHandle}
                              >
                                {focused => (
                                  <TVText
                                    variant="caption"
                                    color={focused ? palette.focusText : (selected ? palette.accentText : palette.subtext)}
                                    style={[
                                      styles.segmentText,
                                      selected ? styles.segmentTextActive : null,
                                      focused ? styles.segmentTextFocused : null,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {selected ? `✓ ${opt.label}` : opt.label}
                                  </TVText>
                                )}
                              </Focusable>
                            )
                          })}
                        </View>
                      </View>
                    )
                  }

                  if (item.key === 'tv.bootAnimation') {
                    const downHandle = getItemHandle(nextKey) ?? undefined
                    const upHandle = isFirst ? (getActiveTabHandle() ?? undefined) : (getItemHandle(prevKey) ?? undefined)
                    const bootPills = [
                      {
                        id: 'toggle',
                        label: bootAnimationEnabled ? '✓ 开机动画：已开启' : '开机动画：已关闭',
                        active: bootAnimationEnabled,
                        onPress: handleToggleBootAnimation,
                      },
                      {
                        id: 'preview_dark',
                        label: '▶ 预览暗黑版',
                        active: false,
                        onPress: () => { handlePreviewBootAnimation(false) },
                      },
                      {
                        id: 'preview_light',
                        label: '▶ 预览亮色版',
                        active: false,
                        onPress: () => { handlePreviewBootAnimation(true) },
                      },
                    ]
                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.row,
                          styles.startupRow,
                          { backgroundColor: palette.cardBg, borderColor: palette.border },
                        ]}
                        onLayout={event => {
                          itemBoxRef.current[item.key] = {
                            y: event.nativeEvent.layout.y,
                            height: event.nativeEvent.layout.height,
                          }
                        }}
                      >
                        <View style={styles.rowBody}>
                          <TVText variant="cardTitle" color={palette.text} numberOfLines={1}>{item.title}</TVText>
                          <TVText variant="caption" color={palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                            {item.desc}
                          </TVText>
                        </View>
                        <View style={[styles.startupSegmentBar, { backgroundColor: palette.subtleBg, borderColor: palette.line }]}>
                          {bootPills.map((pill, idx) => {
                            const selfHandle = getBootAnimPillHandle(idx) ?? undefined
                            const leftHandle = idx > 0 ? (getBootAnimPillHandle(idx - 1) ?? undefined) : selfHandle
                            const rightHandle = idx < bootPills.length - 1
                              ? (getBootAnimPillHandle(idx + 1) ?? undefined)
                              : selfHandle
                            return (
                              <Focusable
                                key={pill.id}
                                ref={bindBootAnimPillRef(idx) as any}
                                style={[
                                  styles.startupSegmentPill,
                                  { borderColor: 'transparent' },
                                  pill.active ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                                ]}
                                focusStyle={[
                                  styles.segmentPillFocused,
                                  { backgroundColor: palette.focusBg, borderColor: palette.focusBorder },
                                ]}
                                onTVFocusChange={focused => { if (focused) scrollToItem(group.id, item.key) }}
                                onPress={pill.onPress}
                                nextFocusUp={upHandle ?? selfHandle}
                                nextFocusDown={downHandle ?? selfHandle}
                                nextFocusLeft={leftHandle}
                                nextFocusRight={rightHandle}
                              >
                                {focused => (
                                  <TVText
                                    variant="caption"
                                    color={focused ? palette.focusText : (pill.active ? palette.accentText : palette.subtext)}
                                    style={[
                                      styles.segmentText,
                                      pill.active ? styles.segmentTextActive : null,
                                      focused ? styles.segmentTextFocused : null,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {pill.label}
                                  </TVText>
                                )}
                              </Focusable>
                            )
                          })}
                        </View>
                      </View>
                    )
                  }

                  if (item.key === 'tv.fullscreenLyricSize') {
                    const downHandle = getItemHandle(nextKey) ?? undefined
                    const upHandle = isFirst ? (getActiveTabHandle() ?? undefined) : (getItemHandle(prevKey) ?? undefined)
                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.row,
                          styles.startupRow,
                          { backgroundColor: palette.cardBg, borderColor: palette.border },
                        ]}
                        onLayout={event => {
                          itemBoxRef.current[item.key] = {
                            y: event.nativeEvent.layout.y,
                            height: event.nativeEvent.layout.height,
                          }
                        }}
                      >
                        <View style={styles.rowBody}>
                          <TVText variant="cardTitle" color={palette.text} numberOfLines={1}>{item.title}</TVText>
                          <TVText variant="caption" color={palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                            {item.desc}
                          </TVText>
                        </View>
                        <View style={[styles.startupSegmentBar, { backgroundColor: palette.subtleBg, borderColor: palette.line }]}>
                          {TV_FULLSCREEN_LYRIC_SIZE_OPTIONS.map((opt, idx) => {
                            const selected = fullscreenLyricSize === opt.id
                            const selfHandle = getLyricSizePillHandle(opt.id) ?? undefined
                            const leftHandle = idx > 0 ? (getLyricSizePillHandle(TV_FULLSCREEN_LYRIC_SIZE_OPTIONS[idx - 1].id) ?? undefined) : selfHandle
                            const rightHandle = idx < TV_FULLSCREEN_LYRIC_SIZE_OPTIONS.length - 1
                              ? (getLyricSizePillHandle(TV_FULLSCREEN_LYRIC_SIZE_OPTIONS[idx + 1].id) ?? undefined)
                              : selfHandle
                            return (
                              <Focusable
                                key={opt.id}
                                ref={bindLyricSizePillRef(opt.id) as any}
                                style={[
                                  styles.startupSegmentPill,
                                  { borderColor: 'transparent' },
                                  selected ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                                ]}
                                focusStyle={[
                                  styles.segmentPillFocused,
                                  { backgroundColor: palette.focusBg, borderColor: palette.focusBorder },
                                ]}
                                onTVFocusChange={focused => { if (focused) scrollToItem(group.id, item.key) }}
                                onPress={() => { handleSelectFullscreenLyricSize(opt.id) }}
                                nextFocusUp={upHandle ?? selfHandle}
                                nextFocusDown={downHandle ?? selfHandle}
                                nextFocusLeft={leftHandle}
                                nextFocusRight={rightHandle}
                              >
                                {focused => (
                                  <TVText
                                    variant="caption"
                                    color={focused ? palette.focusText : (selected ? palette.accentText : palette.subtext)}
                                    style={[
                                      styles.segmentText,
                                      selected ? styles.segmentTextActive : null,
                                      focused ? styles.segmentTextFocused : null,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {selected ? `✓ ${opt.label}` : opt.label}
                                  </TVText>
                                )}
                              </Focusable>
                            )
                          })}
                        </View>
                      </View>
                    )
                  }

                  if (item.key === 'tv.homeQuickSlots') {
                    const downHandle = getItemHandle(nextKey) ?? undefined
                    const upHandle = isFirst ? (getActiveTabHandle() ?? undefined) : (getItemHandle(prevKey) ?? undefined)
                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.row,
                          styles.startupRow,
                          { backgroundColor: palette.cardBg, borderColor: palette.border },
                        ]}
                        onLayout={event => {
                          itemBoxRef.current[item.key] = {
                            y: event.nativeEvent.layout.y,
                            height: event.nativeEvent.layout.height,
                          }
                        }}
                      >
                        <View style={styles.rowBody}>
                          <TVText variant="cardTitle" color={palette.text} numberOfLines={1}>{item.title}</TVText>
                          <TVText variant="caption" color={palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                            {item.desc}
                          </TVText>
                        </View>
                        <View style={[styles.quickSlotsBar, { backgroundColor: palette.subtleBg, borderColor: palette.line }]}>
                          {homeQuickSlots.map((slotId, idx) => {
                            const opt = getTVHomeQuickSlotOption(slotId)
                            const selfHandle = getQuickSlotPillHandle(idx) ?? undefined
                            const leftHandle = idx > 0 ? (getQuickSlotPillHandle(idx - 1) ?? undefined) : selfHandle
                            const rightHandle = idx < homeQuickSlots.length - 1
                              ? (getQuickSlotPillHandle(idx + 1) ?? undefined)
                              : selfHandle
                            return (
                              <Focusable
                                key={`slot_${idx}`}
                                ref={bindQuickSlotPillRef(idx) as any}
                                style={[
                                  styles.quickSlotPill,
                                  { backgroundColor: palette.cardBg, borderColor: palette.border },
                                ]}
                                focusStyle={[
                                  styles.segmentPillFocused,
                                  { backgroundColor: palette.focusBg, borderColor: palette.focusBorder },
                                ]}
                                onTVFocusChange={focused => { if (focused) scrollToItem(group.id, item.key) }}
                                onPress={() => { handleOpenQuickSlotPicker(idx) }}
                                onLongPress={handleResetQuickSlots}
                                nextFocusUp={upHandle ?? selfHandle}
                                nextFocusDown={downHandle ?? selfHandle}
                                nextFocusLeft={leftHandle}
                                nextFocusRight={rightHandle}
                              >
                                {focused => (
                                  <>
                                    <TVText
                                      variant="caption"
                                      color={focused ? palette.focusText : palette.dimText}
                                      style={[styles.quickSlotBadge, focused ? styles.quickSlotBadgeFocused : null]}
                                      numberOfLines={1}
                                    >
                                      {`位置 ${idx + 1}`}
                                    </TVText>
                                    <TVText
                                      variant="body"
                                      color={focused ? palette.focusText : palette.accentText}
                                      style={[styles.quickSlotLabel, focused ? styles.segmentTextFocused : null]}
                                      numberOfLines={1}
                                    >
                                      {`${opt.label} ▾`}
                                    </TVText>
                                  </>
                                )}
                              </Focusable>
                            )
                          })}
                        </View>
                      </View>
                    )
                  }

                  if (item.key === 'tv.startupTab') {
                    const downHandle = getItemHandle(nextKey) ?? undefined
                    const upHandle = isFirst ? (getActiveTabHandle() ?? undefined) : (getItemHandle(prevKey) ?? undefined)
                    return (
                      <View
                        key={item.key}
                        style={[
                          styles.row,
                          styles.startupRow,
                          { backgroundColor: palette.cardBg, borderColor: palette.border },
                        ]}
                        onLayout={event => {
                          itemBoxRef.current[item.key] = {
                            y: event.nativeEvent.layout.y,
                            height: event.nativeEvent.layout.height,
                          }
                        }}
                      >
                        <View style={styles.rowBody}>
                          <TVText variant="cardTitle" color={palette.text} numberOfLines={1}>{item.title}</TVText>
                          <TVText variant="caption" color={palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                            {item.desc}
                          </TVText>
                        </View>
                        <View style={[styles.startupSegmentBar, { backgroundColor: palette.subtleBg, borderColor: palette.line }]}>
                          {TV_STARTUP_TAB_OPTIONS.map((opt, idx) => {
                            const selected = startupTab === opt.id
                            const selfHandle = getStartupPillHandle(opt.id) ?? undefined
                            const leftHandle = idx > 0 ? (getStartupPillHandle(TV_STARTUP_TAB_OPTIONS[idx - 1].id) ?? undefined) : selfHandle
                            const rightHandle = idx < TV_STARTUP_TAB_OPTIONS.length - 1
                              ? (getStartupPillHandle(TV_STARTUP_TAB_OPTIONS[idx + 1].id) ?? undefined)
                              : selfHandle
                            return (
                              <Focusable
                                key={opt.id}
                                ref={bindStartupPillRef(opt.id) as any}
                                style={[
                                  styles.startupSegmentPill,
                                  { borderColor: 'transparent' },
                                  selected ? { backgroundColor: palette.pillActiveBg, borderColor: palette.pillActiveBorder } : null,
                                ]}
                                focusStyle={[
                                  styles.segmentPillFocused,
                                  { backgroundColor: palette.focusBg, borderColor: palette.focusBorder },
                                ]}
                                onTVFocusChange={focused => { if (focused) scrollToItem(group.id, item.key) }}
                                onPress={() => { handleSelectStartupTab(opt.id) }}
                                nextFocusUp={upHandle ?? selfHandle}
                                nextFocusDown={downHandle ?? selfHandle}
                                nextFocusLeft={leftHandle}
                                nextFocusRight={rightHandle}
                              >
                                {focused => (
                                  <TVText
                                    variant="caption"
                                    color={focused ? palette.focusText : (selected ? palette.accentText : palette.subtext)}
                                    style={[
                                      styles.segmentText,
                                      selected ? styles.segmentTextActive : null,
                                      focused ? styles.segmentTextFocused : null,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {selected ? `✓ ${opt.label}` : opt.label}
                                  </TVText>
                                )}
                              </Focusable>
                            )
                          })}
                        </View>
                      </View>
                    )
                  }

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
                        enabled={switchValues[item.key]}
                        palette={palette}
                        onToggle={handleToggle}
                        onFocusRow={scrollToItem}
                        bindRef={getItemRefCallback(item.key)}
                        nextFocusUp={isFirst ? (getActiveTabHandle() ?? undefined) : (getItemHandle(prevKey) ?? undefined)}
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
  )

  if (embedded) return contentBody

  return (
    <TVAppleScaffold image={musicInfo.pic}>
      <TVTopTabs
        items={createTVTabs(componentId, 'preferences')}
        activeId="preferences"
        subtitle={tvText.preferences}
        backComponentId={componentId}
        nextFocusDown={firstRowDownHandle}
        activeTabRef={activeTabFocus}
        onActiveTabReady={queueFocusRefresh}
      />
      {contentBody}
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: tvSize(48) },
  header: { marginBottom: tvSize(20) },
  title: { fontSize: tvFont(40), lineHeight: tvFont(48) },
  subtitle: { marginTop: tvSize(6) },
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
    borderWidth: 2,
  },
  themeRow: {
    borderWidth: 1,
  },
  startupRow: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: tvSize(14),
    borderWidth: 1,
  },
  startupSegmentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(6),
    padding: tvSize(5),
    borderRadius: tvSize(16),
    borderWidth: 1,
  },
  startupSegmentPill: {
    flex: 1,
    minHeight: tvSize(40),
    paddingHorizontal: tvSize(10),
    borderRadius: tvSize(12),
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickSlotsBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: tvSize(10),
    padding: tvSize(8),
    borderRadius: tvSize(16),
    borderWidth: 1,
  },
  quickSlotPill: {
    flex: 1,
    minHeight: tvSize(58),
    paddingHorizontal: tvSize(12),
    paddingVertical: tvSize(8),
    borderRadius: tvSize(12),
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tvSize(3),
  },
  quickSlotBadge: {
    fontSize: tvFont(12),
    fontWeight: '700',
    opacity: 0.78,
  },
  quickSlotBadgeFocused: {
    opacity: 0.9,
  },
  quickSlotLabel: {
    fontSize: tvFont(15.5),
    fontWeight: '800',
  },
  rowBody: { flex: 1, minWidth: 0, gap: tvSize(6) },
  rowDesc: { lineHeight: tvFont(21) },
  rowControl: { flexDirection: 'row', alignItems: 'center', gap: tvSize(14), flexShrink: 0 },
  statusText: { fontWeight: '800', minWidth: tvSize(64), textAlign: 'right' },
  segmentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(6),
    padding: tvSize(5),
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  segmentPill: {
    minHeight: tvSize(38),
    paddingHorizontal: tvSize(16),
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentPillFocused: {
    transform: [{ scale: 1.04 }],
  },
  segmentText: {
    fontWeight: '700',
  },
  segmentTextActive: {
    fontWeight: '800',
  },
  segmentTextFocused: {
    fontWeight: '900',
  },
  track: {
    width: tvSize(54),
    height: tvSize(30),
    borderRadius: 999,
    padding: tvSize(3),
    justifyContent: 'center',
  },
  trackAlignEnd: {
    alignItems: 'flex-end',
  },
  trackAlignStart: {
    alignItems: 'flex-start',
  },
  thumb: {
    width: tvSize(24),
    height: tvSize(24),
    borderRadius: 999,
  },
}

export default memo(TVPreferences)
