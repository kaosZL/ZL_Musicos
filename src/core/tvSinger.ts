import { httpFetch } from '@/utils/request'
import { toNewMusicInfo } from '@/utils'
import { getData, saveData } from '@/plugins/storage'
import {
  extractPrimarySingerName,
  formatPublishDate,
  isTVSingerFollowed,
  mergeTVSingerSearchResults,
  normalizeHttpUrl,
  normalizeSingerNameKey,
  parseTxSingerAlbums,
  parseTxSingerDetail,
  parseTxSingerListPage,
  parseTxSmartboxSingers,
  parseTxSongsEnvelope,
  parseWySingerAlbums,
  parseWySingerDetail,
  parseWySingerListPage,
  parseWySingerSearchPage,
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
  isTVSingerFollowed,
  normalizeSingerNameKey,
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

export interface TVSingerPageResult {
  list: TVSingerSummary[]
  hasMore: boolean
  total?: number
  resolvedSource: TVSingerSource
}

const TX_SINGER_PAGE_SIZE = 80
const WY_SINGER_PAGE_SIZE = 60
const singerPageCache = new Map<string, TVSingerPageResult>()

const fetchTxSingersPage = async(area: TVSingerArea, gender: TVSingerGender, page: number): Promise<TVSingerPageResult> => {
  const sin = Math.max(0, (page - 1) * TX_SINGER_PAGE_SIZE)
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
  if (resp.statusCode !== 200) return { list: [], hasMore: false, total: 0, resolvedSource: 'tx' }
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) return { list: [], hasMore: false, total: 0, resolvedSource: 'tx' }
  const parsed = parseTxSingerListPage(body, sin)
  return { ...parsed, resolvedSource: 'tx' }
}

const fetchWySingersPage = async(area: TVSingerArea, gender: TVSingerGender, page: number, limit = WY_SINGER_PAGE_SIZE): Promise<TVSingerPageResult> => {
  const offset = Math.max(0, (page - 1) * limit)
  const url = area === 'all' && gender === 'all'
    ? `https://music.163.com/api/artist/top?offset=${offset}&limit=${limit}`
    : `https://music.163.com/api/v1/artist/list?type=${WY_TYPE_MAP[gender]}&area=${WY_AREA_MAP[area]}&offset=${offset}&limit=${limit}`
  const resp = await httpFetch(url, {
    method: 'get',
    timeout: 9000,
    headers: WY_HEADERS,
  }).promise
  if (resp.statusCode !== 200) return { list: [], hasMore: false, resolvedSource: 'wy' }
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 200) return { list: [], hasMore: false, resolvedSource: 'wy' }
  const parsed = parseWySingerListPage(body)
  return { ...parsed, resolvedSource: 'wy' }
}

export const getTVSingersPage = async(params: {
  source?: LX.OnlineSource | TVSingerSource
  area?: TVSingerArea
  gender?: TVSingerGender
  page?: number
}): Promise<TVSingerPageResult> => {
  const primary = resolveSingerSource(params.source)
  const area = params.area ?? 'all'
  const gender = params.gender ?? 'all'
  const page = Math.max(1, params.page ?? 1)
  const cacheKey = `${primary}_${area}_${gender}_${page}`
  const cached = singerPageCache.get(cacheKey)
  if (cached?.list.length) return cached

  const emptyResult: TVSingerPageResult = { list: [], hasMore: false, resolvedSource: primary }
  const primaryRes = await (primary === 'wy'
    ? fetchWySingersPage(area, gender, page)
    : fetchTxSingersPage(area, gender, page)
  ).catch(() => emptyResult)

  if (primaryRes.list.length) {
    singerPageCache.set(cacheKey, primaryRes)
    return primaryRes
  }

  // 仅在首屏主源失败时自动回退另一平台，避免翻页时混入不同源导致错乱；
  // 回退结果只写入其真实来源缓存键，避免主源瞬时失败后整周期无法恢复。
  if (page === 1) {
    const fallbackRes = await (primary === 'wy'
      ? fetchTxSingersPage(area, gender, page)
      : fetchWySingersPage(area, gender, page)
    ).catch(() => emptyResult)
    if (fallbackRes.list.length) {
      singerPageCache.set(`${fallbackRes.resolvedSource}_${area}_${gender}_${page}`, fallbackRes)
      return fallbackRes
    }
  }
  return primaryRes
}

export const getTVSingers = async(params: {
  source?: LX.OnlineSource | TVSingerSource
  area?: TVSingerArea
  gender?: TVSingerGender
  page?: number
}): Promise<TVSingerSummary[]> => {
  const res = await getTVSingersPage(params)
  return res.list
}

const fetchTxSmartboxSingers = async(query: string): Promise<TVSingerSummary[]> => {
  const resp = await httpFetch(`https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?format=json&key=${encodeURIComponent(query)}`, {
    method: 'get',
    timeout: 7000,
    headers: TX_HEADERS,
  }).promise
  if (resp.statusCode !== 200) return []
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 0) return []
  return parseTxSmartboxSingers(body)
}

const fetchWySingerSearch = async(
  query: string,
  offset: number,
  limit: number,
): Promise<{ list: TVSingerSummary[], total: number, hasMore: boolean }> => {
  const resp = await httpFetch(
    `https://music.163.com/api/search/get?s=${encodeURIComponent(query)}&type=100&offset=${offset}&limit=${limit}`,
    {
      method: 'get',
      timeout: 8000,
      headers: WY_HEADERS,
    },
  ).promise
  if (resp.statusCode !== 200) return { list: [], total: 0, hasMore: false }
  const body = resp.body as any
  if (typeof body?.code === 'number' && body.code !== 200) return { list: [], total: 0, hasMore: false }
  return parseWySingerSearchPage(body, offset)
}

export const searchTVSingers = async(
  rawKeyword: string,
  options?: { source?: LX.OnlineSource | 'all', page?: number, limit?: number },
): Promise<{ list: TVSingerSummary[], total: number, hasMore: boolean }> => {
  const query = rawKeyword.trim()
  if (!query) return { list: [], total: 0, hasMore: false }
  const source = options?.source ?? 'all'
  const page = Math.max(1, options?.page ?? 1)
  const limit = Math.max(6, options?.limit ?? 24)
  const offset = (page - 1) * limit

  if (source === 'wy' || page > 1) {
    return await fetchWySingerSearch(query, offset, limit)
  }

  let txErr: unknown = null
  let wyErr: unknown = null
  const [txList, wyPage] = await Promise.all([
    fetchTxSmartboxSingers(query).catch(err => {
      txErr = err
      return [] as TVSingerSummary[]
    }),
    fetchWySingerSearch(query, 0, limit).catch(err => {
      wyErr = err
      return { list: [], total: 0, hasMore: false }
    }),
  ])

  if (txErr && wyErr) {
    throw (wyErr instanceof Error ? wyErr : new Error('歌手搜索失败，请检查网络连接'))
  }

  const merged = source === 'tx'
    ? mergeTVSingerSearchResults(txList, wyPage.list, query)
    : mergeTVSingerSearchResults(wyPage.list, txList, query)

  const total = Math.max(merged.length, wyPage.total)
  return {
    list: merged,
    total,
    hasMore: wyPage.hasMore,
  }
}

export const searchTVSingerByName = async(rawName: string): Promise<TVSingerSummary | null> => {
  const query = extractPrimarySingerName(rawName)
  if (!query) return null
  const res = await searchTVSingers(query, { source: 'all', page: 1, limit: 8 }).catch(() => ({ list: [], total: 0, hasMore: false }))
  if (!res.list.length) return null
  const lower = query.toLowerCase()
  const exact = res.list.find(a => a.name.toLowerCase() === lower)
  const partial = exact ?? res.list.find(a => a.name.toLowerCase().includes(lower))
  return partial ?? res.list[0]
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
  const exists = isTVSingerFollowed(current, singer)
  const targetNameKey = singer.name.trim().toLowerCase().replace(/\s+/g, ' ')
  const key = singerKey(singer.source, singer.id)
  const next = exists
    ? current.filter(item => {
      const itemNameKey = item.name.trim().toLowerCase().replace(/\s+/g, ' ')
      return singerKey(item.source, item.id) !== key && (!targetNameKey || itemNameKey !== targetNameKey)
    })
    : [{ id: singer.id, source: singer.source, name: singer.name, avatar: singer.avatar, musicCount: singer.musicCount, albumCount: singer.albumCount }, ...current]
  followedCache = next
  emitFollowed(next)
  await saveData(FOLLOWED_SINGERS_KEY, next).catch(() => {})
  return !exists
}
