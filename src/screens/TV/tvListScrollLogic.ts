/**
 * TV 端纵向 FlatList「仅超出视口再滚屏」纯逻辑（零 React Native 依赖，有单测）：
 * 避免焦点仍处于屏幕可视区内时每次按 ↑/↓ 都强行 smoothScrollTo，
 * 减少 FlatList 连续挂载新行与 queueFocusRefresh 整页重渲染风暴。
 */
export interface TVListRevealParams {
  index: number
  itemSize: number
  /** 列表顶部固定 padding / header 偏移（像素，默认 0） */
  headerOffset?: number
  scrollY: number
  viewportHeight: number
  /** 距视口上下边缘保留的呼吸留白（像素，默认取 Math.round(itemSize * 0.35)） */
  margin?: number
}

/**
 * 返回目标 scrollToOffset 偏移量；若该行已完整位于安全可视区内则返回 null（无需滚动）。
 * 当 viewportHeight 尚未测量（<= 0）时退回保守的「首行回 0、其余保留 1 行上文」。
 */
export const computeTVListRevealOffset = ({
  index,
  itemSize,
  headerOffset = 0,
  scrollY,
  viewportHeight,
  margin,
}: TVListRevealParams): number | null => {
  if (index <= 0) return scrollY > 1 ? 0 : null
  const top = headerOffset + index * itemSize
  const bottom = top + itemSize
  if (viewportHeight <= 0) {
    const fallback = Math.max(0, top - itemSize)
    return Math.abs(fallback - scrollY) > 1 ? fallback : null
  }
  const pad = Math.min(margin ?? Math.round(itemSize * 0.35), Math.max(0, (viewportHeight - itemSize) * 0.5))
  if (bottom > scrollY + viewportHeight - pad) {
    const target = Math.max(0, bottom - viewportHeight + pad)
    return Math.abs(target - scrollY) > 1 ? target : null
  }
  if (top < scrollY + pad) {
    const target = Math.max(0, top - pad)
    return Math.abs(target - scrollY) > 1 ? target : null
  }
  return null
}

/** 浅比较字符串/数字映射，避免挂载回填缓存时因新对象引用触发多余重渲染 */
export const shallowEqualRecord = <T extends string | number>(
  a: Readonly<Record<string, T>>,
  b: Readonly<Record<string, T>>,
): boolean => {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  for (const key of keysA) {
    if (a[key] !== b[key]) return false
  }
  return true
}
