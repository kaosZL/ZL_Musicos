/**
 * 跨分辨率响应式海报/歌手网格布局纯逻辑（零 React Native 依赖，供 MyList / History / Search 与单测共用）。
 *
 * 目标：在首帧渲染前即依据窗口实宽与容器边距精确预算出与 onLayout 一致的列数与单卡宽度，
 * 覆盖 720p / 1080p / 1440p / 4K / 超宽屏 / 平板车机等任意宽高比，彻底消除切页瞬间“先大后小闪一下”。
 */

export interface TVResponsiveGridParams {
  containerWidth: number
  minCardWidth: number
  gap: number
  minCols?: number
  maxCols?: number
  minResolvedWidth?: number
  inset?: number
}

export interface TVResponsiveGridMetrics {
  cols: number
  cardWidth: number
}

export const estimateGridContainerWidth = (windowWidth: number, horizontalChrome: number): number => {
  if (!Number.isFinite(windowWidth) || windowWidth <= 0) return 0
  return Math.max(0, windowWidth - Math.max(0, horizontalChrome))
}

export const computeResponsiveGridMetrics = ({
  containerWidth,
  minCardWidth,
  gap,
  minCols = 2,
  maxCols,
  minResolvedWidth = 120,
  inset = 2,
}: TVResponsiveGridParams): TVResponsiveGridMetrics => {
  const safeMinCols = Math.max(1, Math.floor(minCols))
  const safeGap = Math.max(0, gap)
  const safeMinCard = Math.max(1, minCardWidth)
  const usableW = Math.max(0, (Number.isFinite(containerWidth) ? containerWidth : 0) - Math.max(0, inset))
  const rawCols = Math.floor((usableW + safeGap) / (safeMinCard + safeGap))
  let cols = Math.max(safeMinCols, rawCols)
  if (typeof maxCols === 'number' && Number.isFinite(maxCols)) {
    cols = Math.min(cols, Math.max(safeMinCols, Math.floor(maxCols)))
  }
  const cardWidth = Math.max(
    minResolvedWidth,
    Math.floor((usableW - safeGap * (cols - 1)) / cols),
  )
  return { cols, cardWidth }
}
