import { memo, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View, type TextStyle, type ViewStyle } from 'react-native'
import { onTVRemoteEvent, setImePassthrough } from '@/utils/nativeModules/utils'
import { isActiveTVFocusScope, setTVDialogActive } from './tvFocusManager'
import { registerTVBack } from './tvBackManager'
import { isTVDialogVisible } from './TVDialog'
import { isTVPactModalVisible } from './TVPactModal'
import TVText from './TVText'
import { TVOverlayPortal } from './TVOverlayPortal'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'

export interface TVSourceManagerItem {
  id: string
  name: string
  desc?: string
  status?: string
  active: boolean
  activeBadge?: string
}

interface Props {
  visible: boolean
  componentId: string
  sources: TVSourceManagerItem[]
  onSelect: (source: TVSourceManagerItem) => void
  onManage: (source: TVSourceManagerItem) => void
  onOpenLanImport: () => void
  onClose: () => void
}

const ROW_STRIDE = tvSize(84)
const LONG_PRESS_FALLBACK_MS = 550

type FocusZone = 'list' | 'footer'

const TVSourceManagerModal = ({
  visible,
  componentId,
  sources,
  onSelect,
  onManage,
  onOpenLanImport,
  onClose,
}: Props) => {
  const palette = useTVTheme()
  const [zone, setZone] = useState<FocusZone>('list')
  const [rowIdx, setRowIdx] = useState(0)
  // col: 0 = 整行（短按切换使用 / 长按管理），1 = 右侧「管理」按钮
  const [rowCol, setRowCol] = useState<0 | 1>(0)
  // footerIdx: 0 = 手机扫码导入，1 = 完成
  const [footerIdx, setFooterIdx] = useState<0 | 1>(1)

  const zoneRef = useRef<FocusZone>('list')
  const rowIdxRef = useRef(0)
  const rowColRef = useRef<0 | 1>(0)
  const footerIdxRef = useRef<0 | 1>(1)
  const sourcesRef = useRef(sources)
  sourcesRef.current = sources

  const callbacksRef = useRef({ onSelect, onManage, onOpenLanImport, onClose })
  callbacksRef.current = { onSelect, onManage, onOpenLanImport, onClose }

  const scrollRef = useRef<ScrollView>(null)
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const openedAtRef = useRef(0)

  const scrollRowIntoView = (targetIndex: number) => {
    const scroller = scrollRef.current
    const viewport = viewportHRef.current
    if (!scroller || viewport <= 0) return
    const margin = tvSize(12)
    const top = targetIndex * ROW_STRIDE
    const bottom = top + ROW_STRIDE - tvSize(10)
    const y = scrollYRef.current
    if (bottom > y + viewport - margin) {
      scroller.scrollTo({ y: Math.max(0, bottom - viewport + margin), animated: true })
    } else if (top < y + margin) {
      scroller.scrollTo({ y: Math.max(0, top - margin), animated: true })
    }
  }

  // 删除音源后列表缩短时，自动收口焦点索引，防止越界悬空
  useEffect(() => {
    if (!visible) return
    if (sources.length === 0) {
      zoneRef.current = 'footer'
      footerIdxRef.current = 0
      setZone('footer')
      setFooterIdx(0)
      return
    }
    if (rowIdxRef.current >= sources.length) {
      const clamped = sources.length - 1
      rowIdxRef.current = clamped
      rowColRef.current = 0
      setRowIdx(clamped)
      setRowCol(0)
    }
  }, [sources.length, visible])

  useEffect(() => {
    if (!visible) return
    setImePassthrough(false)
    setTVDialogActive(true)
    openedAtRef.current = Date.now()

    const list = sourcesRef.current
    if (list.length > 0) {
      const activeIdx = Math.max(0, list.findIndex(item => item.active))
      zoneRef.current = 'list'
      rowIdxRef.current = activeIdx
      rowColRef.current = 0
      setZone('list')
      setRowIdx(activeIdx)
      setRowCol(0)
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: Math.max(0, activeIdx * ROW_STRIDE - ROW_STRIDE), animated: false })
      })
    } else {
      zoneRef.current = 'footer'
      footerIdxRef.current = 0
      setZone('footer')
      setFooterIdx(0)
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
      const src = sourcesRef.current[rowIdxRef.current]
      if (src) callbacksRef.current.onManage(src)
    }

    const unsub = onTVRemoteEvent(({ eventType, eventKeyAction, repeatCount }) => {
      // 非当前活动屏或二级确认弹窗（z=300）/版权弹窗（z=400）在前时完全让路
      if (!isActiveTVFocusScope(componentId) || isTVDialogVisible() || isTVPactModalVisible()) {
        clearLongTimer()
        selectDownInside = false
        return
      }

      if (eventType === 'select') {
        if (Date.now() - openedAtRef.current < 350) return
        const onSourceMain = zoneRef.current === 'list' && rowColRef.current === 0 && !!sourcesRef.current[rowIdxRef.current]
        if (eventKeyAction === 0 && repeatCount === 0) {
          selectDownInside = true
          longFired = false
          clearLongTimer()
          if (!onSourceMain) {
            selectDownInside = false
            if (zoneRef.current === 'list' && rowColRef.current === 1) {
              triggerManageCurrent()
            } else if (zoneRef.current === 'footer') {
              if (footerIdxRef.current === 0) callbacksRef.current.onOpenLanImport()
              else callbacksRef.current.onClose()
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
        if (eventKeyAction === 0 && repeatCount > 0 && onSourceMain && selectDownInside && !longFired) {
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
          if (onSourceMain) {
            const src = sourcesRef.current[rowIdxRef.current]
            if (src) callbacksRef.current.onSelect(src)
          }
        }
        return
      }

      if (eventKeyAction !== 0) return

      // 方向键按下时立即取消进行中的 OK 长按计时器，避免换到另一行或 footer 后误触发管理弹窗
      if (eventType === 'up' || eventType === 'down' || eventType === 'left' || eventType === 'right') {
        clearLongTimer()
        selectDownInside = false
      }

      const currentSources = sourcesRef.current
      if (eventType === 'up') {
        if (zoneRef.current === 'footer') {
          if (currentSources.length > 0) {
            const last = currentSources.length - 1
            zoneRef.current = 'list'
            rowIdxRef.current = last
            rowColRef.current = 0
            setZone('list')
            setRowIdx(last)
            setRowCol(0)
            scrollRowIntoView(last)
          }
          return
        }
        if (rowIdxRef.current > 0) {
          const next = rowIdxRef.current - 1
          rowIdxRef.current = next
          setRowIdx(next)
          scrollRowIntoView(next)
        }
        return
      }

      if (eventType === 'down') {
        if (zoneRef.current === 'list') {
          if (rowIdxRef.current < currentSources.length - 1) {
            const next = rowIdxRef.current + 1
            rowIdxRef.current = next
            setRowIdx(next)
            scrollRowIntoView(next)
          } else {
            zoneRef.current = 'footer'
            footerIdxRef.current = 1
            setZone('footer')
            setFooterIdx(1)
          }
        }
        return
      }

      if (repeatCount > 0) return

      if (eventType === 'left') {
        if (zoneRef.current === 'list' && rowColRef.current === 1) {
          rowColRef.current = 0
          setRowCol(0)
        } else if (zoneRef.current === 'footer' && footerIdxRef.current === 1) {
          footerIdxRef.current = 0
          setFooterIdx(0)
        }
        return
      }

      if (eventType === 'right') {
        if (zoneRef.current === 'list' && rowColRef.current === 0 && currentSources[rowIdxRef.current]) {
          rowColRef.current = 1
          setRowCol(1)
        } else if (zoneRef.current === 'footer' && footerIdxRef.current === 0) {
          footerIdxRef.current = 1
          setFooterIdx(1)
        }
      }
    })

    // z=240：高于页面返回（100），低于 TVDialog（300），确保删除确认框先响应返回键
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

  return (
    <TVOverlayPortal>
      <View style={[styles.backdrop, { backgroundColor: palette.modalBackdrop }]}>
        <View style={[styles.card, { backgroundColor: palette.modalCardBg, borderColor: palette.border }]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <TVText variant="sectionTitle" style={styles.title}>音源管理</TVText>
            <TVText variant="caption" color={palette.subtext}>
              {sources.length > 0
                ? `共 ${sources.length} 个可用音源 · OK 切换使用 · 按右键或长按 OK 管理/删除 · 返回键关闭`
                : '当前没有可用音源 · 可点击下方「手机扫码导入」添加音源脚本'}
            </TVText>
          </View>
        </View>

        <View
          style={styles.listWrap}
          onLayout={event => { viewportHRef.current = event.nativeEvent.layout.height }}
        >
          <ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator={sources.length > 4}
            scrollEventThrottle={80}
            onScroll={event => { scrollYRef.current = event.nativeEvent.contentOffset.y }}
            contentContainerStyle={styles.listContent}
          >
            {sources.length === 0 ? (
              <View style={styles.emptyBox}>
                <TVText variant="body" color={palette.subtext}>暂无可用音源</TVText>
                <TVText variant="caption" color={palette.dimText}>按 OK 打开手机扫码页即可导入自定义音源脚本</TVText>
              </View>
            ) : sources.map((src, index) => {
              const rowFocused = zone === 'list' && rowIdx === index && rowCol === 0
              const manageFocused = zone === 'list' && rowIdx === index && rowCol === 1
              return (
                <View key={src.id || '__default__'} style={styles.rowContainer}>
                  <Pressable
                    onPress={() => { onSelect(src) }}
                    onLongPress={() => { onManage(src) }}
                    style={[
                      styles.sourceRow,
                      { backgroundColor: palette.cardBg, borderColor: palette.border },
                      src.active ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
                      rowFocused ? { backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder } : null,
                    ]}
                  >
                    <View style={styles.sourceInfo}>
                      <TVText
                        variant="cardTitle"
                        color={rowFocused ? palette.focusSurfaceText : palette.text}
                        numberOfLines={1}
                      >
                        {src.name}
                      </TVText>
                      <TVText
                        variant="caption"
                        color={rowFocused ? palette.focusSurfaceSubtext : palette.subtext}
                        style={styles.sourceDesc}
                        numberOfLines={1}
                      >
                        {src.desc ? src.desc : src.id}
                      </TVText>
                    </View>
                    <View style={[
                      styles.statusPill,
                      { backgroundColor: palette.pillBg, borderColor: palette.line },
                      src.active
                        ? (rowFocused
                            ? { backgroundColor: palette.focusSurfaceAccent, borderColor: palette.focusSurfaceAccent }
                            : { backgroundColor: palette.accentBg, borderColor: palette.accentBorder })
                        : null,
                      !src.active && rowFocused
                        ? { backgroundColor: palette.focusSurfacePillBg, borderColor: palette.focusSurfacePillBorder }
                        : null,
                    ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          {
                            color: src.active
                              ? (rowFocused ? '#FFFFFF' : palette.accentText)
                              : (rowFocused ? palette.focusSurfacePillText : palette.subtext),
                          },
                          src.active ? styles.statusTextBold : null,
                        ]}
                        numberOfLines={1}
                      >
                        {src.active ? (src.activeBadge ? src.activeBadge : '● 使用中') : (src.status ? src.status : '可用')}
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    onPress={() => { onManage(src) }}
                    style={[
                      styles.manageBtn,
                      { backgroundColor: palette.pillBg, borderColor: palette.border },
                      manageFocused ? [styles.manageBtnFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }] : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.manageText,
                        { color: manageFocused ? palette.focusText : palette.subtext },
                        manageFocused ? styles.manageTextFocused : null,
                      ]}
                      numberOfLines={1}
                    >
                      管理
                    </Text>
                  </Pressable>
                </View>
              )
            })}
          </ScrollView>
        </View>

        <View style={styles.footer}>
          <Pressable
            onPress={onOpenLanImport}
            style={[
              styles.footerBtn,
              { backgroundColor: palette.accentBg, borderColor: palette.accentBorder },
              zone === 'footer' && footerIdx === 0 ? [styles.footerBtnFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }] : null,
            ]}
          >
            <Text
              style={[
                styles.footerBtnText,
                { color: zone === 'footer' && footerIdx === 0 ? palette.focusText : palette.accentText },
                zone === 'footer' && footerIdx === 0 ? styles.footerBtnTextFocused : null,
              ]}
              numberOfLines={1}
            >
              手机扫码导入新音源
            </Text>
          </Pressable>
          <Pressable
            onPress={onClose}
            style={[
              styles.footerBtn,
              { backgroundColor: palette.pillBg, borderColor: palette.border },
              zone === 'footer' && footerIdx === 1 ? [styles.footerBtnFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }] : null,
            ]}
          >
            <Text
              style={[
                styles.footerBtnText,
                { color: zone === 'footer' && footerIdx === 1 ? palette.focusText : palette.text },
                zone === 'footer' && footerIdx === 1 ? styles.footerBtnTextFocused : null,
              ]}
              numberOfLines={1}
            >
              完成
            </Text>
          </Pressable>
        </View>
      </View>
      </View>
    </TVOverlayPortal>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 820,
    elevation: 16,
    shadowColor: 'transparent',
  },
  card: {
    width: tvSize(840),
    maxWidth: '90%',
    maxHeight: '86%',
    borderRadius: tvSize(28),
    borderWidth: 1,
    paddingTop: tvSize(26),
    paddingBottom: tvSize(22),
    paddingHorizontal: tvSize(28),
  },
  header: {
    marginBottom: tvSize(14),
  },
  headerText: {
    gap: tvSize(6),
  },
  title: {
    fontSize: tvFont(28),
    lineHeight: tvFont(34),
  },
  listWrap: {
    maxHeight: tvSize(356),
    minHeight: tvSize(120),
    marginBottom: tvSize(16),
  },
  listContent: {
    gap: tvSize(10),
    paddingVertical: tvSize(4),
    paddingHorizontal: tvSize(2),
  },
  emptyBox: {
    minHeight: tvSize(120),
    alignItems: 'center',
    justifyContent: 'center',
    gap: tvSize(8),
  },
  rowContainer: {
    height: tvSize(74),
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(10),
  },
  sourceRow: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(14),
    paddingHorizontal: tvSize(18),
    borderRadius: tvSize(18),
    borderWidth: 2,
  },
  sourceInfo: {
    flex: 1,
    minWidth: 0,
    gap: tvSize(4),
  },
  sourceDesc: {
    fontSize: tvFont(14),
  },
  statusPill: {
    paddingHorizontal: tvSize(12),
    paddingVertical: tvSize(5),
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  statusText: {
    fontSize: tvFont(14),
    fontWeight: '700',
  },
  statusTextBold: {
    fontWeight: '800',
  },
  manageBtn: {
    height: tvSize(52),
    minWidth: tvSize(84),
    paddingHorizontal: tvSize(16),
    borderRadius: tvSize(16),
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  manageBtnFocused: {
    transform: [{ scale: 1.04 }],
  },
  manageText: {
    fontSize: tvFont(16),
    fontWeight: '800',
  },
  manageTextFocused: {},
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: tvSize(12),
    paddingTop: tvSize(4),
  },
  footerBtn: {
    minHeight: tvSize(48),
    paddingHorizontal: tvSize(22),
    paddingVertical: tvSize(11),
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  footerBtnFocused: {
    transform: [{ scale: 1.04 }],
  },
  footerBtnText: {
    fontSize: tvFont(17),
    fontWeight: '800',
  },
  footerBtnTextFocused: {},
}

export default memo(TVSourceManagerModal)
