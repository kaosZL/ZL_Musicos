import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Image, Pressable, ScrollView, Text, View, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native'
import { onTVRemoteEvent, debugLog, generateQRCodeBase64, setImePassthrough } from '@/utils/nativeModules/utils'
import { setTVDialogActive } from './tvFocusManager'
import { registerTVBack } from './tvBackManager'
import { isTVPactModalVisible } from './TVPactModal'
import {
  buildDialogGridRows,
  resolveDialogButtonLayout,
  resolveDismissedDialogRequest,
  resolveInitialDialogButtonIndex,
  resolveNextDialogButtonIndex,
  runDialogButtonPress,
} from './tvDialogState'
import TVText from './TVText'
import { TVOverlayPortal } from './TVOverlayPortal'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVSmoothMode, useTVTheme, type TVPalette } from '@/theme/tvTheme'

export {
  buildDialogGridRows,
  resolveDialogButtonLayout,
  resolveDismissedDialogRequest,
  resolveInitialDialogButtonIndex,
  resolveNextDialogButtonIndex,
}

export interface TVDialogButtonConfig {
  label: string
  tone?: 'primary' | 'dark' | 'ghost' | 'danger'
  /** 显式指定默认聚焦该按钮（如二次删除确认框中的 danger 确认按钮） */
  autoFocus?: boolean
  /** 在多选项网格弹窗中独占底部整行拉长显示（如独立收底的「取消」按钮，不与选项混排） */
  fullWidth?: boolean
  onPress?: () => void
}

export interface TVDialogQRCodeConfig {
  /** 要编码的链接（如 GitHub Releases / 项目主页） */
  url: string
  /** 二维码下方主标题 */
  title?: string
  /** 二维码下方副说明 */
  caption?: string
}

export interface TVDialogRequest {
  title: string
  message?: string
  qrCode?: TVDialogQRCodeConfig
  buttons: TVDialogButtonConfig[]
  onDismiss?: () => void
}

type TVDialogListener = (request: TVDialogRequest | null) => void

// 每个屏的 scaffold 各挂一个 TVDialogHost，这里必须用注册表而不是单值：
// 深层屏 pop 卸载时若只是把 activeListener 置 null，底屏的 Host 不会重注册，
// 全局弹窗（showTVDialog/confirmDialog/tipDialog）从此静默失效、await 永挂——
// 「我的歌单 → 歌单详情 → 返回 → 长按删除」确认框不弹就是这条链路（Settings.tsx 注释曾记录过）
const dialogHosts = new Set<TVDialogListener>()
let activeListener: TVDialogListener | null = null
// 首屏 TVDialogHost 挂载前若有弹窗请求（如启动阶段错误提示），暂存一份待首个 Host 挂载后立即弹出
let pendingDialogRequest: TVDialogRequest | null = null

/** 注册一个弹窗宿主，返回反注册函数（在 Host 卸载时调用） */
export const setTVDialogListener = (listener: TVDialogListener) => {
  dialogHosts.add(listener)
  activeListener = listener
  if (pendingDialogRequest) {
    const queued = pendingDialogRequest
    pendingDialogRequest = null
    listener(queued)
  }
  return () => {
    dialogHosts.delete(listener)
    if (activeListener === listener) {
      // 回退到仍挂载的宿主（Set 按插入序，最后一个 = 最上层屏）
      const remaining = [...dialogHosts]
      activeListener = remaining.length ? remaining[remaining.length - 1] : null
    }
  }
}

export const showTVDialog = (request: TVDialogRequest) => {
  if (activeListener) {
    activeListener(request)
  } else {
    pendingDialogRequest = request
  }
}

// 弹窗「真实可见」计数（v1.9.25）：与 setTVDialogActive（计数式让路）区分——
// 那个是「按键该不该让路」（二维码弹层也持有一份），这个是「弹窗是否正在显示」。
// 二维码弹层靠这个信号区分「这次 OK 是给结果弹窗的还是给自己的
let visibleDialogCount = 0
export const isTVDialogVisible = () => visibleDialogCount > 0

interface TVDialogProps {
  visible: boolean
  title: string
  message?: string
  qrCode?: TVDialogQRCodeConfig
  buttons: TVDialogButtonConfig[]
  onDismiss?: () => void
  /**
   * 弹窗内容标识。一个弹窗的按钮里立刻弹下一个弹窗时（例如「管理歌单」→「删除确认」），
   * visible 一直是 true，若不重置焦点，焦点会停在上一个弹窗停留的按钮上
   * —— 很容易在确认框里误按到「删除」。传 request 对象即可每次重置到初始按钮。
   */
  resetKey?: unknown
}

// 纯 Pressable 弹窗按钮：不用 Focusable/TVButton/引擎，React state → 条件样式 → 渲染，100% 可靠
const getToneStyle = (tone: string | undefined, p: TVPalette): ViewStyle => {
  switch (tone) {
    case 'danger': return { backgroundColor: p.dangerBg, borderColor: p.dangerBorder }
    case 'primary': return { backgroundColor: p.accentBg, borderColor: p.accentBorder }
    default: return { backgroundColor: p.pillBg, borderColor: p.border }
  }
}

const TVDialog = ({ visible, title, message, qrCode, buttons, onDismiss, resetKey }: TVDialogProps) => {
  const palette = useTVTheme()
  const isSmoothMode = useTVSmoothMode()
  const layout = useMemo(() => resolveDialogButtonLayout(buttons.length), [buttons.length])
  const [focusedIdx, setFocusedIdx] = useState(0)
  const [qrImage, setQrImage] = useState('')
  const focusedIdxRef = useRef(0)
  const buttonsRef = useRef(buttons)
  buttonsRef.current = buttons
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss
  // 弹窗真正可见的时间戳，用于启动后的短暂「忽略 select」防抖窗口
  const visibleAtRef = useRef(0)
  const resetKeyRef = useRef(resetKey)
  if (resetKeyRef.current !== resetKey) {
    resetKeyRef.current = resetKey
    if (visible) {
      // LegacyRoot 下连环弹窗同步 flush 后 useEffect 仍异步执行，先同步刷新防抖时间戳与焦点索引
      visibleAtRef.current = Date.now()
      focusedIdxRef.current = resolveInitialDialogButtonIndex(buttons)
    }
  }
  // 网格按钮与长正文遥控器滚屏状态（修复多选项弹窗焦点越出视口 & 更新日志无法遥控翻页）
  const gridScrollRef = useRef<ScrollView>(null)
  const gridViewportHRef = useRef(0)
  const gridScrollYRef = useRef(0)
  const gridRowLayoutsRef = useRef<Record<number, { y: number, height: number }>>({})
  const messageScrollRef = useRef<ScrollView>(null)
  const msgViewportHRef = useRef(0)
  const msgContentHRef = useRef(0)
  const msgScrollYRef = useRef(0)
  const [msgCanScroll, setMsgCanScroll] = useState(false)

  const syncMsgCanScroll = () => {
    setMsgCanScroll(msgContentHRef.current > msgViewportHRef.current + 6)
  }

  const qrUrl = qrCode?.url?.trim() ?? ''
  useEffect(() => {
    if (!visible || !qrUrl) {
      setQrImage('')
      return
    }
    let alive = true
    setQrImage('')
    void generateQRCodeBase64(qrUrl, 360).then(base64 => {
      if (alive) setQrImage(base64)
    }).catch(() => {
      if (alive) setQrImage('')
    })
    return () => { alive = false }
  }, [qrUrl, visible])

  useEffect(() => {
    if (!visible) return
    // 弹窗出现时强制关闭系统输入法按键放行，避免弹窗被 IME 吞键死锁
    setImePassthrough(false)
    visibleDialogCount += 1
    setTVDialogActive(true)
    const initialIdx = resolveInitialDialogButtonIndex(buttonsRef.current)
    setFocusedIdx(initialIdx)
    focusedIdxRef.current = initialIdx
    visibleAtRef.current = Date.now()
    gridScrollYRef.current = 0
    gridRowLayoutsRef.current = {}
    msgScrollYRef.current = 0
    msgContentHRef.current = 0
    setMsgCanScroll(false)
    requestAnimationFrame(() => {
      gridScrollRef.current?.scrollTo({ y: 0, animated: false })
      messageScrollRef.current?.scrollTo({ y: 0, animated: false })
    })

    const unsub = onTVRemoteEvent(({ eventType, eventKeyAction, repeatCount }) => {
      // 首次版权/许可协议弹窗层（zIndex 更高）显示期间完全让路，避免底层弹窗同帧吃掉同一记 OK/方向键
      if (isTVPactModalVisible()) {
        visibleAtRef.current = Date.now()
        return
      }
      // 长按连发必须忽略：Android 的 repeat 事件 eventKeyAction 仍然是 0（KEY_ACTION_DOWN），
      // 只有 repeatCount>0。用户长按 OK 打开本弹窗后手指还没松开，后续 repeat 会继续送到这里；
      // 若不忽略就会被当成一次全新的「确定」，立刻点到按钮把弹窗关掉。
      if (repeatCount > 0) return
      if (eventKeyAction !== 0) return
      // 双保险：开启后的 ~350ms 内忽略 select，保证长按手势的收尾事件不会误触弹窗按钮。
      if (eventType === 'select' && Date.now() - visibleAtRef.current < 350) return
      if (eventType === 'left' || eventType === 'right' || eventType === 'up' || eventType === 'down') {
        // 单钮 / 横排双钮弹窗中，↑ / ↓ 专用于滚动超长正文（如版本更新说明、错误详情）
        if (
          (eventType === 'up' || eventType === 'down') &&
          (layoutRef.current.mode === 'single' || layoutRef.current.mode === 'row') &&
          msgContentHRef.current > msgViewportHRef.current + 6
        ) {
          const maxY = Math.max(0, msgContentHRef.current - msgViewportHRef.current)
          const step = tvSize(120)
          const nextY = Math.max(0, Math.min(maxY, msgScrollYRef.current + (eventType === 'down' ? step : -step)))
          if (Math.abs(nextY - msgScrollYRef.current) > 1) {
            msgScrollYRef.current = nextY
            messageScrollRef.current?.scrollTo({ y: nextY, animated: true })
          }
          return
        }
        const next = resolveNextDialogButtonIndex(
          focusedIdxRef.current,
          eventType,
          buttonsRef.current.length,
          layoutRef.current,
          buttonsRef.current,
        )
        if (next !== focusedIdxRef.current) {
          focusedIdxRef.current = next
          setFocusedIdx(next)
        }
      } else if (eventType === 'select') {
        const btn = buttonsRef.current[focusedIdxRef.current]
        if (btn) {
          debugLog(`弹窗按钮: ${btn.label}`)
          // 必须先执行按钮动作再通知 onDismiss，并快照调用前的 onDismiss/resetKey，
          // 避免 confirmDialog 先 resolve(false) 或 LegacyRoot 同步 flush 把刚打开的二级弹窗当场关掉
          runDialogButtonPress({
            onPress: btn.onPress,
            getDismiss: () => onDismissRef.current,
            getResetKey: () => resetKeyRef.current,
          })
        }
      }
    })

    // 返回键关弹窗走统一路由（z=300 最高优先级，v1.9.24 返回键管线化改造）
    const unregisterBack = registerTVBack({
      z: 300,
      handler: () => {
        onDismissRef.current?.()
        return true
      },
    })

    return () => {
      visibleDialogCount -= 1
      setTVDialogActive(false)
      unsub()
      unregisterBack()
    }
  }, [visible, resetKey])

  // 多选项 2 列网格中焦点变化时自动把目标行滚进可见视口（解除 5+ 歌单/10+ 选项的视口裁切死角）
  useEffect(() => {
    if (!visible || layout.mode !== 'grid') return
    const allRows = buildDialogGridRows(buttons.length, buttons)
    const lastRow = allRows[allRows.length - 1]
    const hasPinnedFooter = Boolean(
      lastRow?.fullWidth &&
      lastRow.indices.length === 1 &&
      buttons[lastRow.indices[0]]?.fullWidth,
    )
    const bodyRows = hasPinnedFooter ? allRows.slice(0, -1) : allRows
    const rowIdx = bodyRows.findIndex(row => row.indices.includes(focusedIdx))
    if (rowIdx < 0) return

    const scroller = gridScrollRef.current
    const viewport = gridViewportHRef.current
    if (!scroller || viewport <= 0) return

    const measured = gridRowLayoutsRef.current[rowIdx]
    const rowTop = measured ? measured.y : rowIdx * tvSize(62)
    const rowHeight = measured ? measured.height : tvSize(52)
    const rowBottom = rowTop + rowHeight
    const margin = tvSize(10)
    const curY = gridScrollYRef.current
    if (rowBottom > curY + viewport - margin) {
      const targetY = Math.max(0, rowBottom - viewport + margin)
      gridScrollYRef.current = targetY
      scroller.scrollTo({ y: targetY, animated: true })
    } else if (rowTop < curY + margin) {
      const targetY = Math.max(0, rowTop - margin)
      gridScrollYRef.current = targetY
      scroller.scrollTo({ y: targetY, animated: true })
    }
  }, [buttons, focusedIdx, layout.mode, visible])

  if (!visible) return null

  const hasQrPanel = Boolean(qrUrl)
  const cardStyle: ViewStyle[] = [
    styles.card,
    hasQrPanel
      ? styles.cardWithQr
      : (layout.mode === 'grid' ? styles.cardWide : (layout.mode === 'stack' ? styles.cardMenu : styles.cardCompact)),
    { backgroundColor: palette.modalCardBg, borderColor: palette.border },
  ]

  const renderButton = (button: TVDialogButtonConfig, index: number, extraStyle?: ViewStyle) => {
    const focused = index === focusedIdx
    const isDanger = button.tone === 'danger'
    const idleColor = isDanger ? palette.dangerText : (button.tone === 'primary' ? palette.accentText : palette.text)
    const textColor = focused ? (isDanger ? '#FFFFFF' : palette.focusText) : idleColor
    return (
      <Pressable
        key={`${button.label}_${index}`}
        onPress={() => {
          runDialogButtonPress({
            onPress: button.onPress,
            getDismiss: () => onDismissRef.current,
            getResetKey: () => resetKeyRef.current,
          })
        }}
        style={[
          styles.btnBase,
          layout.mode === 'stack' ? styles.btnStack : null,
          layout.mode === 'row' ? styles.btnRowEqual : null,
          layout.mode === 'single' ? styles.btnSingle : null,
          extraStyle,
          getToneStyle(button.tone, palette),
          focused && (isDanger
            ? { backgroundColor: palette.focusDangerBg, borderColor: palette.focusBorder, ...(isSmoothMode ? null : styles.btnFocusedScale) }
            : { backgroundColor: palette.focusBg, borderColor: palette.focusBorder, ...(isSmoothMode ? null : styles.btnFocusedScale) }),
        ]}
      >
        <Text
          style={[
            styles.btnText,
            { color: textColor },
            focused && styles.btnTextFocused,
          ]}
          numberOfLines={1}
        >
          {button.label}
        </Text>
      </Pressable>
    )
  }

  const renderButtons = () => {
    if (layout.mode === 'single') {
      return (
        <View style={styles.singleWrap}>
          {buttons.map((button, index) => renderButton(button, index))}
        </View>
      )
    }
    if (layout.mode === 'row') {
      return (
        <View style={styles.rowWrap}>
          {buttons.map((button, index) => renderButton(button, index))}
        </View>
      )
    }
    if (layout.mode === 'stack') {
      return (
        <View style={styles.stackWrap}>
          {buttons.map((button, index) => renderButton(button, index))}
        </View>
      )
    }
    // 2 列等宽对称网格：普通选项每两项成排；末尾显式 fullWidth 按钮（如「取消」）固定在底部分隔线下方拉长收底
    const allRows = buildDialogGridRows(buttons.length, buttons)
    const lastRow = allRows[allRows.length - 1]
    const hasPinnedFooter = Boolean(
      lastRow?.fullWidth &&
      lastRow.indices.length === 1 &&
      buttons[lastRow.indices[0]]?.fullWidth,
    )
    const bodyRows = hasPinnedFooter ? allRows.slice(0, -1) : allRows
    const footerIndex = hasPinnedFooter ? lastRow.indices[0] : -1
    return (
      <>
        <ScrollView
          ref={gridScrollRef}
          style={styles.gridScroll}
          contentContainerStyle={styles.gridWrap}
          showsVerticalScrollIndicator={false}
          onLayout={e => { gridViewportHRef.current = e.nativeEvent.layout.height }}
          onScroll={e => { gridScrollYRef.current = e.nativeEvent.contentOffset.y }}
          scrollEventThrottle={80}
        >
          {bodyRows.map((row, rowIdx) => (
            <View
              key={`row_${rowIdx}`}
              style={styles.gridRow}
              onLayout={e => {
                gridRowLayoutsRef.current[rowIdx] = {
                  y: e.nativeEvent.layout.y,
                  height: e.nativeEvent.layout.height,
                }
              }}
            >
              {row.indices.map(btnIdx => (
                <View key={`cell_${btnIdx}`} style={row.fullWidth ? styles.gridCellFull : styles.gridCellHalf}>
                  {renderButton(
                    buttons[btnIdx],
                    btnIdx,
                    row.fullWidth ? styles.btnGridFull : styles.btnGridHalf,
                  )}
                </View>
              ))}
              {!row.fullWidth && row.indices.length === 1 ? <View style={styles.gridCellHalf} /> : null}
            </View>
          ))}
        </ScrollView>
        {hasPinnedFooter && footerIndex >= 0 ? (
          <View style={[styles.gridFooterWrap, { borderTopColor: palette.line }]}>
            {renderButton(buttons[footerIndex], footerIndex, styles.btnGridFooter)}
          </View>
        ) : null}
      </>
    )
  }

  return (
    <TVOverlayPortal>
      <View style={[styles.backdrop, { backgroundColor: palette.modalBackdrop }]}>
        <View style={cardStyle}>
        <View style={hasQrPanel ? styles.headerWithQr : styles.header}>
          <View style={hasQrPanel ? styles.headerCopyCol : undefined}>
            <TVText variant="cardTitle" style={styles.title} numberOfLines={2}>{title}</TVText>
            {message ? (
              <>
                <ScrollView
                  ref={messageScrollRef}
                  style={hasQrPanel ? styles.messageScrollQr : styles.messageScroll}
                  showsVerticalScrollIndicator={msgCanScroll}
                  onLayout={e => {
                    msgViewportHRef.current = e.nativeEvent.layout.height
                    syncMsgCanScroll()
                  }}
                  onContentSizeChange={(_, h) => {
                    msgContentHRef.current = h
                    syncMsgCanScroll()
                  }}
                  onScroll={e => { msgScrollYRef.current = e.nativeEvent.contentOffset.y }}
                  scrollEventThrottle={80}
                >
                  <TVText variant="caption" color={palette.subtext} style={styles.message}>{message}</TVText>
                </ScrollView>
                {msgCanScroll && (layout.mode === 'single' || layout.mode === 'row') ? (
                  <TVText variant="caption" color={palette.dimText} style={styles.msgScrollHint}>
                    按 ↑ / ↓ 键滚动查看完整内容
                  </TVText>
                ) : null}
              </>
            ) : null}
          </View>
          {hasQrPanel ? (
            <View style={[styles.qrPanel, { backgroundColor: palette.subtleBg, borderColor: palette.line }]}>
              <View style={styles.qrFrame}>
                {qrImage
                  ? <Image source={{ uri: qrImage }} style={styles.qrImage as ImageStyle} resizeMode="contain" />
                  : <TVText variant="caption" color="#4B5563">生成中…</TVText>}
              </View>
              {qrCode?.title ? (
                <TVText variant="caption" color={palette.text} style={styles.qrTitle} numberOfLines={1}>
                  {qrCode.title}
                </TVText>
              ) : null}
              {qrCode?.caption ? (
                <TVText variant="caption" color={palette.dimText} style={styles.qrCaption} numberOfLines={2}>
                  {qrCode.caption}
                </TVText>
              ) : null}
            </View>
          ) : null}
        </View>
          <View style={[styles.divider, { backgroundColor: palette.line }]} />
          {renderButtons()}
        </View>
      </View>
    </TVOverlayPortal>
  )
}

export const TVDialogHost = memo(() => {
  const [request, setRequest] = useState<TVDialogRequest | null>(null)
  useEffect(() => setTVDialogListener(setRequest), [])
  return (
    <TVDialog
      visible={!!request}
      resetKey={request}
      title={request?.title ?? ''}
      message={request?.message}
      qrCode={request?.qrCode}
      buttons={request?.buttons ?? []}
      onDismiss={() => {
        // 先行 btn.onPress 若已同步打开二级弹窗（如设置页「删除使用中音源」/「开启更新提醒」），
        // setRequest 队列里已是新 request；只有当前仍为正在关闭的这一份才清成 null
        const closing = request
        setRequest(prev => resolveDismissedDialogRequest(prev, closing))
        closing?.onDismiss?.()
      }}
    />
  )
})

const styles: Record<string, ViewStyle | TextStyle> = {
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 48,
    shadowColor: 'transparent',
  },
  card: {
    maxWidth: '86%',
    maxHeight: '84%',
    borderRadius: tvSize(26),
    borderWidth: 1,
    paddingTop: tvSize(26),
    paddingBottom: tvSize(24),
    paddingHorizontal: tvSize(28),
  },
  cardCompact: {
    width: tvSize(560),
  },
  cardMenu: {
    width: tvSize(540),
  },
  cardWide: {
    width: tvSize(720),
  },
  cardWithQr: {
    width: tvSize(860),
    maxWidth: '90%',
  },
  header: {
    gap: tvSize(6),
  },
  headerWithQr: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: tvSize(22),
  },
  headerCopyCol: {
    flex: 1,
    minWidth: 0,
    gap: tvSize(8),
  },
  title: {
    fontSize: tvFont(24),
    lineHeight: tvFont(31),
  },
  messageScroll: {
    maxHeight: tvSize(280),
  },
  messageScrollQr: {
    maxHeight: tvSize(320),
  },
  message: {
    fontSize: tvFont(15),
    lineHeight: tvFont(22),
  },
  msgScrollHint: {
    fontSize: tvFont(12),
    marginTop: tvSize(4),
  },
  qrPanel: {
    width: tvSize(218),
    borderRadius: tvSize(18),
    borderWidth: 1,
    paddingVertical: tvSize(14),
    paddingHorizontal: tvSize(14),
    alignItems: 'center',
    justifyContent: 'center',
    gap: tvSize(8),
    flexShrink: 0,
  },
  qrFrame: {
    width: tvSize(172),
    height: tvSize(172),
    borderRadius: tvSize(14),
    padding: tvSize(8),
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrImage: {
    width: '100%',
    height: '100%',
  },
  qrTitle: {
    fontSize: tvFont(14),
    fontWeight: '800',
    textAlign: 'center',
  },
  qrCaption: {
    fontSize: tvFont(12),
    lineHeight: tvFont(16),
    textAlign: 'center',
  },
  divider: {
    height: 1,
    marginTop: tvSize(16),
    marginBottom: tvSize(16),
  },
  singleWrap: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  rowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tvSize(14),
  },
  stackWrap: {
    gap: tvSize(10),
  },
  gridScroll: {
    maxHeight: tvSize(320),
    marginHorizontal: -tvSize(12),
  },
  gridWrap: {
    gap: tvSize(10),
    paddingHorizontal: tvSize(12),
    paddingVertical: tvSize(6),
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: tvSize(12),
  },
  gridCellHalf: {
    flex: 1,
    minWidth: 0,
  },
  gridCellFull: {
    flex: 1,
    minWidth: 0,
  },
  gridFooterWrap: {
    marginTop: tvSize(12),
    paddingTop: tvSize(12),
    borderTopWidth: 1,
  },
  btnGridFooter: {
    width: '100%',
    minHeight: tvSize(48),
    borderRadius: tvSize(16),
  },
  btnBase: {
    minHeight: tvSize(52),
    paddingHorizontal: tvSize(22),
    paddingVertical: tvSize(12),
    borderRadius: tvSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  btnSingle: {
    minWidth: tvSize(176),
    borderRadius: tvSize(26),
  },
  btnRowEqual: {
    flex: 1,
    borderRadius: tvSize(18),
  },
  btnStack: {
    width: '100%',
  },
  btnGridHalf: {
    width: '100%',
    minWidth: 0,
  },
  btnGridFull: {
    width: '100%',
  },
  btnFocusedScale: {
    transform: [{ scale: 1.03 }],
  },
  btnText: {
    fontWeight: '800',
    fontSize: tvFont(17),
  },
  btnTextFocused: {},
}

export default TVDialog
