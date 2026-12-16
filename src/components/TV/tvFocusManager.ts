import { createContext } from 'react'
import { findNodeHandle } from 'react-native'
import type { ComponentRef } from 'react'
import type { Pressable } from 'react-native'
import { requestTVFocus } from '@/utils/nativeModules/utils'

type Direction = 'up' | 'down' | 'left' | 'right'

type FocusTargetRef = ComponentRef<typeof Pressable>

interface FocusTarget {
  id: number
  scopeId: string
  ref: FocusTargetRef | null
  cachedHandle: number | null
  preferred: boolean
  active: boolean
  skipNativeFocus?: boolean
  rect: FocusRect | null
  nextFocusUp?: number
  nextFocusDown?: number
  nextFocusLeft?: number
  nextFocusRight?: number
  onPress?: () => void
  onLongPress?: () => void
}

type FocusStateListener = (focused: boolean) => void

interface FocusRect {
  x: number
  y: number
  width: number
  height: number
}

export const TVFocusScopeContext = createContext('tv-root')
/** 保活隐藏 Tab 子树开关：为 false 时对应子树内的 Focusable 自动对焦点引擎与原生聚焦隐身 */
export const TVFocusActiveContext = createContext(true)
const targets = new Map<number, FocusTarget>()
/** 作用域 -> 目标集合倒排索引，避免 getScopedTargets 每次全量复制所有压栈屏目标 */
const scopeTargetIndex = new Map<string, Set<FocusTarget>>()
/** 原生 view tag -> FocusTarget 倒排索引，让显式 nextFocus* 与 focusTVTargetByRef 保持真正 O(1) 查找 */
const nativeHandleIndex = new Map<number, FocusTarget>()
const focusListeners = new Map<number, FocusStateListener>()
let activeTargetId: number | null = null
let activeScopeId: string | null = null
let lastProgrammaticFocusAt = 0
let fallbackTimer: ReturnType<typeof setTimeout> | null = null
let nextTargetId = 1

const unlinkTargetHandle = (target: FocusTarget) => {
  if (target.cachedHandle != null && nativeHandleIndex.get(target.cachedHandle) === target) {
    nativeHandleIndex.delete(target.cachedHandle)
  }
  target.cachedHandle = null
}

const syncTargetHandle = (target: FocusTarget): number | null => {
  const nextHandle = target.ref ? findNodeHandle(target.ref) : null
  if (target.cachedHandle !== nextHandle) {
    if (target.cachedHandle != null && nativeHandleIndex.get(target.cachedHandle) === target) {
      nativeHandleIndex.delete(target.cachedHandle)
    }
    target.cachedHandle = nextHandle
  }
  if (nextHandle != null) {
    nativeHandleIndex.set(nextHandle, target)
  }
  return nextHandle
}

const centerX = (rect: FocusRect) => rect.x + rect.width / 2
const centerY = (rect: FocusRect) => rect.y + rect.height / 2
const getDirectionalThreshold = (from: FocusRect, to: FocusRect, direction: Direction) => {
  const primarySize = direction === 'up' || direction === 'down'
    ? Math.min(from.height, to.height)
    : Math.min(from.width, to.width)
  return Math.max(14, primarySize * 0.28)
}

const isVisibleRect = (rect: FocusRect | null): rect is FocusRect => {
  return !!rect && rect.width > 1 && rect.height > 1
}

const requestNativeFocus = (target: FocusTarget) => {
  const tag = getNativeHandle(target)
  if (tag) {
    requestTVFocus(tag)
    return
  }
  target.ref?.focus?.()
}

const emitFocusState = (id: number | null, focused: boolean) => {
  if (!id) return
  focusListeners.get(id)?.(focused)
}

const clearActiveTarget = () => {
  if (activeTargetId) emitFocusState(activeTargetId, false)
  activeTargetId = null
}

export const blurActiveTVTarget = clearActiveTarget

const addTargetToScope = (target: FocusTarget) => {
  let set = scopeTargetIndex.get(target.scopeId)
  if (!set) {
    set = new Set<FocusTarget>()
    scopeTargetIndex.set(target.scopeId, set)
  }
  set.add(target)
}

const removeTargetFromScope = (scopeId: string, target: FocusTarget) => {
  const set = scopeTargetIndex.get(scopeId)
  if (!set) return
  set.delete(target)
  if (set.size === 0) scopeTargetIndex.delete(scopeId)
}

const setActiveTarget = (target: FocusTarget) => {
  if (activeTargetId && activeTargetId !== target.id) emitFocusState(activeTargetId, false)
  activeTargetId = target.id
  lastProgrammaticFocusAt = Date.now()
  emitFocusState(target.id, true)
  if (!target.skipNativeFocus) requestNativeFocus(target)
}

const getScopedTargets = () => {
  const source = activeScopeId ? scopeTargetIndex.get(activeScopeId) : targets.values()
  if (!source) return []
  const result: FocusTarget[] = []
  for (const target of source) {
    if (target.active) result.push(target)
  }
  return result
}

const findScopedTargetByHandle = (handle: number): FocusTarget | null => {
  const indexed = nativeHandleIndex.get(handle)
  if (indexed && indexed.active && indexed.ref && (!activeScopeId || indexed.scopeId === activeScopeId)) {
    if (indexed.cachedHandle === handle) return indexed
    if (syncTargetHandle(indexed) === handle) return indexed
  }
  const source = activeScopeId ? scopeTargetIndex.get(activeScopeId) : targets.values()
  if (!source) return null
  for (const target of source) {
    if (!target.active) continue
    if (target.cachedHandle != null && target.cachedHandle !== handle) continue
    if (syncTargetHandle(target) === handle) return target
  }
  return null
}

// 单目标测量超时（v1.9.25 防死锁 + v1.9.34 收紧至 260ms，避免半挂载视图拖慢空间回退测量）：
// 视图卸载/重挂瞬间的 measureInWindow 在部分机型上永远不回调，测量必须可快速失败
const MEASURE_TIMEOUT_MS = 260

const measureTarget = async(target: FocusTarget) => new Promise<FocusTarget | null>(resolve => {
  if (!target.ref?.measureInWindow) {
    resolve(null)
    return
  }

  let settled = false
  const finish = (value: FocusTarget | null) => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    resolve(value)
  }
  const timer = setTimeout(() => { finish(null) }, MEASURE_TIMEOUT_MS)

  target.ref.measureInWindow((x, y, width, height) => {
    target.rect = { x, y, width, height }
    finish(isVisibleRect(target.rect) ? target : null)
  })
})

const measureTargets = async() => {
  const measured = await Promise.all(getScopedTargets().map(measureTarget))
  return measured.filter(Boolean) as FocusTarget[]
}

const getActiveTarget = (measured: FocusTarget[]) => {
  if (activeTargetId) {
    const active = measured.find(target => target.id === activeTargetId)
    if (active) return active
  }
  return measured.find(target => target.preferred) ?? measured[0] ?? null
}

const getNativeHandle = (target: FocusTarget) => {
  if (!target.ref) {
    if (target.cachedHandle != null) unlinkTargetHandle(target)
    return null
  }
  if (target.cachedHandle != null) return target.cachedHandle
  return syncTargetHandle(target)
}

const getExplicitNextFocusHandle = (target: FocusTarget, direction: Direction) => {
  switch (direction) {
    case 'up': return target.nextFocusUp
    case 'down': return target.nextFocusDown
    case 'left': return target.nextFocusLeft
    case 'right': return target.nextFocusRight
  }
}

const getCandidateScore = (from: FocusRect, to: FocusRect, direction: Direction) => {
  const fromX = centerX(from)
  const fromY = centerY(from)
  const toX = centerX(to)
  const toY = centerY(to)
  const dx = toX - fromX
  const dy = toY - fromY
  const sameColumnPenalty = Math.abs(dx)
  const sameRowPenalty = Math.abs(dy)
  const minDistance = getDirectionalThreshold(from, to, direction)

  switch (direction) {
    case 'up':
      if (dy >= -minDistance) return null
      return Math.abs(dy) * 1000 + sameColumnPenalty
    case 'down':
      if (dy <= minDistance) return null
      return Math.abs(dy) * 1000 + sameColumnPenalty
    case 'left':
      if (dx >= -minDistance) return null
      return Math.abs(dx) * 1000 + sameRowPenalty
    case 'right':
      if (dx <= minDistance) return null
      return Math.abs(dx) * 1000 + sameRowPenalty
  }
}

/**
 * 两个矩形在垂直方向是否有实质重叠（用于左右移动判定「同一排」）。
 * 留出微小阈值防止相邻两行因 1px 亚像素贴边而误判为同一排。
 */
const hasVerticalOverlap = (from: FocusRect, to: FocusRect) => {
  const overlap = Math.min(from.y + from.height, to.y + to.height) - Math.max(from.y, to.y)
  const minOverlap = Math.min(4, Math.min(from.height, to.height) * 0.15)
  return overlap > minOverlap
}

/**
 * 两个矩形在水平方向是否有重叠（用于上下移动判定「同一列」）。
 */
const hasHorizontalOverlap = (from: FocusRect, to: FocusRect) =>
  Math.min(from.x + from.width, to.x + to.width) > Math.max(from.x, to.x)

/**
 * 从候选里挑出「同排 / 同列」的那些。
 *
 * 1. 左右移动（horizontalMove）：严格限定在当前水平带（有垂直重叠）内，
 *    到排头/排尾找不到同排候选时直接返回空数组、原地停住，绝不退回全屏打分斜飞到
 *    上方顶栏或下方无关卡片（对齐 Apple tvOS / Netflix / YouTube TV 的 Focus Group 边界约束；
 *    需要跨栏切换的场景通过显式 nextFocusLeft/Right 指定）。
 * 2. 上下移动：优先选有水平重叠的同列候选，没有时再退回全局打分（例如从靠右的顶栏
 *    按「下」进入靠左的 Hero 按钮）。
 */
const getSameBandCandidates = (from: FocusRect, candidates: Array<{ target: FocusTarget, score: number }>, direction: Direction) => {
  const horizontalMove = direction === 'left' || direction === 'right'
  const inBand = candidates.filter(({ target }) => {
    if (!target.rect) return false
    return horizontalMove ? hasVerticalOverlap(from, target.rect) : hasHorizontalOverlap(from, target.rect)
  })
  if (horizontalMove) return inBand
  return inBand.length ? inBand : candidates
}

export const setActiveTVFocusScope = (scopeId: string) => {
  if (activeScopeId !== scopeId) {
    clearActiveTarget()
    activeScopeId = scopeId
  }
  scheduleTVInitialFocus()
}

export const clearActiveTVFocusScope = (scopeId: string) => {
  if (activeScopeId === scopeId) {
    clearActiveTarget()
    activeScopeId = null
  }
}

export const isActiveTVFocusScope = (scopeId: string) => activeScopeId === scopeId
export const getActiveTVFocusScope = () => activeScopeId

/** 查询当前焦点目标对应的原生组件 ref（同步只读，用于主壳判断焦点是否在顶栏） */
export const getActiveTVTargetRef = (): FocusTargetRef | null => {
  const active = activeTargetId ? targets.get(activeTargetId) : null
  if (!active) return null
  if (activeScopeId && active.scopeId !== activeScopeId) return null
  return active.ref
}

/** 同步判断某个 Focusable ref 当前是否正处于焦点状态 */
export const isTVTargetRefFocused = (ref: FocusTargetRef | null): boolean => {
  if (!ref) return false
  const activeRef = getActiveTVTargetRef()
  if (!activeRef) return false
  if (activeRef === ref) return true
  const activeHandle = findNodeHandle(activeRef)
  const targetHandle = findNodeHandle(ref)
  return Boolean(activeHandle && targetHandle && activeHandle === targetHandle)
}

export const registerTVFocusTarget = (scopeId: string, ref: FocusTargetRef | null, preferred: boolean, onPress?: () => void, active = true) => {
  const id = nextTargetId++
  const target: FocusTarget = { id, scopeId, ref, cachedHandle: null, preferred, active, rect: null, onPress }
  targets.set(id, target)
  addTargetToScope(target)
  syncTargetHandle(target)

  if (active && preferred && (!activeScopeId || activeScopeId === scopeId)) scheduleTVInitialFocus()

  return id
}

export const updateTVFocusTarget = (id: number, patch: Partial<Omit<FocusTarget, 'id'>>) => {
  const target = targets.get(id)
  if (!target) return
  const prevRef = target.ref
  const prevScopeId = target.scopeId
  const nextActive = patch.active ?? target.active
  Object.assign(target, patch, { active: nextActive })
  if (target.scopeId !== prevScopeId) {
    removeTargetFromScope(prevScopeId, target)
    addTargetToScope(target)
  }
  if (target.ref !== prevRef || target.cachedHandle == null) {
    syncTargetHandle(target)
  }
  if (!nextActive && activeTargetId === id) {
    emitFocusState(id, false)
    activeTargetId = null
  }
}

export const unregisterTVFocusTarget = (id: number) => {
  if (activeTargetId === id) emitFocusState(id, false)
  const target = targets.get(id)
  if (target) {
    unlinkTargetHandle(target)
    removeTargetFromScope(target.scopeId, target)
  }
  focusListeners.delete(id)
  targets.delete(id)
  if (activeTargetId === id) activeTargetId = null
}

// 慢速 Android TV 上 requestTVFocus 的异步 onFocus 回声可能在 50~180ms 后才跨桥回到 JS；
// 此时若用户已连续按下方向键切到下一个目标，旧回声不得把焦点倒拽回去
const STALE_NATIVE_FOCUS_ECHO_MS = 250

export const notifyTVTargetFocused = (id: number): boolean => {
  if (activeTargetId === id) return true
  if (activeTargetId !== null && Date.now() - lastProgrammaticFocusAt < STALE_NATIVE_FOCUS_ECHO_MS) {
    return false
  }
  if (activeTargetId && activeTargetId !== id) emitFocusState(activeTargetId, false)
  activeTargetId = id
  emitFocusState(id, true)
  return true
}

/** 拦截快速往返按键时旧 requestTVFocus 延迟回传的 onBlur 回声，避免刚切回的当前目标焦点框闪灭 */
export const notifyTVTargetBlurred = (id: number): boolean => {
  if (activeTargetId === id && Date.now() - lastProgrammaticFocusAt < STALE_NATIVE_FOCUS_ECHO_MS) {
    return false
  }
  return true
}

export const subscribeTVTargetFocusState = (id: number, listener: FocusStateListener) => {
  focusListeners.set(id, listener)
  listener(activeTargetId === id)
  return () => {
    if (focusListeners.get(id) === listener) focusListeners.delete(id)
  }
}

export const focusPreferredTVTarget = async() => {
  // O(1) 同步快路径：已有仍在当前活动域内且挂载完好的焦点直接返回，免去对全屏 30+ 卡片发 measureInWindow 桥接风暴
  if (activeTargetId) {
    const active = targets.get(activeTargetId)
    if (active && active.active && active.ref && (!activeScopeId || active.scopeId === activeScopeId)) {
      return true
    }
  }
  // 无活动焦点时，优先直接落焦当前活动域内最后一个已挂载的 preferred 目标（同步零 IPC 延迟）
  let fastPreferred: FocusTarget | null = null
  for (const t of targets.values()) {
    if (!t.active || !t.ref) continue
    if (activeScopeId && t.scopeId !== activeScopeId) continue
    if (t.preferred) fastPreferred = t
  }
  if (fastPreferred) {
    setActiveTarget(fastPreferred)
    return true
  }

  const measured = await measureTargets()
  if (activeTargetId) {
    const active = measured.find(target => target.id === activeTargetId)
    if (active) return true
  }
  let target: FocusTarget | null = null
  for (const t of measured) {
    if (t.preferred) target = t
  }
  if (!target) target = measured[0]
  if (!target) return false
  setActiveTarget(target)
  return true
}

export const scheduleTVInitialFocus = () => {
  if (fallbackTimer) clearTimeout(fallbackTimer)
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null
    void focusPreferredTVTarget()
  }, 120)
}

// Issue #11：列表页按住方向键连发时，moveTVFocusInner 的 measureTargets（对全部
// 注册目标逐个 measureInWindow 异步往返）还在途，后续 repeat 事件到达就被丢弃——
// 老电视上尤其明显（「延迟、不跟手」）。这里做合并排队：移动在途时只记下最新
// 方向，当前移动完成后立刻接着执行，长按即连续步进不丢帧。
let moveInFlight = false
let queuedMoveDirection: Direction | null = null

/**
 * 同步零定时器 O(1) 显式邻居快路径：
 * 命中显式 nextFocus* 或自锁边界时直接返回 boolean，完全跳过 async Promise.race 与 650ms 原生 Timing 定时器创建；
 * 返回 null 表示需要走异步 measureTargets 空间回退。
 */
const tryMoveTVFocusSync = (direction: Direction): boolean | null => {
  const currentActive = activeTargetId ? targets.get(activeTargetId) ?? null : null
  if (!currentActive?.active || (activeScopeId && currentActive.scopeId !== activeScopeId)) {
    return null
  }
  const explicitHandle = getExplicitNextFocusHandle(currentActive, direction)
  if (!explicitHandle) return null
  if (explicitHandle === getNativeHandle(currentActive)) return false
  const directTarget = findScopedTargetByHandle(explicitHandle)
  if (directTarget?.ref) {
    setActiveTarget(directTarget)
    return true
  }
  return null
}

export const moveTVFocus = async(direction: Direction): Promise<boolean> => {
  if (!moveInFlight) {
    const syncResult = tryMoveTVFocusSync(direction)
    if (syncResult !== null) return syncResult
  }
  if (moveInFlight) {
    queuedMoveDirection = direction
    return false
  }
  moveInFlight = true
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null
  try {
    // 总看门狗：即便某个环节意外挂起（measure 超时之外的路径），moveInFlight 也必须
    // 在有限时间内复位，否则一次卡顿就演变成「焦点永久死锁、重启才能恢复」
    return await Promise.race([
      moveTVFocusInner(direction),
      new Promise<boolean>(resolve => {
        watchdogTimer = setTimeout(() => { resolve(false) }, 650)
      }),
    ])
  } finally {
    if (watchdogTimer) clearTimeout(watchdogTimer)
    // eslint-disable-next-line require-atomic-updates
    moveInFlight = false
    if (queuedMoveDirection) {
      const next = queuedMoveDirection
      queuedMoveDirection = null
      void moveTVFocus(next)
    }
  }
}

const moveTVFocusInner = async(direction: Direction) => {
  const syncResult = tryMoveTVFocusSync(direction)
  if (syncResult !== null) return syncResult

  const measured = await measureTargets()
  const active = getActiveTarget(measured)
  if (!active?.rect) {
    const preferred = measured.find(target => target.preferred) ?? measured[0]
    if (!preferred) return false
    setActiveTarget(preferred)
    return true
  }

  const explicitHandle = getExplicitNextFocusHandle(active, direction)
  if (explicitHandle) {
    // 显式指向自身（nextFocus*={selfHandle}）：边缘硬截停，直接原地不动且不重发原生聚焦
    if (explicitHandle === getNativeHandle(active)) return false
    const explicitTarget = measured.find(item => getNativeHandle(item) === explicitHandle) ?? null
    if (explicitTarget) {
      setActiveTarget(explicitTarget)
      return true
    }
  }

  const candidates: Array<{ target: FocusTarget, score: number }> = []
  for (const target of measured) {
    if (target.id === active.id || !target.rect) continue
    const score = getCandidateScore(active.rect, target.rect, direction)
    if (score == null) continue
    candidates.push({ target, score })
  }
  if (!candidates.length) return false

  // 同排（左右移动）/ 同列（上下移动）优先，避免顶部导航条抢走同一排的卡片，详见 getSameBandCandidates
  const pool = getSameBandCandidates(active.rect, candidates, direction)

  let best: { target: FocusTarget, score: number } | null = null
  for (const candidate of pool) {
    if (!best || candidate.score < best.score) best = candidate
  }

  if (!best) return false
  setActiveTarget(best.target)
  return true
}

/** 按组件 ref 直接聚焦某个目标（测量后 setActiveTarget）。
 * 供页面里「程序性移动焦点」的场景使用（如详情页从操作按钮下键进列表首行）。
 * 旧做法靠 preferred 翻转+重调度间接实现，初始焦点改为仅挂载时调度后不再可用（09-22）。 */
export const focusTVTargetByRef = async(ref: FocusTargetRef | null) => {
  if (!ref) return false
  const handle = findNodeHandle(ref)
  if (handle) {
    const directTarget = findScopedTargetByHandle(handle)
    if (directTarget) {
      setActiveTarget(directTarget)
      return true
    }
  }
  const measured = await measureTargets()
  const target = measured.find(item => getNativeHandle(item) === handle) ?? null
  if (!target) return false
  setActiveTarget(target)
  return true
}

export const pressActiveTVTarget = () => {
  const active = activeTargetId ? targets.get(activeTargetId) : null
  if (activeScopeId && active?.scopeId !== activeScopeId) return
  active?.onPress?.()
}

/** 当前聚焦目标是否具备长按能力 */
export const activeTargetHasLongPress = () => {
  const active = activeTargetId ? targets.get(activeTargetId) : null
  if (activeScopeId && active?.scopeId !== activeScopeId) return false
  return !!active?.onLongPress
}

/** 触发当前聚焦目标的长按动作 */
export const longPressActiveTVTarget = () => {
  const active = activeTargetId ? targets.get(activeTargetId) : null
  if (activeScopeId && active?.scopeId !== activeScopeId) return
  active?.onLongPress?.()
}

/** 弹窗激活标记：弹窗打开时控制器让路，弹窗自己处理按键。
 * 计数式获取/释放（v1.9.25 实测反馈「结果弹窗按 OK 后焦点卡住」）：
 * 旧实现是单布尔 + 二维码弹层「每个按键重新断言」——弹窗关闭把标志置 false 后、
 * 重断言生效前的窗口期，焦点控制器会抢先处理不该处理的按键（注册顺序在前），
 * 触发幻影按压/长按计时器。计数式下弹窗关闭只释放自己那一份，
 * 二维码弹层仍持有的让路不消失，从结构上消灭空窗。 */
let tvDialogActiveCount = 0
export const setTVDialogActive = (active: boolean) => {
  tvDialogActiveCount = Math.max(0, tvDialogActiveCount + (active ? 1 : -1))
}
export const isTVDialogActive = () => tvDialogActiveCount > 0
