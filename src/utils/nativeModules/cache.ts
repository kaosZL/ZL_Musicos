import { NativeModules } from 'react-native'

const { CacheModule } = NativeModules

const parseBytes = (raw: string | number | null | undefined): number => {
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0
}

export const getAppCacheSize = async(): Promise<number> => {
  if (!CacheModule?.getAppCacheSize) return 0
  return CacheModule.getAppCacheSize().then(parseBytes).catch(() => 0)
}

export const clearAppCache = async(): Promise<void> => {
  if (!CacheModule?.clearAppCache) return
  await CacheModule.clearAppCache()
}

export const getPlayerDiskCacheSize = async(): Promise<number> => {
  if (!CacheModule?.getPlayerDiskCacheSize) return 0
  return CacheModule.getPlayerDiskCacheSize().then(parseBytes).catch(() => 0)
}

export const clearPlayerDiskCache = async(): Promise<void> => {
  if (!CacheModule?.clearPlayerDiskCache) return
  await CacheModule.clearPlayerDiskCache()
}
