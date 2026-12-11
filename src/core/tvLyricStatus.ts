import { useEffect, useState } from 'react'

export type TVLyricFetchStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

interface State {
  trackId: string
  status: TVLyricFetchStatus
}

let current: State = { trackId: '', status: 'idle' }
const listeners = new Set<(state: State) => void>()

export const setTVLyricStatus = (trackId: string, status: TVLyricFetchStatus) => {
  if (current.trackId === trackId && current.status === status) return
  current = { trackId, status }
  for (const listener of listeners) listener(current)
}

export const getTVLyricStatus = (trackId?: string | null): TVLyricFetchStatus => {
  if (!trackId || current.trackId !== trackId) return 'idle'
  return current.status
}

export const useTVLyricStatus = (trackId?: string | null): TVLyricFetchStatus => {
  const [state, setState] = useState<State>(current)

  useEffect(() => {
    setState(current)
    const listener = (next: State) => { setState(next) }
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [])

  if (!trackId || state.trackId !== trackId) return 'idle'
  return state.status
}
