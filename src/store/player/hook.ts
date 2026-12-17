import { isActive } from '@/utils/tools'
import { useEffect, useState } from 'react'
import state, { type InitState } from './state'

export const usePlayerMusicInfo = (autoUpdate = true) => {
  const [value, update] = useState(state.musicInfo)

  useEffect(() => {
    if (!autoUpdate) return
    update(state.musicInfo)
    global.state_event.on('playerMusicInfoChanged', update)
    return () => {
      global.state_event.off('playerMusicInfoChanged', update)
    }
  }, [autoUpdate])

  return value
}

export const usePlayMusicInfo = () => {
  const [value, update] = useState(state.playMusicInfo)

  useEffect(() => {
    global.state_event.on('playMusicInfoChanged', update)
    return () => {
      global.state_event.off('playMusicInfoChanged', update)
    }
  }, [])

  return value
}

export const usePlayInfo = () => {
  const [value, update] = useState(state.playInfo)

  useEffect(() => {
    global.state_event.on('playInfoChanged', update)
    return () => {
      global.state_event.off('playInfoChanged', update)
    }
  }, [])

  return value
}

export const useStatusText = () => {
  const [value, update] = useState(state.statusText)

  useEffect(() => {
    global.state_event.on('playStateTextChanged', update)
    return () => {
      global.state_event.off('playStateTextChanged', update)
    }
  }, [])

  return value
}

export const useIsPlay = (autoUpdate = true) => {
  const [value, update] = useState(state.isPlay)

  useEffect(() => {
    if (!autoUpdate) return
    update(state.isPlay)
    global.state_event.on('playStateChanged', update)
    return () => {
      global.state_event.off('playStateChanged', update)
    }
  }, [autoUpdate])

  return value
}

export const useProgress = (autoUpdate = true) => {
  const [value, update] = useState(state.progress)

  useEffect(() => {
    if (!autoUpdate) return
    const handleUpdate = (progress: InitState['progress']) => {
      if (isActive()) update(progress)
    }
    update(state.progress)
    global.state_event.on('playProgressChanged', handleUpdate)
    return () => {
      global.state_event.off('playProgressChanged', handleUpdate)
    }
  }, [autoUpdate])

  return value
}

export const usePlayedList = () => {
  const [value, update] = useState(state.playedList)

  useEffect(() => {
    global.state_event.on('playPlayedListChanged', update)
    return () => {
      global.state_event.off('playPlayedListChanged', update)
    }
  }, [])

  return value
}

export const useTempPlayList = () => {
  const [value, update] = useState(state.tempPlayList)

  useEffect(() => {
    global.state_event.on('playTempPlayListChanged', update)
    return () => {
      global.state_event.off('playTempPlayListChanged', update)
    }
  }, [])

  return value
}
