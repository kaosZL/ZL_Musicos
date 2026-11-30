import { action, state } from '@/store/userApi'
import { addUserApi, getUserApiScript, removeUserApi as removeUserApiFromStore, setUserApiAllowShowUpdateAlert as setUserApiAllowShowUpdateAlertFromStore } from '@/utils/data'
import { destroy, loadScript } from '@/utils/nativeModules/userApi'
import { log as writeLog } from '@/utils/log'
import RNFS from 'react-native-fs'
import { TV_PRESET_USER_API_CANDIDATES } from '@/config/tvPresetUserApi'
import { parseUserApiScriptMeta } from '@/core/userApiWatchdog'
import { syncActiveTVPresetCandidate } from '@/core/tvPresetUserApi'
import settingState from '@/store/setting/state'
import { debugLog } from '@/utils/nativeModules/utils'


export const setUserApi = async(apiId: string) => {
  global.lx.qualityList = {}
  setUserApiStatus(false, 'initing')

  const presetCandidate = TV_PRESET_USER_API_CANDIDATES.find(item => item.id === apiId)
  if (presetCandidate) {
    const script = await RNFS.readFileAssets(presetCandidate.assetPath, 'utf8')
    // 异步 I/O 期间若用户已切换到其他音源，放弃加载以免覆盖新音源线程并卡死 apiInitPromise
    if (settingState.setting['common.apiSource'] && settingState.setting['common.apiSource'] !== apiId) return
    if (!script.trim()) throw new Error(`tv preset user api script is empty: ${presetCandidate.id}`)
    syncActiveTVPresetCandidate(presetCandidate.id)
    const meta = parseUserApiScriptMeta(script, {
      name: presetCandidate.name,
      author: presetCandidate.author,
      version: '1',
    })
    debugLog(`[音源] 开始加载预置源: ${meta.name} (${presetCandidate.id})`)
    loadScript({
      id: presetCandidate.id,
      name: meta.name,
      description: 'Built-in TV preset source',
      allowShowUpdateAlert: false,
      author: meta.author,
      homepage: presetCandidate.homepage,
      version: meta.version,
      script,
    })
    return
  }

  const target = state.list.find(api => api.id === apiId)
  if (!target) throw new Error('api not found')
  const script = await getUserApiScript(target.id)
  if (settingState.setting['common.apiSource'] && settingState.setting['common.apiSource'] !== apiId) return
  if (!script.trim()) throw new Error(`user api script is empty: ${target.id}`)
  debugLog(`[音源] 开始加载自定义源: ${target.name} (${target.id})`)
  loadScript({ ...target, script })
}

export const destroyUserApi = () => {
  destroy()
}


export const setUserApiStatus: typeof action['setStatus'] = (status, message) => {
  action.setStatus(status, message)
}

export const setUserApiList: typeof action['setUserApiList'] = (list) => {
  action.setUserApiList(list)
}

export const importUserApi = async(script: string) => {
  const info = await addUserApi(script)
  action.addUserApi(info)
}

export const removeUserApi = async(ids: string[]) => {
  const list = await removeUserApiFromStore(ids)
  action.setUserApiList(list)
}

export const setUserApiAllowShowUpdateAlert = async(id: string, enable: boolean) => {
  await setUserApiAllowShowUpdateAlertFromStore(id, enable)
  action.setUserApiAllowShowUpdateAlert(id, enable)
}

export const log = {
  r_info(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    writeLog.info(...params)
  },
  r_warn(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    writeLog.warn(...params)
  },
  r_error(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    writeLog.error(...params)
  },
  log(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.info(...params)
  },
  info(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.info(...params)
  },
  warn(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.warn(...params)
  },
  error(...params: any[]) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    if (global.lx.isEnableUserApiLog) writeLog.error(...params)
  },
}
