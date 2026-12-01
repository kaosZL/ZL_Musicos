import { getData, saveData } from '@/plugins/storage'
import { normalizeCoverUrl, resolvePlaylistCover } from './tvListCoversLogic'

export { normalizeCoverUrl, resolvePlaylistCover }

const USERLIST_COVERS_KEY = 'tv_userlist_covers'

type CoversListener = (covers: Record<string, string>) => void
const listeners = new Set<CoversListener>()
let coversCache: Record<string, string> | null = null
let loadingPromise: Promise<Record<string, string>> | null = null

const emit = (map: Record<string, string>) => {
  const copy = { ...map }
  for (const listener of listeners) listener(copy)
}

export const getTVUserListCovers = async(): Promise<Record<string, string>> => {
  if (coversCache) return { ...coversCache }
  if (loadingPromise) return loadingPromise
  loadingPromise = getData<Record<string, string>>(USERLIST_COVERS_KEY)
    .then(saved => {
      const normalized: Record<string, string> = {}
      if (saved && typeof saved === 'object') {
        for (const [id, url] of Object.entries(saved)) {
          const clean = normalizeCoverUrl(url)
          if (id && clean) normalized[id] = clean
        }
      }
      if (coversCache) {
        Object.assign(normalized, coversCache)
      }
      coversCache = normalized
      return { ...normalized }
    })
    .catch(() => ({}))
    .finally(() => {
      loadingPromise = null
    })
  return loadingPromise
}

export const saveTVUserListCover = async(listId: string, coverUrl?: string | null): Promise<void> => {
  const clean = normalizeCoverUrl(coverUrl)
  if (!listId || !clean) return
  const current = await getTVUserListCovers()
  if (current[listId] === clean) return
  const next = { ...current, [listId]: clean }
  coversCache = next
  emit(next)
  await saveData(USERLIST_COVERS_KEY, next).catch(() => {})
}

export const subscribeTVUserListCovers = (listener: CoversListener) => {
  listeners.add(listener)
  void getTVUserListCovers().then(map => {
    if (listeners.has(listener)) listener(map)
  })
  return () => { listeners.delete(listener) }
}
