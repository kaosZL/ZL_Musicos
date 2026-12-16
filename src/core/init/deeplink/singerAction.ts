import { LIST_IDS } from '@/config/constant'
import { setTempList } from '@/core/list'
import { playList } from '@/core/player/player'
import {
  getTVSingerSongs,
  searchTVSingerByName,
  searchTVSingers,
  type TVSingerSource,
  type TVSingerSummary,
} from '@/core/tvSinger'
import { showTVToast } from '@/components/TV/TVToast'
import { getActiveTVFocusScope } from '@/components/TV/tvFocusManager'
import { isTVPlayerScreenActive } from '@/screens/TV/tvTabShell'
import { pushPlayDetailScreen, pushTVPlayerScreen } from '@/navigation/navigation'
import commonState from '@/store/common/state'
import { getCachedIsTV } from '@/utils/tvMode'
import { toast } from '@/utils/tools'
import { debugLog } from '@/utils/nativeModules/utils'
import {
  parseSingerRadioParams,
  shuffleSingerRadioTracks,
  type RawDeeplinkParams,
  type SingerRadioRequest,
} from './singerActionLogic'

let radioRequestSeq = 0

const notifyUser = (message: string, tone: 'default' | 'success' | 'warn' = 'default') => {
  if (getCachedIsTV()) {
    showTVToast(message, { tone })
    return
  }
  toast(message)
}

const pickBestSinger = (list: TVSingerSummary[], name: string): TVSingerSummary | null => {
  if (!list.length) return null
  const lower = name.trim().toLowerCase()
  const exact = list.find(item => item.name.trim().toLowerCase() === lower)
  if (exact) return exact
  const partial = list.find(item => item.name.trim().toLowerCase().includes(lower))
  return partial ?? list[0]
}

const resolveSingerTarget = async(req: SingerRadioRequest): Promise<TVSingerSummary | null> => {
  if (req.id && req.source) {
    return {
      id: req.id,
      source: req.source,
      name: req.name || req.id,
      avatar: '',
    }
  }
  if (!req.name) return null
  if (req.source) {
    const specific = await searchTVSingers(req.name, { source: req.source, page: 1, limit: 8 })
      .catch(() => ({ list: [] as TVSingerSummary[], total: 0, hasMore: false }))
    const matched = pickBestSinger(specific.list, req.name)
    if (matched) return matched
  }
  return await searchTVSingerByName(req.name)
}

const fetchRadioSongsForSinger = async(
  source: TVSingerSource,
  singerId: string,
  limit: number,
): Promise<LX.Music.MusicInfoOnline[]> => {
  const pageSize = Math.min(30, limit)
  const first = await getTVSingerSongs(source, singerId, 'hot', 1, pageSize)
  const collected: LX.Music.MusicInfoOnline[] = [...first.list]
  if (collected.length < limit && first.total > collected.length) {
    try {
      const second = await getTVSingerSongs(source, singerId, 'hot', 2, pageSize)
      collected.push(...second.list)
    } catch {
      // 第二页偶发失败时保留首屏已拉到的热门曲目
    }
  }
  const seen = new Set<string>()
  const unique: LX.Music.MusicInfoOnline[] = []
  for (const song of collected) {
    if (!song?.id || seen.has(song.id)) continue
    seen.add(song.id)
    unique.push(song)
    if (unique.length >= limit) break
  }
  return unique
}

const openPlayerAfterRadio = async() => {
  if (getCachedIsTV()) {
    if (isTVPlayerScreenActive()) return
    // 冷启动通过 Scheme 直接拉起时，主屏可能仍在挂载，最多轻量等待 1.5s 再推入播放页
    let targetId = getActiveTVFocusScope() ?? commonState.componentIds.home ?? null
    for (let i = 0; !targetId && i < 15; i++) {
      await new Promise(resolve => setTimeout(resolve, 100))
      targetId = getActiveTVFocusScope() ?? commonState.componentIds.home ?? null
    }
    if (targetId && !isTVPlayerScreenActive()) {
      pushTVPlayerScreen(targetId)
    }
    return
  }

  const homeId = commonState.componentIds.home
  if (homeId && !commonState.componentIds.playDetail) {
    pushPlayDetailScreen(homeId)
  }
}

const handleSingerRadio = async(params: RawDeeplinkParams) => {
  const parsed = parseSingerRadioParams(params)
  if (!parsed.ok) {
    debugLog(`[Scheme] 歌手电台参数无效: ${parsed.reason}`)
    notifyUser(parsed.reason, 'warn')
    return
  }

  const seq = ++radioRequestSeq
  const req = parsed.request
  const displayTarget = req.name || req.id
  debugLog(`[Scheme] 启动歌手电台: name=${req.name} id=${req.id} source=${req.source ?? 'auto'} limit=${req.limit}`)

  let singer = await resolveSingerTarget(req).catch(() => null)
  if (seq !== radioRequestSeq) return
  if (!singer) {
    notifyUser(`未找到歌手「${displayTarget}」`, 'warn')
    return
  }

  let songs = await fetchRadioSongsForSinger(singer.source, singer.id, req.limit).catch(() => [])
  if (seq !== radioRequestSeq) return

  // 若主源该歌手无可用热门曲目且传入了歌手名，自动尝试另一平台兜底
  if (!songs.length && req.name) {
    const altSource: TVSingerSource = singer.source === 'tx' ? 'wy' : 'tx'
    const altRes = await searchTVSingers(req.name, { source: altSource, page: 1, limit: 8 })
      .catch(() => ({ list: [] as TVSingerSummary[], total: 0, hasMore: false }))
    const altSinger = pickBestSinger(altRes.list, req.name)
    if (seq !== radioRequestSeq) return
    if (altSinger) {
      const altSongs = await fetchRadioSongsForSinger(altSinger.source, altSinger.id, req.limit).catch(() => [])
      if (seq !== radioRequestSeq) return
      if (altSongs.length) {
        singer = altSinger
        songs = altSongs
      }
    }
  }

  if (!songs.length) {
    notifyUser(`暂未获取到「${singer.name}」的热门歌曲`, 'warn')
    return
  }

  const finalSongs = req.shuffle ? shuffleSingerRadioTracks(songs) : songs
  const tempListId = `singer_radio__${singer.source}_${singer.id}`
  await setTempList(tempListId, finalSongs)
  if (seq !== radioRequestSeq) return
  await playList(LIST_IDS.TEMP, 0)
  notifyUser(`已开启「${singer.name}」歌手电台 · ${finalSongs.length} 首`, 'success')

  if (req.openPlayer) {
    await openPlayerAfterRadio()
  }
}

export const handleSingerAction = async(action: string, params: RawDeeplinkParams) => {
  switch (action) {
    case 'radio':
      await handleSingerRadio(params)
      break
  }
}
