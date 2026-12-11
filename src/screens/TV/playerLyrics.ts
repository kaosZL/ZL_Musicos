/**
 * 播放页歌词窗口构建（从 Player.tsx 抽出的纯逻辑，有单测）。
 *
 * 窗口规则（v1.9.24 实机调优）：已唱 2 行 + 当前行 + 未唱 2 行——
 * 当前行被已唱行垫到区域中部垂直居中，上方能看到 1-2 句唱过的歌词。
 * 行过滤复用 lyricFilter.isDisplayLyric（剔除元数据/版权/宣传杂行）。
 */
import { isDisplayLyric } from './lyricFilter'

export interface LyricSourceLine {
  time?: number
  text: string
  extendedLyrics: string[]
}

export interface DisplayLyricRow {
  key: string
  text: string
  translation: string
  active: boolean
  distance: number
  /** 相对当前高亮行的有符号可视槽位偏移（负=已唱，0=当前，正=即将唱） */
  relativeOffset: number
  /** 在原始 lyricLines 中的索引（兜底行为 -1），供整列平滑滚动判断推进方向 */
  sourceIndex: number
  timeMs?: number
  nextTimeMs?: number
}

export const buildLyricWindow = (
  lyricLines: LyricSourceLine[],
  activeIndex: number,
  fallbackText: string,
  neighbors = 2,
  introText = '♪ 音乐前奏…',
): DisplayLyricRow[] => {
  const fallback: DisplayLyricRow[] = [{
    key: 'fallback',
    text: fallbackText,
    translation: '',
    active: true,
    distance: 0,
    relativeOffset: 0,
    sourceIndex: -1,
  }]

  if (!lyricLines.length || activeIndex >= lyricLines.length) return fallback

  const safeNeighbors = Math.max(1, Math.min(3, Math.floor(neighbors)))

  // 前奏期（歌词已就绪，但播放进度尚未到达首句时间戳，activeIndex === -1）：
  // 不再尴尬显示「加载中」，展示轻柔前奏引导 + 即将开唱的前几句预览
  if (activeIndex < 0) {
    const upcoming: DisplayLyricRow[] = []
    for (let i = 0; i < lyricLines.length && upcoming.length < safeNeighbors; i++) {
      const item = lyricLines[i]
      if (!item || !isDisplayLyric(item.text)) continue
      const nextRaw = lyricLines[i + 1]
      const slot = upcoming.length + 1
      upcoming.push({
        key: `${i}_${item.text}`,
        text: item.text.trim(),
        translation: item.extendedLyrics.find(isDisplayLyric)?.trim() ?? '',
        active: false,
        distance: Math.min(slot, 3),
        relativeOffset: slot,
        sourceIndex: i,
        timeMs: typeof item.time === 'number' ? item.time : undefined,
        nextTimeMs: typeof nextRaw?.time === 'number' ? nextRaw.time : undefined,
      })
    }
    if (!upcoming.length) {
      return [{
        key: 'fallback',
        text: '纯音乐，请欣赏',
        translation: '',
        active: true,
        distance: 0,
        relativeOffset: 0,
        sourceIndex: -1,
      }]
    }
    return [
      {
        key: 'intro',
        text: introText,
        translation: '',
        active: true,
        distance: 0,
        relativeOffset: 0,
        sourceIndex: -1,
      },
      ...upcoming,
    ]
  }

  /** 沿 direction 跳过杂行找第 step 条可显示歌词 */
  const seekLine = (direction: -1 | 1, step: number): { item: LyricSourceLine, index: number } | null => {
    let count = 0
    let index = activeIndex
    while (index >= 0 && index < lyricLines.length) {
      index += direction
      const item = lyricLines[index]
      if (!item || !isDisplayLyric(item.text)) continue
      count += 1
      if (count === step) return { item, index }
    }
    return null
  }

  const currentItem = lyricLines[activeIndex]
  const activeDisplayLine = isDisplayLyric(currentItem?.text)
    ? { item: currentItem, index: activeIndex }
    : seekLine(1, 1)

  const prevLines: Array<{ item: LyricSourceLine, index: number } | null> = []
  for (let step = safeNeighbors; step >= 1; step--) {
    prevLines.push(seekLine(-1, step))
  }
  const nextLines: Array<{ item: LyricSourceLine, index: number } | null> = []
  for (let step = 1; step <= safeNeighbors; step++) {
    nextLines.push(seekLine(1, step))
  }
  const lines = [
    ...prevLines,
    activeDisplayLine,
    ...nextLines,
  ].filter(Boolean) as Array<{ item: LyricSourceLine, index: number }>

  const deduped = lines.map(({ item, index }) => {
    const nextRaw = lyricLines[index + 1]
    return {
      key: `${index}_${item.text}`,
      text: item.text.trim(),
      translation: item.extendedLyrics.find(isDisplayLyric)?.trim() ?? '',
      active: index === activeDisplayLine?.index,
      sourceIndex: index,
      timeMs: typeof item.time === 'number' ? item.time : undefined,
      nextTimeMs: typeof nextRaw?.time === 'number' ? nextRaw.time : undefined,
    }
  }).filter((item, index, list) => item.text && list.findIndex(target => target.key === item.key) === index)

  if (!deduped.length) return fallback
  const activeSlotIdx = deduped.findIndex(row => row.active)
  const pivot = activeSlotIdx >= 0 ? activeSlotIdx : 0
  return deduped.map((row, slotIdx) => {
    const relativeOffset = slotIdx - pivot
    return {
      ...row,
      relativeOffset,
      distance: Math.min(Math.abs(relativeOffset), 3),
    }
  })
}
