/**
 * 弹窗宿主关闭态、默认焦点、统一布局与四向导航纯逻辑（从 TVDialog.tsx 抽出以便零依赖单测）。
 */

export interface TVDialogFocusCandidate {
  tone?: 'primary' | 'dark' | 'ghost' | 'danger'
  autoFocus?: boolean
  fullWidth?: boolean
}

export type TVDialogLayoutMode = 'single' | 'row' | 'stack' | 'grid'

export interface TVDialogLayoutSpec {
  mode: TVDialogLayoutMode
  columns: 1 | 2
}

export interface TVDialogGridRow {
  indices: number[]
  /** 独占整行的拉长按钮（如底部独立的「取消」按钮或奇数收尾单钮） */
  fullWidth: boolean
}

/**
 * 统一决定二级弹窗按钮分布策略，杜绝旧版 flexWrap 右对齐导致的锯齿与孤立按钮：
 * - 1 个按钮：单钮紧凑居中/右对齐（single）
 * - 2 个按钮：50/50 等宽双列横排（row，左次要/取消，右确认/主操作）
 * - 3~5 个按钮：全宽等齐纵向操作表（stack，适配歌曲长按菜单、歌手菜单、音质选择等）
 * - 6 个及以上：两列等宽对称网格（grid），显式 fullWidth 按钮（如底部「取消」）独立拉长收底，不与选项混排
 */
export const resolveDialogButtonLayout = (count: number): TVDialogLayoutSpec => {
  if (count <= 1) return { mode: 'single', columns: 1 }
  if (count === 2) return { mode: 'row', columns: 2 }
  if (count <= 5) return { mode: 'stack', columns: 1 }
  return { mode: 'grid', columns: 2 }
}

/**
 * 将 grid 模式按钮切分为行结构：
 * - 普通按钮每两项成一排；
 * - 遇到显式 `fullWidth: true` 的按钮（如底部「取消」）先结束当前半行，再让该按钮独占拉长整行；
 * - 未显式传 buttons 元数据时，兼容旧逻辑（按 2 列切分，奇数末项独占整行）。
 */
export const buildDialogGridRows = (
  total: number,
  buttons?: readonly TVDialogFocusCandidate[],
): TVDialogGridRow[] => {
  const rows: TVDialogGridRow[] = []
  let pending: number[] = []
  for (let i = 0; i < total; i++) {
    const isExplicitFull = Boolean(buttons?.[i]?.fullWidth)
    if (isExplicitFull) {
      if (pending.length) {
        rows.push({ indices: pending, fullWidth: false })
        pending = []
      }
      rows.push({ indices: [i], fullWidth: true })
      continue
    }
    pending.push(i)
    if (pending.length === 2) {
      rows.push({ indices: pending, fullWidth: false })
      pending = []
    }
  }
  if (pending.length) {
    // 无后续显式 fullWidth 按钮时的奇数末项，沿用旧逻辑拉满整行收底
    rows.push({ indices: pending, fullWidth: true })
  }
  return rows
}

/** 根据弹窗当前布局模式计算四向方向键的下一个按钮索引 */
export const resolveNextDialogButtonIndex = (
  current: number,
  direction: 'up' | 'down' | 'left' | 'right',
  total: number,
  layout: TVDialogLayoutSpec,
  buttons?: readonly TVDialogFocusCandidate[],
): number => {
  if (total <= 1) return 0
  const idx = Math.max(0, Math.min(total - 1, current))

  if (layout.mode === 'row') {
    if (direction === 'left') return Math.max(0, idx - 1)
    if (direction === 'right') return Math.min(total - 1, idx + 1)
    return idx
  }

  if (layout.mode === 'stack') {
    if (direction === 'up' || direction === 'left') return Math.max(0, idx - 1)
    if (direction === 'down' || direction === 'right') return Math.min(total - 1, idx + 1)
    return idx
  }

  // grid：按真实行结构（支持任意位置 fullWidth 独立整行按钮）精准四向移动
  const rows = buildDialogGridRows(total, buttons)
  let rowIdx = 0
  let colIdx = 0
  for (let r = 0; r < rows.length; r++) {
    const c = rows[r].indices.indexOf(idx)
    if (c >= 0) {
      rowIdx = r
      colIdx = c
      break
    }
  }
  const curRow = rows[rowIdx]
  if (direction === 'left') {
    return colIdx > 0 ? curRow.indices[colIdx - 1] : idx
  }
  if (direction === 'right') {
    return colIdx + 1 < curRow.indices.length ? curRow.indices[colIdx + 1] : idx
  }
  if (direction === 'up') {
    if (rowIdx <= 0) return idx
    const prevRow = rows[rowIdx - 1]
    return prevRow.indices[Math.min(colIdx, prevRow.indices.length - 1)]
  }
  if (direction === 'down') {
    if (rowIdx + 1 >= rows.length) return idx
    const nextRow = rows[rowIdx + 1]
    return nextRow.indices[Math.min(colIdx, nextRow.indices.length - 1)]
  }
  return idx
}

/**
 * 当一级弹窗的按钮 onPress 同步打开二级弹窗（如设置页「删除使用中音源」/「开启更新提醒」）时，
 * 随后紧跟的旧弹窗 onDismiss 绝不能把已更新的 current 清成 null。
 */
export const resolveDismissedDialogRequest = <T>(current: T | null, closing: T | null): T | null => {
  return current === closing ? null : current
}

/**
 * 按「先执行按钮回调、再关闭当前弹窗」的安全顺序触发弹窗按钮：
 * - RN 0.73 Paper（newArchEnabled=false）运行在 LegacyRoot 下，NativeEventEmitter 回调不在
 *   batchedUpdates 内；若 onPress 同步打开二级弹窗（如设置页「音频缓存上限」/ 删除确认），
 *   setState 会同步 flush 并把最新的 onDismissRef/resetKeyRef 覆写成新弹窗。
 * - 先快照调用前的 dismiss 与 resetKey，并在 resetKey 已变化时跳过 dismiss，
 *   确保同步（LegacyRoot）与批处理两种模式下都不会误关刚打开的新弹窗。
 */
export const runDialogButtonPress = (params: {
  onPress?: () => void
  getDismiss: () => (() => void) | undefined
  getResetKey: () => unknown
}): void => {
  const dismissBefore = params.getDismiss()
  const resetKeyBefore = params.getResetKey()
  params.onPress?.()
  if (params.getResetKey() === resetKeyBefore) {
    dismissBefore?.()
  }
}

/**
 * 计算弹窗默认聚焦按钮索引：
 * 1. 显式 autoFocus=true 优先（用于二次确认框里的 danger 删除/清空主操作，或高危菜单里的安全取消）
 * 2. 否则选第一个 tone='primary' 主按钮
 * 3. 否则回退第一个按钮
 */
export const resolveInitialDialogButtonIndex = (buttons: readonly TVDialogFocusCandidate[]): number => {
  const autoIdx = buttons.findIndex(btn => btn.autoFocus)
  if (autoIdx >= 0) return autoIdx
  const primaryIdx = buttons.findIndex(btn => btn.tone === 'primary')
  return primaryIdx >= 0 ? primaryIdx : 0
}
