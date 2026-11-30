// import { setUserApi as setUserApiAction } from '@renderer/utils/ipc'
import musicSdk from '@/utils/musicSdk'
// import apiSourceInfo from '@renderer/utils/musicSdk/api-source-info'
import { updateSetting } from './common'
import settingState from '@/store/setting/state'
import { destroyUserApi, setUserApi, setUserApiStatus } from './userApi'
import apiSourceInfo from '@/utils/musicSdk/api-source-info'
import { TV_PRESET_USER_API_CANDIDATES } from '@/config/tvPresetUserApi'
import { state as userApiState } from '@/store/userApi/state'
import { pickFallbackApiSource } from '@/core/userApiWatchdog'
import { debugLog } from '@/utils/nativeModules/utils'


export const resolveFallbackApiSource = (
  excludeId: string,
  removedSourcesOverride?: readonly string[],
  extraExcludeIds?: Iterable<string>,
): string => {
  const removedSources = removedSourcesOverride ?? settingState.setting['common.tvRemovedSources'] ?? []
  return pickFallbackApiSource({
    excludeId,
    excludeIds: extraExcludeIds,
    userApiIds: userApiState.list.map(item => item.id),
    presetIds: TV_PRESET_USER_API_CANDIDATES.map(item => item.id),
    removedSources,
    builtinIds: apiSourceInfo.filter(item => !item.disabled).map(item => item.id),
  })
}


const applyApiSource = (apiId: string, triedIds: Set<string>) => {
  if (global.lx.apiInitPromise[1]) {
    global.lx.apiInitPromise[0] = new Promise(resolve => {
      global.lx.apiInitPromise[1] = false
      global.lx.apiInitPromise[2] = (result: boolean) => {
        global.lx.apiInitPromise[1] = true
        resolve(result)
      }
    })
  }
  if (/^user_api/.test(apiId) || TV_PRESET_USER_API_CANDIDATES.some(item => item.id === apiId)) {
    setUserApi(apiId).catch(err => {
      // 过期异常守卫：异步读脚本期间若用户已主动切到其他音源，不得误伤当前新音源
      if (apiId !== settingState.setting['common.apiSource']) return
      const errMsg = err instanceof Error ? err.message : String(err)
      console.log(err)
      debugLog(`[音源] 加载脚本异常(${apiId}): ${errMsg}`)
      triedIds.add(apiId)
      const fallbackId = resolveFallbackApiSource(apiId, undefined, triedIds)
      if (fallbackId && !triedIds.has(fallbackId)) {
        // 仍有未尝试的回退源：保持 apiInitPromise 待定，不提前落定 false，直接切回退源
        triedIds.add(fallbackId)
        applyApiSource(fallbackId, triedIds)
        return
      }
      // 全部候选耗尽：明确更新失败态（避免设置页卡「加载中」）并落定 apiInitPromise(false)
      setUserApiStatus(false, errMsg || '加载失败')
      if (!global.lx.apiInitPromise[1]) global.lx.apiInitPromise[2](false)
    })
  } else {
    // @ts-expect-error
    const support = musicSdk.supportQuality[apiId]
    global.lx.qualityList = support ?? {}
    destroyUserApi()
    if (!support) setUserApiStatus(false, '')
    if (!global.lx.apiInitPromise[1]) global.lx.apiInitPromise[2](Boolean(apiId && support))
    // apiSource.value = apiId
    // void setUserApiAction(apiId)
  }

  if (apiId != settingState.setting['common.apiSource']) {
    updateSetting({ 'common.apiSource': apiId })
    requestAnimationFrame(() => {
      global.state_event.apiSourceUpdated(apiId)
    })
  }
}

export const setApiSource = (apiId: string) => {
  applyApiSource(apiId, new Set(apiId ? [apiId] : []))
}
