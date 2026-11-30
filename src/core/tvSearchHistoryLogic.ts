/**
 * TV 搜索历史纯逻辑（零 React Native 依赖，供 tvSearchHistory.ts 与单测共用）。
 */

export const MAX_TV_SEARCH_HISTORY = 8

export const normalizeSearchHistory = (raw: unknown, limit = MAX_TV_SEARCH_HISTORY): string[] => {
  if (!Array.isArray(raw) || limit <= 0) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const text = item.trim()
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(text)
    if (result.length >= limit) break
  }
  return result
}

export const appendSearchHistory = (
  prev: readonly string[],
  keyword: string,
  limit = MAX_TV_SEARCH_HISTORY,
): string[] => {
  const cleaned = keyword.trim()
  if (!cleaned) return normalizeSearchHistory([...prev], limit)
  const lower = cleaned.toLowerCase()
  return normalizeSearchHistory([cleaned, ...prev.filter(item => item.trim().toLowerCase() !== lower)], limit)
}

export const removeSearchHistoryItem = (
  prev: readonly string[],
  keyword: string,
  limit = MAX_TV_SEARCH_HISTORY,
): string[] => {
  const lower = keyword.trim().toLowerCase()
  if (!lower) return normalizeSearchHistory([...prev], limit)
  return normalizeSearchHistory(prev.filter(item => item.trim().toLowerCase() !== lower), limit)
}
