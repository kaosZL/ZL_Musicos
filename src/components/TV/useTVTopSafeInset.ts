import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { useSettingValue } from '@/store/setting/hook'
import { getTopSystemInset } from '@/utils/nativeModules/utils'
import {
  resolveTVTopSafeInset,
  resolveTVTopSafeInsetMode,
  type TVTopSafeInsetMode,
} from '@/screens/TV/tvPreferences'

let cachedSystemTopInset = 0
let listenersAttached = false
const insetListeners = new Set<(val: number) => void>()

const broadcastSystemInset = (next: number) => {
  const clean = Number.isFinite(next) && next > 0 ? Math.round(next) : 0
  if (clean === cachedSystemTopInset) return
  cachedSystemTopInset = clean
  for (const listener of Array.from(insetListeners)) {
    listener(clean)
  }
}

export const refreshTVSystemTopInset = () => {
  void getTopSystemInset().then(broadcastSystemInset)
}

const ensureGlobalInsetListener = () => {
  if (listenersAttached) return
  listenersAttached = true
  refreshTVSystemTopInset()
  AppState.addEventListener('change', state => {
    if (state === 'active') refreshTVSystemTopInset()
  })
}

export const useTVTopSafeInset = (): {
  topSafeInset: number
  systemTopInset: number
  mode: TVTopSafeInsetMode
} => {
  const rawMode = useSettingValue('tv.topSafeInset')
  const mode = resolveTVTopSafeInsetMode(rawMode)
  const [systemTopInset, setSystemTopInset] = useState(cachedSystemTopInset)

  useEffect(() => {
    ensureGlobalInsetListener()
    insetListeners.add(setSystemTopInset)
    setSystemTopInset(prev => (prev === cachedSystemTopInset ? prev : cachedSystemTopInset))
    refreshTVSystemTopInset()
    return () => {
      insetListeners.delete(setSystemTopInset)
    }
  }, [])

  return {
    topSafeInset: resolveTVTopSafeInset(mode, systemTopInset),
    systemTopInset,
    mode,
  }
}
