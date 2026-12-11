import '@/utils/errorHandle'
import { init as initLog } from '@/utils/log'
import { bootLog, getBootLog } from '@/utils/bootLog'
import '@/config/globalData'
import { storageDataPrefix } from '@/config/constant'
import { preloadDataMultiple } from '@/plugins/storage'
import { hydrateTVBoardSource } from '@/core/tvBootCache'
import { getFontSize } from '@/utils/data'
import { exitApp } from './utils/nativeModules/utils'
import { windowSizeTools } from '@/utils/windowSizeTools'
import { listenLaunchEvent } from './navigation/regLaunchedEvent'
import { tipDialog } from './utils/tools'
import { resolveIsTV, getCachedIsTV } from '@/utils/tvMode'
import { AppState } from 'react-native'
import { pause } from '@/core/player/player'
import settingState from '@/store/setting/state'
import { shouldAutoPauseOnBackground } from '@/screens/TV/tvPreferences'

listenLaunchEvent()

const STARTUP_PRELOAD_KEYS = [
  storageDataPrefix.fontSize,
  storageDataPrefix.setting,
  storageDataPrefix.userApi,
  storageDataPrefix.playInfo,
  storageDataPrefix.userList,
  storageDataPrefix.dislikeList,
  'tv_board_source',
  'tv_recent_plays',
  'tv_followed_singers',
] as const

void Promise.all([
  preloadDataMultiple(STARTUP_PRELOAD_KEYS),
  windowSizeTools.init(),
  resolveIsTV(),
]).then(async([preloaded]) => {
  hydrateTVBoardSource(preloaded.tv_board_source)
  const fontSize = await getFontSize()
  global.lx.fontSize = fontSize
  bootLog('Font size setting loaded.')
  bootLog(`TV mode: ${getCachedIsTV()}`)

  if (getCachedIsTV()) {
    AppState.addEventListener('change', state => {
      if (state === 'background' && global.lx.playerStatus.isInitialized && shouldAutoPauseOnBackground(true, !!settingState.setting['tv.backgroundPlay'])) {
        void pause()
      }
    })
    bootLog('TV background auto-pause listener enabled.')
  }

  let isInited = false
  let handlePushedHomeScreen: () => void | Promise<void>

  const tryGetBootLog = () => {
    try {
      return getBootLog()
    } catch (err) {
      return 'Get boot log failed.'
    }
  }

  const handleInit = async() => {
    if (isInited) return
    void initLog()
    const { default: init } = await import('@/core/init')
    try {
      handlePushedHomeScreen = await init()
    } catch (err: any) {
      void tipDialog({
        title: 'Init Failed',
        message: `Boot Log:\n${tryGetBootLog()}\n\n${(err.stack ?? err.message) as string}`,
        btnText: 'Exit',
        bgClose: false,
      }).then(() => {
        exitApp()
      })
      return
    }
    isInited ||= true
  }
  const { init: initNavigation, navigations } = await import('@/navigation')

  initNavigation(async() => {
    await handleInit()
    if (!isInited) return

    await navigations.pushHomeScreen().then(() => {
      void handlePushedHomeScreen()
    }).catch((err: any) => {
      void tipDialog({
        title: 'Error',
        message: err.message,
        btnText: 'Exit',
        bgClose: false,
      }).then(() => {
        exitApp()
      })
    })
  })
}).catch((err) => {
  void tipDialog({
    title: 'Init Failed',
    message: `Boot Log:\n\n${(err.stack ?? err.message) as string}`,
    btnText: 'Exit',
    bgClose: false,
  }).then(() => {
    exitApp()
  })
})
