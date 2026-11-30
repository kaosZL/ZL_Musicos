import { getData, saveData } from '@/plugins/storage'
import { appendSearchHistory, normalizeSearchHistory, removeSearchHistoryItem } from './tvSearchHistoryLogic'

export const TV_SEARCH_HISTORY_KEY = 'tv_search_history'

let cachedHistory: string[] | null = null
let historyQueue: Promise<unknown> = Promise.resolve()

const setCachedHistory = (list: string[]): string[] => {
  cachedHistory = list
  return list
}

const runQueued = async<T>(task: () => Promise<T>): Promise<T> => {
  const next = historyQueue.then(task, task)
  historyQueue = next.catch(() => { })
  return next
}

const ensureLoadedUnsafe = async(): Promise<string[]> => {
  if (cachedHistory !== null) return cachedHistory
  try {
    const saved = await getData<string[]>(TV_SEARCH_HISTORY_KEY)
    return setCachedHistory(normalizeSearchHistory(saved))
  } catch {
    return setCachedHistory([])
  }
}

const persistAndBroadcastUnsafe = async(list: string[]): Promise<string[]> => {
  const normalized = setCachedHistory(normalizeSearchHistory(list))
  try {
    await saveData(TV_SEARCH_HISTORY_KEY, normalized)
  } catch {
    // 持久化失败静默兜底，仍通知内存订阅者保持 UI 一致
  }
  const snapshot = [...normalized]
  global.app_event.tvSearchHistoryUpdated(snapshot)
  return snapshot
}

export const loadTVSearchHistory = async(): Promise<string[]> => runQueued(async() => {
  const list = await ensureLoadedUnsafe()
  return [...list]
})

export const recordTVSearchHistory = async(keyword: string): Promise<string[]> => runQueued(async() => {
  const current = await ensureLoadedUnsafe()
  const cleaned = keyword.trim()
  if (!cleaned) return [...current]
  return persistAndBroadcastUnsafe(appendSearchHistory(current, cleaned))
})

export const removeTVSearchHistory = async(keyword: string): Promise<string[]> => runQueued(async() => {
  const current = await ensureLoadedUnsafe()
  return persistAndBroadcastUnsafe(removeSearchHistoryItem(current, keyword))
})

export const clearTVSearchHistory = async(): Promise<string[]> => runQueued(async() => persistAndBroadcastUnsafe([]))
