import { Platform } from 'react-native'
import RNFS from 'react-native-fs'
import { loadScript } from '@/utils/nativeModules/userApi'
import { setUserApiStatus } from '@/core/userApi'
import { parseUserApiScriptMeta, pickNextCyclicPresetIndex } from '@/core/userApiWatchdog'
import { getCachedIsTV } from '@/utils/tvMode'
import { updateSetting } from '@/core/common'
import settingState from '@/store/setting/state'
import { TV_PRESET_USER_API_CANDIDATES } from '@/config/tvPresetUserApi'

export type TVPresetUserApiCandidate = typeof TV_PRESET_USER_API_CANDIDATES[number]
let activeCandidateIndex = -1
const triedPresetIds = new Set<string>()

export const syncActiveTVPresetCandidate = (apiId: string, resetTried = true) => {
  const idx = TV_PRESET_USER_API_CANDIDATES.findIndex(item => item.id === apiId)
  if (idx >= 0) {
    activeCandidateIndex = idx
    if (resetTried) {
      triedPresetIds.clear()
      triedPresetIds.add(apiId)
    }
  }
}

const createPendingApiInit = () => {
  if (!global.lx.apiInitPromise[1]) return
  global.lx.apiInitPromise[0] = new Promise(resolve => {
    global.lx.apiInitPromise[1] = false
    global.lx.apiInitPromise[2] = (result: boolean) => {
      global.lx.apiInitPromise[1] = true
      resolve(result)
    }
  })
}

export const loadTVPresetUserApiCandidate = async(candidate: TVPresetUserApiCandidate, isFallback = false) => {
  const script = await RNFS.readFileAssets(candidate.assetPath, 'utf8')
  if (!script.trim()) throw new Error(`tv preset user api script is empty: ${candidate.id}`)

  syncActiveTVPresetCandidate(candidate.id, !isFallback)
  triedPresetIds.add(candidate.id)
  createPendingApiInit()
  setUserApiStatus(false, 'initing')
  // 解析脚本头部元信息，与用户导入路径保持一致（不再写死 version='preset'）
  const meta = parseUserApiScriptMeta(script, {
    name: candidate.name,
    author: candidate.author,
    version: '1',
  })
  loadScript({
    id: candidate.id,
    name: meta.name,
    version: meta.version,
    author: meta.author,
    description: '',
    homepage: candidate.homepage,
    allowShowUpdateAlert: false,
    script,
  })
  updateSetting({ 'common.apiSource': candidate.id })
  global.state_event.apiSourceUpdated(candidate.id)
  console.log(`TV preset user api loaded: ${candidate.name}`)
  return true
}

export const ensureTVPresetUserApi = async() => {
  if (!getCachedIsTV()) return false
  if (Platform.OS !== 'android') return false

  triedPresetIds.clear()
  const removedSources = settingState.setting['common.tvRemovedSources'] ?? []
  for (const [index, candidate] of TV_PRESET_USER_API_CANDIDATES.entries()) {
    if (removedSources.includes(candidate.id)) continue
    try {
      activeCandidateIndex = index
      await loadTVPresetUserApiCandidate(candidate, true)
      return true
    } catch (error) {
      triedPresetIds.add(candidate.id)
      console.log(`TV preset user api failed: ${candidate.id}`, error)
    }
  }
  return false
}

export const tryNextTVPresetUserApiCandidate = async(failedId?: string) => {
  if (!getCachedIsTV()) return false
  const removedSources = settingState.setting['common.tvRemovedSources'] ?? []
  if (failedId) triedPresetIds.add(failedId)
  const failedIndex = failedId ? TV_PRESET_USER_API_CANDIDATES.findIndex(item => item.id === failedId) : -1
  const baseIndex = failedIndex >= 0 ? failedIndex : activeCandidateIndex
  const nextIndex = pickNextCyclicPresetIndex({
    presetIds: TV_PRESET_USER_API_CANDIDATES.map(item => item.id),
    baseIndex,
    removedSources,
    triedIds: triedPresetIds,
  })
  if (nextIndex < 0) return false
  activeCandidateIndex = nextIndex
  const candidate = TV_PRESET_USER_API_CANDIDATES[nextIndex]
  await loadTVPresetUserApiCandidate(candidate, true)
  return true
}
