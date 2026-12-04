/**
 * 弹窗宿主关闭态、默认焦点、统一布局与四向导航纯逻辑（从 TVDialog.tsx 抽出以便零依赖单测）。
 */

export interface TVDialogFocusCandidate {
  tone?: 'primary' | 'dark' | 'ghost' | 'danger'
  autoFocus?: boolean
}

export type TVDialogLayoutMode = 'single' | 'row' | 'stack' | 'grid'

export interface TVDialogLayoutSpec {
  mode: TVDialogLayoutMode
  columns: 1 | 2
}

/**
 * 统一决定二级弹窗按钮分布策略，杜绝旧版 flexWrap 右对齐导致的锯齿与孤立按钮：
 * - 1 个按钮：单钮紧凑居中/右对齐（single）
 * - 2 个按钮：50/50 等宽双列横排（row，左次要/取消，右确认/主操作）
 * - 3~5 个按钮：全宽等齐纵向操作表（stack，适配歌曲长按菜单、歌手菜单、音质选择等）
 * - 6 个及以上：两列等宽对称网格（grid，奇数项最后一项「取消」独占满宽收底）
 */
export const resolveDialogButtonLayout = (count: number): TVDialogLayoutSpec => {
  if (count <= 1) return { mode: 'single', columns: 1 }
  if (count === 2) return { mode: 'row', columns: 2 }
  if (count <= 5) return { mode: 'stack', columns: 1 }
  return { mode: 'grid', columns: 2 }
}

/** 根据弹窗当前布局模式计算四向方向键的下一个按钮索引 */
export const resolveNextDialogButtonIndex = (
  current: number,
  direction: 'up' | 'down' | 'left' | 'right',
  total: number,
  layout: TVDialogLayoutSpec,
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

  // grid（2 列对称网格；若 total 为奇数，最后一项独占整行）
  const isOddLast = total % 2 === 1 && idx === total - 1
  if (direction === 'left') {
    if (isOddLast) return idx
    return idx % 2 === 1 ? idx - 1 : idx
  }
  if (direction === 'right') {
    if (isOddLast) return idx
    return idx % 2 === 0 && idx + 1 < total ? idx + 1 : idx
  }
  if (direction === 'up') {
    return idx >= 2 ? idx - 2 : idx
  }
  if (direction === 'down') {
    if (idx + 2 < total) return idx + 2
    if (total % 2 === 1 && idx === total - 2) return total - 1
    return idx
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
