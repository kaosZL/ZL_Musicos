import TrackPlayer from 'react-native-track-player'
import { updateOptions, setVolume, setPlaybackRate, migratePlayerCache } from './utils'
import { getCachedIsTV } from '@/utils/tvMode'

// const listenEvent = () => {
//   TrackPlayer.addEventListener('playback-error', err => {
//     console.log('playback-error', err)
//   })
//   TrackPlayer.addEventListener('playback-state', info => {
//     console.log('playback-state', info)
//   })
//   TrackPlayer.addEventListener('playback-track-changed', info => {
//     console.log('playback-track-changed', info)
//   })
//   TrackPlayer.addEventListener('playback-queue-ended', info => {
//     console.log('playback-queue-ended', info)
//   })
// }

let initPromise: Promise<void> | null = null

const initial = async({ volume, playRate, cacheSize, isHandleAudioFocus, isEnableAudioOffload }: {
  volume: number
  playRate: number
  cacheSize: number
  isHandleAudioFocus: boolean
  isEnableAudioOffload: boolean
}) => {
  if (global.lx.playerStatus.isInitialized) return
  if (initPromise) return initPromise
  global.lx.playerStatus.isIniting = true
  initPromise = (async() => {
    try {
      console.log('Cache Size', cacheSize * 1024)
      await migratePlayerCache()
      await TrackPlayer.setupPlayer({
        maxCacheSize: cacheSize * 1024,
        // TV 端内存受限（常见 1.5~3GB），将 ExoPlayer 最大内存缓冲从 1000s（16.7 分钟）收紧至 180s
        maxBuffer: getCachedIsTV() ? 180 : 1000,
        waitForBuffer: true,
        handleAudioFocus: isHandleAudioFocus,
        audioOffload: isEnableAudioOffload,
        autoUpdateMetadata: false,
      })
      global.lx.playerStatus.isInitialized = true
      await Promise.all([
        updateOptions(),
        setVolume(volume),
        setPlaybackRate(playRate),
      ])
    } finally {
      global.lx.playerStatus.isIniting = false
      initPromise = null
    }
  })()
  return initPromise
}


const isInitialized = () => global.lx.playerStatus.isInitialized


export {
  initial,
  isInitialized,
  setVolume,
  setPlaybackRate,
}

export {
  setResource,
  setPause,
  setPlay,
  setCurrentTime,
  getDuration,
  setStop,
  resetPlay,
  getPosition,
  updateMetaData,
  onStateChange,
  isEmpty,
  useBufferProgress,
  initTrackInfo,
} from './utils'
