import { AppState, NativeEventEmitter, NativeModules } from 'react-native'

const { UtilsModule } = NativeModules

let sharedUtilsEmitter: NativeEventEmitter | null = null
const getUtilsEmitter = () => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
  sharedUtilsEmitter ??= new NativeEventEmitter(UtilsModule)
  return sharedUtilsEmitter
}

const DOMINANT_COLOR_CACHE_MAX = 128
const dominantColorCache = new Map<string, string>()
const dominantColorInflight = new Map<string, Promise<string | null>>()

export type TVRemoteEventType =
  | 'playPause'
  | 'rewind'
  | 'fastForward'
  | 'stop'
  | 'next'
  | 'previous'
  | 'down'
  | 'up'
  | 'left'
  | 'right'
  | 'select'
  | 'menu'
  | 'back'

export interface TVRemoteEvent {
  eventType: TVRemoteEventType
  eventKeyAction: number
  repeatCount: number
  keyCode: number
}

export const exitApp = UtilsModule.exitApp

export const getSupportedAbis = UtilsModule.getSupportedAbis

export const installApk = (filePath: string, fileProviderAuthority: string) => UtilsModule.installApk(filePath, fileProviderAuthority)


export const screenkeepAwake = () => {
  if (global.lx.isScreenKeepAwake) return
  global.lx.isScreenKeepAwake = true
  UtilsModule.screenkeepAwake()
}
export const screenUnkeepAwake = () => {
  // console.log('screenUnkeepAwake')
  if (!global.lx.isScreenKeepAwake) return
  global.lx.isScreenKeepAwake = false
  UtilsModule.screenUnkeepAwake()
}

export const getWIFIIPV4Address = UtilsModule.getWIFIIPV4Address as () => Promise<string>

export const getDominantColor = async(imageUrl: string): Promise<string | null> => {
  if (!imageUrl) return null
  const cached = dominantColorCache.get(imageUrl)
  if (cached !== undefined) {
    // LRU 续命
    dominantColorCache.delete(imageUrl)
    dominantColorCache.set(imageUrl, cached)
    return cached
  }
  const existing = dominantColorInflight.get(imageUrl)
  if (existing) return existing
  const task = (UtilsModule.getDominantColor(imageUrl) as Promise<string | null>)
    .then(color => {
      if (color) {
        if (dominantColorCache.size >= DOMINANT_COLOR_CACHE_MAX) {
          const oldest = dominantColorCache.keys().next().value
          if (oldest !== undefined) dominantColorCache.delete(oldest)
        }
        dominantColorCache.set(imageUrl, color)
      }
      return color
    })
    .finally(() => {
      if (dominantColorInflight.get(imageUrl) === task) {
        dominantColorInflight.delete(imageUrl)
      }
    })
  dominantColorInflight.set(imageUrl, task)
  return task
}

// 手机页「运行日志」的 JS 侧入口：排查真机按键/焦点问题用
export const debugLog = (message: string) => {
  try { UtilsModule.debugLog(message) } catch { /* 原生侧不可用时静默 */ }
}

// 系统输入法弹出期间放行遥控器按键给 Android 系统（Issue #21）
export const setImePassthrough = (enabled: boolean) => {
  try { UtilsModule.setImePassthrough(enabled) } catch { /* 原生侧不可用时静默 */ }
}

// 同步开机动画开关与深浅主题到原生 SharedPreferences，确保下次冷启动 0ms 匹配正确背景色
export const syncBootSplashPrefs = (enabled: boolean, themeMode: string, legacyLight: boolean) => {
  try { UtilsModule.syncBootSplashPrefs(enabled, themeMode, legacyLight) } catch { /* 原生侧不可用时静默 */ }
}

// 通知原生开机动画：TV 首页首帧已挂载就绪，可在 2.2s 定格后平滑呼吸淡出
export const markTVHomeReady = () => {
  try { UtilsModule.markTVHomeReady() } catch { /* 原生侧不可用时静默 */ }
}

// 在偏好页一键实时预览暗黑 / 亮色两套原生 60fps 开机动画
export const previewBootAnimation = (isLight: boolean) => {
  try { UtilsModule.previewBootAnimation(isLight) } catch { /* 原生侧不可用时静默 */ }
}

// 原生侧因返回键退出 IME 放行态时通知 JS 侧同步 blur 与复位
export const onImeExit = (handler: () => void): (() => void) => {
  try {
    const eventEmitter = getUtilsEmitter()
    const eventListener = eventEmitter.addListener('ime-exit', () => {
      handler()
    })
    return () => {
      eventListener.remove()
    }
  } catch {
    return () => { }
  }
}

export const isTVDevice = UtilsModule.isTVDevice as () => Promise<boolean>

export const requestTVFocus = UtilsModule.requestTVFocus as (reactTag: number) => void

export const getDeviceName = async(): Promise<string> => {
  return UtilsModule.getDeviceName().then((deviceName: string) => deviceName || 'Unknown')
}

export const isNotificationsEnabled = UtilsModule.isNotificationsEnabled as () => Promise<boolean>

export const requestNotificationPermission = async() => new Promise<boolean>((resolve) => {
  let subscription = AppState.addEventListener('change', (state) => {
    if (state != 'active') return
    subscription.remove()
    setTimeout(() => {
      void isNotificationsEnabled().then(resolve)
    }, 1000)
  })
  UtilsModule.openNotificationPermissionActivity().then((result: boolean) => {
    if (result) return
    subscription.remove()
    resolve(false)
  })
})

export const shareText = async(shareTitle: string, title: string, text: string): Promise<void> => {
  UtilsModule.shareText(shareTitle, title, text)
}

export const getSystemLocales = async(): Promise<string> => {
  return UtilsModule.getSystemLocales()
}

export const onScreenStateChange = (handler: (state: 'ON' | 'OFF') => void): () => void => {
  const eventEmitter = getUtilsEmitter()
  const eventListener = eventEmitter.addListener('screen-state', event => {
    handler(event.state as 'ON' | 'OFF')
  })

  return () => {
    eventListener.remove()
  }
}

export const getWindowSize = async(): Promise<{ width: number, height: number }> => {
  return UtilsModule.getWindowSize()
}

export const getTopSystemInset = async(): Promise<number> => {
  try {
    const val = await (UtilsModule.getTopSystemInset() as Promise<number>)
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  } catch {
    return 0
  }
}

export const onWindowSizeChange = (handler: (size: { width: number, height: number }) => void): () => void => {
  UtilsModule.listenWindowSizeChanged()
  const eventEmitter = getUtilsEmitter()
  const eventListener = eventEmitter.addListener('screen-size-changed', event => {
    handler(event as { width: number, height: number })
  })

  return () => {
    eventListener.remove()
  }
}

export const onTVRemoteEvent = (handler: (event: TVRemoteEvent) => void): () => void => {
  const eventEmitter = getUtilsEmitter()
  const eventListener = eventEmitter.addListener('tv-remote-event', event => {
    handler(event as TVRemoteEvent)
  })

  return () => {
    eventListener.remove()
  }
}

export const isIgnoringBatteryOptimization = async(): Promise<boolean> => {
  try {
    return Boolean(await UtilsModule.isIgnoringBatteryOptimization())
  } catch {
    return false
  }
}

export const requestIgnoreBatteryOptimization = async(): Promise<boolean> => {
  if (await isIgnoringBatteryOptimization()) return true
  return new Promise<boolean>((resolve) => {
    let settled = false
    let subscription: { remove: () => void } | null = null
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null
    const finish = (value: boolean) => {
      if (settled) return
      settled = true
      subscription?.remove()
      subscription = null
      if (fallbackTimer) {
        clearTimeout(fallbackTimer)
        fallbackTimer = null
      }
      resolve(value)
    }

    subscription = AppState.addEventListener('change', (state) => {
      if (state != 'active') return
      subscription?.remove()
      subscription = null
      setTimeout(() => {
        void isIgnoringBatteryOptimization().then(finish)
      }, 600)
    })

    // 兜底超时：部分车机/TV 弹窗不会触发 AppState 切换，超时后主动复查真实状态并释放监听
    fallbackTimer = setTimeout(() => {
      void isIgnoringBatteryOptimization().then(finish)
    }, 12_000)

    UtilsModule.requestIgnoreBatteryOptimization().then((result: boolean) => {
      if (result) return
      finish(false)
    }).catch(() => {
      finish(false)
    })
  })
}

export const startLanImportServer = async(port: number) => UtilsModule.startLanImportServer(port) as Promise<{ ip: string, port: number, token: string }>

export const stopLanImportServer = async() => UtilsModule.stopLanImportServer() as Promise<void>

export const generateQRCodeBase64 = async(text: string, size = 560) => UtilsModule.generateQRCodeBase64(text, size) as Promise<string>

export const pushLanSources = async(sourcesJson: string) => UtilsModule.pushLanSources(sourcesJson) as Promise<void>

export const pushLanSonglists = async(songlistsJson: string): Promise<void> => {
  await UtilsModule.pushLanSonglists(songlistsJson)
}

export const pushLanSyncStatus = async(syncStatusJson: string): Promise<void> => {
  try { await UtilsModule.pushLanSyncStatus(syncStatusJson) } catch { /* 原生侧不可用时静默 */ }
}

export const pushLanSonglistExport = async(json: string): Promise<void> => {
  await UtilsModule.pushLanSonglistExport(json)
}

export const pushLanSearchHistory = async(historyJson: string): Promise<void> => {
  try { await UtilsModule.pushLanSearchHistory(historyJson) } catch { /* 原生侧不可用时静默 */ }
}

export const onLanSourceEvent = (handler: (event: { action: string, payload: string }) => void): (() => void) => {
  const eventEmitter = getUtilsEmitter()
  const eventListener = eventEmitter.addListener('lan-source-event', event => {
    handler(event as { action: string, payload: string })
  })

  return () => {
    eventListener.remove()
  }
}
