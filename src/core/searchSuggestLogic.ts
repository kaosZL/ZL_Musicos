import type { HotSearchItem } from '@/config/hotSongs'

/**
 * TV 搜索联网热搜与联想解析/融合纯逻辑（零 React Native 依赖，供 searchSuggest.ts 与单测共用）。
 */

const MAX_HOT_WORD_LEN = 16
const MAX_TIP_LEN = 28

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
}

const decodeBasicEntities = (value: string): string =>
  value.replace(/&(amp|quot|apos|#39|nbsp|lt|gt);/gi, match => HTML_ENTITIES[match.toLowerCase()] ?? match)

const cleanKeyword = (raw: unknown, maxLen: number): string => {
  if (typeof raw !== 'string') return ''
  const text = decodeBasicEntities(raw).replace(/\s+/g, ' ').trim()
  if (!text || text.length > maxLen) return ''
  return text
}

const dedupeStrings = (items: string[], limit: number): string[] => {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of items) {
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(item)
    if (result.length >= limit) break
  }
  return result
}

export const parseKwTipSearch = (body: any, limit = 8): string[] => {
  const list = Array.isArray(body?.WORDITEMS) ? body.WORDITEMS : []
  const cleaned: string[] = []
  for (const item of list) {
    const word = cleanKeyword(item?.RELWORD, MAX_TIP_LEN)
    if (word) cleaned.push(word)
  }
  return dedupeStrings(cleaned, limit)
}

export const parseTxTipSearch = (body: any, limit = 8): string[] => {
  if (body?.code !== 0) return []
  const songs = Array.isArray(body?.data?.song?.itemlist) ? body.data.song.itemlist : []
  const singers = Array.isArray(body?.data?.singer?.itemlist) ? body.data.singer.itemlist : []
  const cleaned: string[] = []
  for (const s of singers) {
    const name = cleanKeyword(s?.name, MAX_TIP_LEN)
    if (name) cleaned.push(name)
  }
  for (const item of songs) {
    const name = cleanKeyword(item?.name, MAX_TIP_LEN)
    const singer = cleanKeyword(item?.singer, 14)
    if (!name) continue
    const combined = singer ? `${name} ${singer}` : name
    cleaned.push(combined.length <= MAX_TIP_LEN ? combined : name)
  }
  return dedupeStrings(cleaned, limit)
}

export const parseKwHotSearch = (body: any, limit = 10): string[] => {
  if (body?.status !== 'ok') return []
  const list = Array.isArray(body?.tagvalue) ? body.tagvalue : []
  const cleaned: string[] = []
  for (const item of list) {
    const word = cleanKeyword(item?.key, MAX_HOT_WORD_LEN)
    if (word) cleaned.push(word)
  }
  return dedupeStrings(cleaned, limit)
}

export const parseTxHotSearch = (body: any, limit = 10): string[] => {
  if (body?.code !== 0) return []
  const list = Array.isArray(body?.hotkey?.data?.vec_hotkey) ? body.hotkey.data.vec_hotkey : []
  const cleaned: string[] = []
  for (const item of list) {
    const word = cleanKeyword(item?.query, MAX_HOT_WORD_LEN)
    if (word) cleaned.push(word)
  }
  return dedupeStrings(cleaned, limit)
}

/**
 * 合并「本地拼音词库 + 联网实时联想」：
 * - 先保留最多 3 条高分本地精准匹配（如首字母/全拼秒出，带歌手信息）
 * - 再穿插联网实时联想（覆盖新歌、热梗、中文输入、小众歌手）
 * - 最后补足剩余本地项，按 keyword 与 label 双去重，确保列表紧凑不重复
 */
export const mergeSearchSuggestions = (
  localItems: readonly HotSearchItem[],
  onlineKeywords: readonly string[],
  limit = 8,
): HotSearchItem[] => {
  const result: HotSearchItem[] = []
  const seenKeywords = new Set<string>()
  const seenLabels = new Set<string>()

  const pushItem = (item: HotSearchItem) => {
    const kw = item.keyword.trim()
    const lb = item.label.trim()
    if (!kw || !lb) return
    const kwKey = kw.toLowerCase()
    const lbKey = lb.toLowerCase()
    if (seenKeywords.has(kwKey) || seenLabels.has(lbKey)) return
    seenKeywords.add(kwKey)
    seenLabels.add(lbKey)
    result.push({ ...item, keyword: kw, label: lb })
  }

  const headLocalCount = onlineKeywords.length > 0 ? Math.min(3, localItems.length) : localItems.length
  for (let i = 0; i < headLocalCount && result.length < limit; i++) {
    pushItem(localItems[i])
  }

  for (const raw of onlineKeywords) {
    if (result.length >= limit) break
    const kw = cleanKeyword(raw, MAX_TIP_LEN)
    if (!kw) continue
    pushItem({ keyword: kw, label: kw, pinyin: kw.toLowerCase(), abbr: kw.toLowerCase() })
  }

  for (let i = headLocalCount; i < localItems.length && result.length < limit; i++) {
    pushItem(localItems[i])
  }

  return result
}

/** 合并在线实时热搜与本地默认热词（在线成功优先用实时热搜，离线或失败时自动回退本地热词） */
export const mergeHotWords = (
  onlineHotWords: readonly string[],
  fallbackHotWords: readonly string[],
  limit = 8,
): HotSearchItem[] => {
  const source = onlineHotWords.length > 0 ? onlineHotWords : fallbackHotWords
  const unique = dedupeStrings(
    source.map(word => cleanKeyword(word, MAX_HOT_WORD_LEN)).filter(Boolean),
    limit,
  )
  const finalWords = unique.length > 0
    ? unique
    : dedupeStrings(fallbackHotWords.map(w => w.trim()).filter(Boolean), limit)

  return finalWords.map(word => ({
    keyword: word,
    label: word,
    pinyin: word.toLowerCase(),
    abbr: word.toLowerCase(),
  }))
}
