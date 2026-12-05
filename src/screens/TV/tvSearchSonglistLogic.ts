import type { ListInfoItem } from '@/store/songlist/state'

export interface TVSonglistGridLayout {
  columns: number
  gap: number
  rowGap: number
  cardPad: number
  cardWidth: number
  coverWidth: number
  coverHeight: number
  cardHeight: number
  rowStride: number
}

export interface TVSonglistGridNeighbors {
  prevColIndex: number | null
  nextColIndex: number | null
  upIndex: number | null
  downIndex: number | null
  isFirstRow: boolean
  isLastRow: boolean
  isFirstCol: boolean
}

/**
 * 归一化歌单封面 URL：
 * - 修复 KG 搜索接口返回的 `{size}` 占位符（替换为 400）
 * - 去除首尾空白，空串返回 undefined
 */
export const normalizeSonglistCoverUrl = (url?: string | null): string | undefined => {
  if (!url) return undefined
  const trimmed = url.trim()
  if (!trimmed) return undefined
  return trimmed.replace(/\{size\}/gi, '400')
}

export const getSonglistItemKey = (item: Pick<ListInfoItem, 'source' | 'id'>): string => `${item.source}__${item.id}`

export const normalizeSonglistItem = (item: ListInfoItem): ListInfoItem => ({
  ...item,
  name: (item.name ?? '').trim(),
  author: (item.author ?? '').trim(),
  desc: item.desc ? item.desc.trim() : item.desc,
  img: normalizeSonglistCoverUrl(item.img),
})

/**
 * 清洗并按 `source__id` 去重歌单列表，保持首次出现顺序。
 */
export const dedupeSonglistItems = (
  items: readonly ListInfoItem[],
  existingKeys?: ReadonlySet<string>,
): ListInfoItem[] => {
  const seen = new Set<string>(existingKeys ?? [])
  const out: ListInfoItem[] = []
  for (const raw of items) {
    if (!raw?.id || !raw?.source) continue
    const normalized = normalizeSonglistItem(raw)
    if (!normalized.name) continue
    const key = getSonglistItemKey(normalized)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(normalized)
  }
  return out
}

/**
 * 构造紧凑单行副标题（供 3 列海报卡片展示）：
 * 优先显示「曲目数 · 播放量」，缺失时回退到作者名，避免与封面角标重复堆叠源名。
 */
export const formatSonglistCardMeta = (
  item: Pick<ListInfoItem, 'author' | 'total' | 'play_count' | 'source'>,
  sourceLabel?: string,
): string => {
  const parts: string[] = []
  const totalRaw = item.total != null ? String(item.total).trim() : ''
  if (totalRaw && totalRaw !== '0') {
    parts.push(/^\d+$/.test(totalRaw) ? `${totalRaw}首` : totalRaw)
  }
  const playRaw = item.play_count ? String(item.play_count).trim() : ''
  if (playRaw && playRaw !== '0') {
    parts.push(playRaw)
  }
  if (!parts.length && item.author?.trim()) {
    parts.push(item.author.trim())
  }
  if (!parts.length) {
    parts.push(sourceLabel ?? item.source.toUpperCase())
  }
  return parts.join(' · ')
}

/**
 * 优化 B1：根据右侧结果容器实宽动态计算歌单海报墙网格几何。
 * - 标准电视右侧结果面板（~640dp）固定 3 列，单卡宽约 204dp，2 整行同屏展示 6 张歌单；
 * - 超宽屏（>= 860dp）自动升至 4 列；
 * - 极窄分屏（< 520dp）安全回退 2 列。
 */
export const computeSonglistGridLayout = (
  containerWidth: number,
  scale: (n: number) => number = n => n,
): TVSonglistGridLayout => {
  const usableWidth = Math.max(scale(320), (containerWidth > 0 ? containerWidth : scale(640)) - Math.round(scale(8)))
  const gap = Math.max(8, Math.round(scale(14)))
  const rowGap = Math.max(8, Math.round(scale(12)))
  const cardPad = Math.max(4, Math.round(scale(7)))

  let columns = 3
  if (usableWidth >= scale(852)) columns = 4
  else if (usableWidth < scale(512)) columns = 2

  const cardWidth = Math.max(
    Math.round(scale(148)),
    Math.floor((usableWidth - gap * (columns - 1)) / columns),
  )
  // 扣除 cardPad * 2 与 borderWidth * 2（4px），与卡片内部 width: '100%' 严格一致
  const coverWidth = Math.max(Math.round(scale(120)), cardWidth - cardPad * 2 - 4)
  // 1:0.78 宽屏海报比例：在 720p/1080p/4K 右侧面板内恰好完整容纳 2 整行（6 张），视觉大气不拥挤
  const coverHeight = Math.round(coverWidth * 0.78)
  const textBlockHeight = Math.round(scale(58))
  const cardHeight = cardPad + coverHeight + textBlockHeight
  const rowStride = cardHeight + rowGap

  return {
    columns,
    gap,
    rowGap,
    cardPad,
    cardWidth,
    coverWidth,
    coverHeight,
    cardHeight,
    rowStride,
  }
}

export const chunkSonglistRows = <T,>(items: readonly T[], columns: number): T[][] => {
  const safeCols = Math.max(1, Math.floor(columns))
  const rows: T[][] = []
  for (let i = 0; i < items.length; i += safeCols) {
    rows.push(items.slice(i, i + safeCols))
  }
  return rows
}

/**
 * 计算海报墙网格某格的四向遥控焦点索引：
 * - 非末行按下时若下一行对应列为空（末行不满列），自动落到末行最后一张卡，避免焦点死角。
 */
export const getSonglistGridNeighbors = (
  rowIndex: number,
  colIndex: number,
  totalCount: number,
  columns: number,
): TVSonglistGridNeighbors => {
  const safeCols = Math.max(1, Math.floor(columns))
  const index = rowIndex * safeCols + colIndex
  const totalRows = Math.ceil(totalCount / safeCols)
  const isFirstRow = rowIndex <= 0
  const isLastRow = rowIndex >= totalRows - 1
  const isFirstCol = colIndex <= 0

  return {
    prevColIndex: colIndex > 0 ? index - 1 : null,
    nextColIndex: (colIndex < safeCols - 1 && index + 1 < totalCount) ? index + 1 : null,
    upIndex: rowIndex > 0 ? index - safeCols : null,
    downIndex: isLastRow ? null : Math.min(totalCount - 1, index + safeCols),
    isFirstRow,
    isLastRow,
    isFirstCol,
  }
}

/**
 * 计算歌单搜索是否还有下一页：
 * - `all` 模式依据各源 `maxPages` 最大值；
 * - 单源模式依据 `Math.ceil(total / limit)`；
 * - 若翻页（page > 1）没有产生任何新增去重项，强制返回 false 防止死循环翻页。
 */
export const computeSonglistHasMore = (params: {
  source: string
  page: number
  total: number
  limit: number
  maxPages?: Partial<Record<string, number>>
  lastAddedCount?: number
}): boolean => {
  const { source, page, total, limit, maxPages, lastAddedCount } = params
  if (page > 1 && lastAddedCount === 0) return false
  if (source === 'all') {
    const pages = Object.values(maxPages ?? {}).filter((v): v is number => typeof v === 'number' && v > 0)
    const maxPage = pages.length ? Math.max(...pages) : 0
    return maxPage > 0 && page < maxPage
  }
  if (limit <= 0 || total <= 0) return false
  return page < Math.ceil(total / limit)
}
