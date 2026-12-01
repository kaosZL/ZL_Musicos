import { httpFetch } from '@/utils/request'
import { toNewMusicInfo } from '@/utils'
import { getData, saveData } from '@/plugins/storage'
import {
  extractPrimarySingerName,
  formatPublishDate,
  normalizeHttpUrl,
  parseTxSingerAlbums,
  parseTxSingerDetail,
  parseTxSingerList,
  parseTxSongsEnvelope,
  parseWySingerAlbums,
  parseWySingerDetail,
  parseWySingerList,
  parseWySingerSearch,
  parseWySongsList,
  type RawTVSongItem,
  type TVAlbumSummary,
  type TVSingerArea,
  type TVSingerDetail,
  type TVSingerGender,
  type TVSingerSort,
  type TVSingerSource,
  type TVSingerSummary,
} from './tvSingerParser'

export {
  extractPrimarySingerName,
  type TVAlbumSummary,
  type TVSingerArea,
  type TVSingerDetail,
  type TVSingerGender,
  type TVSingerSort,
  type TVSingerSource,
  type TVSingerSummary,
}

const TX_MUSICU_URL = 'https://u.y.qq.com/cgi-bin/musicu.fcg'
const TX_HEADERS = { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/' }
const WY_HEADERS = { Referer: 'https://music.163.com/' }
const FOLLOWED_SINGERS_KEY = 'tv_followed_singers'

const TX_AREA_MAP: Record<TVSingerArea, number> = {
  all: -100,
  zh: 200,
  ea: 5,
  jp: 4,
  kr: 3,
}
const TX_SEX_MAP: Record<TVSingerGender, number> = {
  all: -100,
  male: 0,
  female: 1,
  group: 2,
}
const WY_AREA_MAP: Record<TVSingerArea, number> = {
  all: -1,
  zh: 7,
  ea: 96,
  jp: 8,
  kr: 16,
}
const WY_TYPE_MAP: Record<TVSingerGender, number> = {
  all: -1,
  male: 1,
  female: 2,
  group: 3,
}

const toOnlineSongs = (rawList: RawTVSongItem[]): LX.Music.MusicInfoOnline[] => (
  rawList.map(item => toNewMusicInfo(item) as LX.Music.MusicInfoOnline)
)

const resolveSingerSource = (source?: LX.OnlineSource | TVSingerSource): TVSingerSource => (
  source === 'wy' ? 'wy' : 'tx'
)

const singerListCache = new Map<string, TVSingerSummary[]>()

const fetchTxSingers = async(area: TVSingerArea, gender: TVSingerGender, page: number, limit: number): Promise<TVSingerSummary[]> => {
  const sin = Math.max(0, (page - 1) * limit)
  const resp = await httpFetch(TX_MUSICU_URL, {
    method: 'post',
    timeout: 9000,
    headers: TX_HEADERS,
    body: {
      comm: { ct: 24, cv: 0 },
      singerList: {
        module: 'Music.SingerListServer',
        method: 'get_singer_list',
        param: {
          area: TX_AREA_MAP[area],
          sex: TX_SEX_MAP[gender],
          genre: -100,
          index: -100,
          sin,
          cur_page: page,
        },
      },
    },
  }).promise
  if (resp.statusCode !== 200) return []
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) return []
  return parseTxSingerList(body).slice(0, limit)
}

const fetchWySingers = async(area: TVSingerArea, gender: TVSingerGender, page: number, limit: number): Promise<TVSingerSummary[]> => {
  const offset = Math.max(0, (page - 1) * limit)
  const url = area === 'all' && gender === 'all'
    ? `https://music.163.com/api/artist/top?offset=${offset}&limit=${limit}`
    : `https://music.163.com/api/v1/artist/list?type=${WY_TYPE_MAP[gender]}&area=${WY_AREA_MAP[area]}&offset=${offset}&limit=${limit}`
  const resp = await httpFetch(url, {
    method: 'get',
    timeout: 9000,
    headers: WY_HEADERS,
  }).promise
  if (resp.statusCode !== 200) return []
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 200) return []
  return parseWySingerList(body).slice(0, limit)
}

export const getTVSingers = async(params: {
  source?: LX.OnlineSource | TVSingerSource
  area?: TVSingerArea
  gender?: TVSingerGender
  page?: number
  limit?: number
}): Promise<TVSingerSummary[]> => {
  const primary = resolveSingerSource(params.source)
  const area = params.area ?? 'all'
  const gender = params.gender ?? 'all'
  const page = params.page ?? 1
  const limit = params.limit ?? 30
  const cacheKey = `${primary}_${area}_${gender}_${page}_${limit}`
  const cached = singerListCache.get(cacheKey)
  if (cached?.length) return cached

  const fetcher = primary === 'wy' ? fetchWySingers : fetchTxSingers
  const fallbackFetcher = primary === 'wy' ? fetchTxSingers : fetchWySingers
  let list = await fetcher(area, gender, page, limit).catch(() => [])
  if (!list.length) {
    list = await fallbackFetcher(area, gender, page, limit).catch(() => [])
  }
  if (list.length) singerListCache.set(cacheKey, list)
  return list
}

export const searchTVSingerByName = async(rawName: string): Promise<TVSingerSummary | null> => {
  const query = extractPrimarySingerName(rawName)
  if (!query) return null
  try {
    const resp = await httpFetch(`https://music.163.com/api/search/get?s=${encodeURIComponent(query)}&type=100&limit=6`, {
      method: 'get',
      timeout: 8000,
      headers: WY_HEADERS,
    }).promise
    if (resp.statusCode === 200) {
      const body = resp.body as any
      if (typeof body?.code !== 'number' || body.code === 200) {
        const artists = parseWySingerSearch(body)
        if (artists.length) {
          const lower = query.toLowerCase()
          const exact = artists.find(a => a.name.toLowerCase() === lower)
          const partial = exact ?? artists.find(a => a.name.toLowerCase().includes(lower))
          return partial ?? artists[0]
        }
      }
    }
  } catch { /* fallback below */ }
  return null
}

export const getTVSingerDetail = async(fallback: TVSingerSummary): Promise<TVSingerDetail> => {
  if (fallback.source === 'wy') {
    const resp = await httpFetch(`https://music.163.com/api/v1/artist/${encodeURIComponent(fallback.id)}`, {
      method: 'get',
      timeout: 9000,
      headers: WY_HEADERS,
    }).promise
    if (resp.statusCode !== 200) return { ...fallback, bio: '' }
    const body = resp.body as any
    if (typeof body?.code === 'number' && body.code !== 200) return { ...fallback, bio: '' }
    return parseWySingerDetail(body, fallback)
  }

  const resp = await httpFetch(TX_MUSICU_URL, {
    method: 'post',
    timeout: 9000,
    headers: TX_HEADERS,
    body: {
      comm: { ct: 24, cv: 0 },
      info: {
        module: 'music.musichallSinger.SingerInfoInter',
        method: 'GetSingerDetail',
        param: {
          singer_mids: [fallback.id],
          ex_singer: 1,
          wiki_singer: 1,
          group_singer: 0,
          pic: 1,
          photos: 0,
        },
      },
    },
  }).promise
  if (resp.statusCode !== 200) return { ...fallback, bio: '' }
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) return { ...fallback, bio: '' }
  return parseTxSingerDetail(body, fallback)
}

export const getTVSingerSongs = async(
  source: TVSingerSource,
  singerId: string,
  sort: TVSingerSort = 'hot',
  page = 1,
  limit = 30,
): Promise<{ list: LX.Music.MusicInfoOnline[], total: number }> => {
  const begin = Math.max(0, (page - 1) * limit)
  if (source === 'wy') {
    const order = sort === 'latest' ? 'time' : 'hot'
    const resp = await httpFetch(`https://music.163.com/api/v1/artist/songs?id=${encodeURIComponent(singerId)}&order=${order}&offset=${begin}&limit=${limit}`, {
      method: 'get',
      timeout: 9000,
      headers: WY_HEADERS,
    }).promise
    if (resp.statusCode !== 200) throw new Error('获取歌手歌曲失败')
    const body = resp.body as any
    if (typeof body?.code === 'number' && body.code !== 200) throw new Error('获取歌手歌曲失败')
    const raw = parseWySongsList(body?.songs)
    const total = typeof body?.total === 'number' && body.total > 0 ? (body.total as number) : raw.length
    return { list: toOnlineSongs(raw), total }
  }

  // TX：实测 order=1 为最热、order=0 为最新
  const order = sort === 'latest' ? 0 : 1
  const resp = await httpFetch(TX_MUSICU_URL, {
    method: 'post',
    timeout: 9000,
    headers: TX_HEADERS,
    body: {
      comm: { ct: 24, cv: 0 },
      songs: {
        module: 'music.musichallSong.SongListInter',
        method: 'GetSingerSongList',
        param: {
          singerMid: singerId,
          order,
          begin,
          num: limit,
        },
      },
    },
  }).promise
  if (resp.statusCode !== 200) throw new Error('获取歌手歌曲失败')
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) throw new Error('获取歌手歌曲失败')
  const parsed = parseTxSongsEnvelope(body?.songs)
  return { list: toOnlineSongs(parsed.list), total: parsed.total }
}

export const getTVSingerAlbums = async(
  source: TVSingerSource,
  singerId: string,
  singerName: string,
  page = 1,
  limit = 24,
): Promise<{ list: TVAlbumSummary[], total: number }> => {
  const begin = Math.max(0, (page - 1) * limit)
  if (source === 'wy') {
    const resp = await httpFetch(`https://music.163.com/api/artist/albums/${encodeURIComponent(singerId)}?offset=${begin}&limit=${limit}`, {
      method: 'get',
      timeout: 9000,
      headers: WY_HEADERS,
    }).promise
    if (resp.statusCode !== 200) throw new Error('获取歌手专辑失败')
    const body = resp.body as any
    if (typeof body?.code === 'number' && body.code !== 200) throw new Error('获取歌手专辑失败')
    return parseWySingerAlbums(body, singerName)
  }

  const resp = await httpFetch(TX_MUSICU_URL, {
    method: 'post',
    timeout: 9000,
    headers: TX_HEADERS,
    body: {
      comm: { ct: 24, cv: 0 },
      albums: {
        module: 'music.web_singer_info_svr',
        method: 'get_singer_album',
        param: {
          singermid: singerId,
          order: 'time',
          begin,
          num: limit,
          exstatus: 1,
        },
      },
    },
  }).promise
  if (resp.statusCode !== 200) throw new Error('获取歌手专辑失败')
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) throw new Error('获取歌手专辑失败')
  return parseTxSingerAlbums(body, singerName)
}

export const getTVAlbumDetail = async(
  source: TVSingerSource,
  albumId: string,
  fallback?: Partial<TVAlbumSummary>,
): Promise<{ info: TVAlbumSummary, list: LX.Music.MusicInfoOnline[], total: number }> => {
  if (source === 'wy') {
    const resp = await httpFetch(`https://music.163.com/api/v1/album/${encodeURIComponent(albumId)}`, {
      method: 'get',
      timeout: 9000,
      headers: WY_HEADERS,
    }).promise
    if (resp.statusCode !== 200) throw new Error('获取专辑详情失败')
    const body = resp.body as any
    if (typeof body?.code === 'number' && body.code !== 200) throw new Error('获取专辑详情失败')
    const album = body?.album ?? {}
    const info: TVAlbumSummary = {
      id: albumId,
      source: 'wy',
      name: (typeof album.name === 'string' && (album.name as string).trim()) || (fallback?.name ?? '未知专辑'),
      singer: (typeof album.artist?.name === 'string' && (album.artist.name as string).trim()) || (fallback?.singer ?? '未知歌手'),
      cover: normalizeHttpUrl(album.picUrl) || normalizeHttpUrl(fallback?.cover),
      publishTime: formatPublishDate(album.publishTime) || fallback?.publishTime,
      desc: (typeof album.description === 'string' && (album.description as string).trim()) || (fallback?.desc ?? ''),
      songCount: typeof album.size === 'number' ? album.size : undefined,
    }
    const songs = parseWySongsList(body?.songs, { id: albumId, name: info.name, cover: info.cover })
    return { info, list: toOnlineSongs(songs), total: songs.length }
  }

  const resp = await httpFetch(TX_MUSICU_URL, {
    method: 'post',
    timeout: 9000,
    headers: TX_HEADERS,
    body: {
      comm: { ct: 24, cv: 0 },
      album: {
        module: 'music.musichallAlbum.AlbumSongList',
        method: 'GetAlbumSongList',
        param: {
          albumMid: albumId,
          begin: 0,
          num: 100,
          order: 2,
        },
      },
    },
  }).promise
  if (resp.statusCode !== 200) throw new Error('获取专辑详情失败')
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) throw new Error('获取专辑详情失败')
  const parsed = parseTxSongsEnvelope(body?.album)
  const firstSong = parsed.list[0]
  const pickStr = (...vals: Array<string | undefined>) => vals.find(v => !!v && v.trim().length > 0) ?? ''
  const info: TVAlbumSummary = {
    id: albumId,
    source: 'tx',
    name: pickStr(fallback?.name, firstSong?.albumName, '未知专辑'),
    singer: pickStr(fallback?.singer, firstSong?.singer, '未知歌手'),
    cover: pickStr(fallback?.cover, firstSong?.img),
    publishTime: fallback?.publishTime,
    desc: pickStr(fallback?.desc),
    songCount: parsed.total,
  }
  return { info, list: toOnlineSongs(parsed.list), total: parsed.total }
}

// ── 本地「关注歌手」持久化与订阅 ──────────────────────────────────────────
type FollowedListener = (list: TVSingerSummary[]) => void
const followedListeners = new Set<FollowedListener>()
let followedCache: TVSingerSummary[] | null = null

const singerKey = (source: TVSingerSource, id: string) => `${source}_${id}`

const emitFollowed = (list: TVSingerSummary[]) => {
  for (const listener of followedListeners) listener(list)
}

export const getFollowedSingers = async(): Promise<TVSingerSummary[]> => {
  if (followedCache) return [...followedCache]
  try {
    const saved = await getData<TVSingerSummary[]>(FOLLOWED_SINGERS_KEY)
    const normalized = Array.isArray(saved)
      ? saved.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' && (item.source === 'tx' || item.source === 'wy'))
      : []
    const nextCache = followedCache ?? normalized
    followedCache = nextCache
    return [...nextCache]
  } catch {
    return []
  }
}

export const subscribeFollowedSingers = (listener: FollowedListener) => {
  followedListeners.add(listener)
  void getFollowedSingers().then(list => {
    if (followedListeners.has(listener)) listener(list)
  })
  return () => { followedListeners.delete(listener) }
}

export const toggleFollowSinger = async(singer: TVSingerSummary): Promise<boolean> => {
  const current = await getFollowedSingers()
  const key = singerKey(singer.source, singer.id)
  const exists = current.some(item => singerKey(item.source, item.id) === key)
  const next = exists
    ? current.filter(item => singerKey(item.source, item.id) !== key)
    : [{ id: singer.id, source: singer.source, name: singer.name, avatar: singer.avatar, musicCount: singer.musicCount, albumCount: singer.albumCount }, ...current]
  followedCache = next
  emitFollowed(next)
  await saveData(FOLLOWED_SINGERS_KEY, next).catch(() => {})
  return !exists
}
