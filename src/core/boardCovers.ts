import { httpFetch } from '@/utils/request'
import {
  parseKgBoardMetas,
  parseKwBoardMetas,
  parseMgBoardMetas,
  parseTxBoardMetas,
  parseWyBoardMetas,
  type BoardMeta,
  type BoardPreviewTrack,
} from './boardCoverParser'

export type { BoardMeta, BoardPreviewTrack }

/**
 * 排行榜官方封面与元信息（播放量 / Top 3 热歌预览）拉取与会话级缓存：
 * 上游各平台 leaderboard.getBoards() 返回静态表不含封面与预览歌，
 * 这里按平台请求官方榜单元数据补齐，静默容错不影响榜单展示。
 */
const metaCache: Partial<Record<LX.OnlineSource, Record<string, BoardMeta>>> = {}
const fetchedSources = new Set<LX.OnlineSource>()
const inflight: Partial<Record<LX.OnlineSource, Promise<Record<string, BoardMeta>>>> = {}

const fetchPlatformBoardMetas = async(source: LX.OnlineSource): Promise<Record<string, BoardMeta>> => {
  switch (source) {
    case 'kw': {
      const resp = await httpFetch('http://qukudata.kuwo.cn/q.k?op=query&cont=tree&node=2&pn=0&rn=1000&fmt=json&level=2', {
        method: 'get',
        timeout: 8000,
      }).promise
      return resp.statusCode === 200 ? parseKwBoardMetas(resp.body) : {}
    }
    case 'kg': {
      const resp = await httpFetch('http://mobilecdnbj.kugou.com/api/v5/rank/list?version=9108&plat=0&showtype=2&parentid=0&apiver=6&area_code=1&withsong=1', {
        method: 'get',
        timeout: 8000,
      }).promise
      return resp.statusCode === 200 ? parseKgBoardMetas(resp.body) : {}
    }
    case 'tx': {
      const resp = await httpFetch('https://c.y.qq.com/v8/fcg-bin/fcg_myqq_toplist.fcg?g_tk=1928093487&inCharset=utf-8&outCharset=utf-8&notice=0&format=json&uin=0&needNewCode=1&platform=h5', {
        method: 'get',
        timeout: 8000,
      }).promise
      return resp.statusCode === 200 ? parseTxBoardMetas(resp.body) : {}
    }
    case 'wy': {
      // /api/toplist/detail 一次返回封面 + 播放量 + 前 3 首热歌预览
      const resp = await httpFetch('https://music.163.com/api/toplist/detail', {
        method: 'get',
        timeout: 8000,
        headers: { Referer: 'https://music.163.com/' },
      }).promise
      return resp.statusCode === 200 ? parseWyBoardMetas(resp.body) : {}
    }
    case 'mg': {
      const resp = await httpFetch('https://app.c.nf.migu.cn/pc/bmw/rank/rank-index/v1.0', {
        method: 'get',
        timeout: 8000,
        headers: {
          Referer: 'https://app.c.nf.migu.cn/',
          channel: '0146921',
        },
      }).promise
      return resp.statusCode === 200 ? parseMgBoardMetas(resp.body) : {}
    }
    default:
      return {}
  }
}

const toCoverMap = (metas?: Record<string, BoardMeta>): Record<string, string> => {
  if (!metas) return {}
  const covers: Record<string, string> = {}
  for (const [id, meta] of Object.entries(metas)) {
    if (meta.cover) covers[id] = meta.cover
  }
  return covers
}

export const getCachedBoardMetas = (source: LX.OnlineSource): Record<string, BoardMeta> => {
  return metaCache[source] ?? {}
}

export const getCachedBoardMeta = (source: LX.OnlineSource, bangid: string): BoardMeta | null => {
  return metaCache[source]?.[String(bangid)] ?? null
}

export const patchCachedBoardPreviewTracks = (
  source: LX.OnlineSource,
  bangid: string,
  tracks: BoardPreviewTrack[],
) => {
  if (!tracks.length) return
  const key = String(bangid)
  const map = metaCache[source] ?? (metaCache[source] = {})
  const existing = map[key]
  map[key] = {
    cover: existing?.cover ?? '',
    playCount: existing?.playCount ?? '',
    updateTip: existing?.updateTip ?? '',
    tracks: tracks.slice(0, 3),
  }
}

export const getBoardMetas = async(source: LX.OnlineSource): Promise<Record<string, BoardMeta>> => {
  const existingCache = metaCache[source]
  if (fetchedSources.has(source) && existingCache) return existingCache
  const existingTask = inflight[source]
  if (existingTask) return existingTask

  const task = fetchPlatformBoardMetas(source)
    .then(map => {
      if (Object.keys(map).length > 0) {
        const prev = metaCache[source] ?? {}
        const merged: Record<string, BoardMeta> = { ...prev }
        for (const [id, incoming] of Object.entries(map)) {
          const old = merged[id]
          merged[id] = {
            cover: incoming.cover || old?.cover || '',
            playCount: incoming.playCount || old?.playCount || '',
            updateTip: incoming.updateTip || old?.updateTip || '',
            tracks: incoming.tracks.length ? incoming.tracks : (old?.tracks ?? []),
          }
        }
        metaCache[source] = merged
        fetchedSources.add(source)
        return merged
      }
      return metaCache[source] ?? {}
    })
    .catch(() => (metaCache[source] ?? {}))
    .finally(() => {
      delete inflight[source]
    })

  inflight[source] = task
  return task
}

export const getCachedBoardCovers = (source: LX.OnlineSource): Record<string, string> => {
  return toCoverMap(metaCache[source])
}

export const getCachedBoardCover = (source: LX.OnlineSource, bangid: string): string | null => {
  const cover = metaCache[source]?.[String(bangid)]?.cover
  return cover && cover.length > 0 ? cover : null
}

export const getBoardCovers = async(source: LX.OnlineSource): Promise<Record<string, string>> => {
  const metas = await getBoardMetas(source)
  return toCoverMap(metas)
}
