/**
 * TV 音乐馆「歌手 / 专辑」纯解析器（零 React Native 依赖，供 tvSinger.ts 与单测共用）。
 * 支持 TX 与 WY 两套公开协议解析，产出的歌曲结构与 LX Music 的 toNewMusicInfo 完全一致，
 * 确保任意歌手单曲与专辑曲目均可通过当前音源直接播放。
 */

export type TVSingerSource = 'tx' | 'wy'
export type TVSingerArea = 'all' | 'zh' | 'ea' | 'jp' | 'kr'
export type TVSingerGender = 'all' | 'male' | 'female' | 'group'
export type TVSingerSort = 'hot' | 'latest'

export interface TVSingerSummary {
  id: string
  source: TVSingerSource
  name: string
  avatar: string
  musicCount?: number
  albumCount?: number
}

export interface TVSingerDetail extends TVSingerSummary {
  bio: string
  alias?: string
}

export interface TVAlbumSummary {
  id: string
  source: TVSingerSource
  name: string
  singer: string
  cover: string
  publishTime?: string
  songCount?: number
  desc?: string
}

export interface RawTVSongItem {
  source: TVSingerSource
  name: string
  singer: string
  songmid: string
  songId?: number
  strMediaMid?: string
  albumId: string | number
  albumMid?: string
  albumName: string
  interval: string
  img: string
  types: Array<{ type: string, size: string | null }>
  _types: Record<string, { size: string | null }>
  lrc: null
  otherSource: null
  typeUrl: Record<string, string>
}

export const normalizeHttpUrl = (url: unknown): string => {
  if (typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  if (trimmed.startsWith('http://')) return `https://${trimmed.slice(7)}`
  if (!/^https:\/\//i.test(trimmed)) return ''
  return trimmed
}

const formatDuration = (seconds: unknown): string => {
  const num = typeof seconds === 'number' ? seconds : Number(seconds)
  if (!Number.isFinite(num) || num <= 0) return '00:00'
  const total = Math.floor(num)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

const formatByteSize = (size: unknown): string | null => {
  const num = typeof size === 'number' ? size : Number(size)
  if (!Number.isFinite(num) || num <= 0) return null
  if (num >= 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)}M`
  if (num >= 1024) return `${(num / 1024).toFixed(1)}K`
  return `${num}B`
}

export const formatPublishDate = (value: unknown): string => {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10)
    if (/^\d{4}/.test(trimmed)) return trimmed.slice(0, 4)
    return ''
  }
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num) || num <= 0) return ''
  const date = new Date(num)
  if (Number.isNaN(date.getTime())) return ''
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 从合写歌手串（如「周杰伦、费玉清」「林俊杰 / 蔡卓妍」）提取主歌手名，用于「查看歌手」检索 */
export const extractPrimarySingerName = (rawSinger: unknown): string => {
  if (typeof rawSinger !== 'string') return ''
  const trimmed = rawSinger.trim()
  if (!trimmed || trimmed === '未知歌手') return ''
  const parts = trimmed.split(/[、/,，&｜|]+|\s+feat\.?\s+|\s+ft\.?\s+/i).map(s => s.trim()).filter(Boolean)
  return parts[0] ?? trimmed
}

export const buildTxSingerAvatar = (mid: string): string => (
  mid ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${mid}.jpg` : ''
)

export const buildTxAlbumCover = (albumMid: string): string => (
  albumMid ? `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg` : ''
)

export const parseTxSingerList = (body: any): TVSingerSummary[] => {
  const list = Array.isArray(body?.singerList?.data?.singerlist) ? body.singerList.data.singerlist : []
  const result: TVSingerSummary[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const id = typeof item?.singer_mid === 'string' ? (item.singer_mid as string).trim() : ''
    const name = typeof item?.singer_name === 'string' ? (item.singer_name as string).trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      source: 'tx',
      name,
      avatar: buildTxSingerAvatar(id) || normalizeHttpUrl(item?.singer_pic),
    })
  }
  return result
}

export const parseTxSingerListPage = (
  body: any,
  sin = 0,
): { list: TVSingerSummary[], total: number, hasMore: boolean } => {
  const list = parseTxSingerList(body)
  const rawTotal = body?.singerList?.data?.total
  const total = typeof rawTotal === 'number' && rawTotal > 0 ? rawTotal : sin + list.length
  const hasMore = list.length > 0 && sin + list.length < total
  return { list, total, hasMore }
}

export const parseWySingerList = (body: any): TVSingerSummary[] => {
  const list = Array.isArray(body?.artists) ? body.artists : []
  const result: TVSingerSummary[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const id = item?.id != null ? String(item.id).trim() : ''
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    const musicCount = typeof item?.musicSize === 'number' && item.musicSize > 0 ? item.musicSize : undefined
    const albumCount = typeof item?.albumSize === 'number' && item.albumSize > 0 ? item.albumSize : undefined
    result.push({
      id,
      source: 'wy',
      name,
      avatar: normalizeHttpUrl(item?.img1v1Url || item?.picUrl),
      musicCount,
      albumCount,
    })
  }
  return result
}

export const parseWySingerListPage = (
  body: any,
): { list: TVSingerSummary[], hasMore: boolean } => {
  const list = parseWySingerList(body)
  return { list, hasMore: body?.more === true && list.length > 0 }
}

export const parseWySingerSearch = (body: any): TVSingerSummary[] => {
  const list = Array.isArray(body?.result?.artists) ? body.result.artists : []
  return parseWySingerList({ artists: list })
}

export const parseWySingerSearchPage = (
  body: any,
  offset = 0,
): { list: TVSingerSummary[], total: number, hasMore: boolean } => {
  const list = parseWySingerSearch(body)
  const rawTotal = body?.result?.artistCount
  const total = typeof rawTotal === 'number' && rawTotal > 0 ? rawTotal : offset + list.length
  const hasMore = list.length > 0 && offset + list.length < total
  return { list, total, hasMore }
}

export const parseTxSmartboxSingers = (body: any): TVSingerSummary[] => {
  const rawList = Array.isArray(body?.data?.singer?.itemlist) ? body.data.singer.itemlist : []
  const result: TVSingerSummary[] = []
  const seen = new Set<string>()
  for (const item of rawList) {
    const id = typeof item?.mid === 'string' ? (item.mid as string).trim() : ''
    const rawName = typeof item?.name === 'string' ? item.name : (typeof item?.singer === 'string' ? item.singer : '')
    const name = rawName.trim()
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    result.push({
      id,
      source: 'tx',
      name,
      avatar: buildTxSingerAvatar(id) || normalizeHttpUrl(item?.pic),
    })
  }
  return result
}

export const normalizeSingerNameKey = (name: string): string => (
  name.trim().toLowerCase().replace(/\s+/g, ' ')
)

/** 判断目标歌手是否已在关注列表中（同时兼容同源 ID 与跨平台同名匹配，保证音乐馆与搜索页双向同步） */
export const isTVSingerFollowed = (
  followedList: readonly TVSingerSummary[],
  target: Pick<TVSingerSummary, 'id' | 'source' | 'name'>,
): boolean => {
  const targetId = (target.id ?? '').trim()
  const targetNameKey = normalizeSingerNameKey(target.name ?? '')
  return followedList.some(item => (
    (!!targetId && item.source === target.source && item.id === targetId) ||
    (!!targetNameKey && normalizeSingerNameKey(item.name) === targetNameKey)
  ))
}

/**
 * 合并多平台歌手搜索结果：
 * - 按规范化名称 + 来源 ID 去重，优先保留 primary 中信息更完整的条目；
 * - 若存在与搜索词完全同名的歌手，置顶展示，避免被同名翻唱/战队挤下去。
 */
export const mergeTVSingerSearchResults = (
  primary: readonly TVSingerSummary[],
  secondary: readonly TVSingerSummary[],
  keyword = '',
): TVSingerSummary[] => {
  const merged: TVSingerSummary[] = []
  const seenIds = new Set<string>()
  const seenNames = new Set<string>()
  const pushList = (items: readonly TVSingerSummary[]) => {
    for (const item of items) {
      if (!item?.id || !item?.name) continue
      const idKey = `${item.source}_${item.id}`
      const nameKey = normalizeSingerNameKey(item.name)
      if (seenIds.has(idKey) || (nameKey && seenNames.has(nameKey))) continue
      seenIds.add(idKey)
      if (nameKey) seenNames.add(nameKey)
      merged.push(item)
    }
  }
  pushList(primary)
  pushList(secondary)

  const queryKey = normalizeSingerNameKey(keyword)
  if (!queryKey || merged.length <= 1) return merged
  const exactIdx = merged.findIndex(item => normalizeSingerNameKey(item.name) === queryKey)
  if (exactIdx <= 0) return merged
  const [exact] = merged.splice(exactIdx, 1)
  return [exact, ...merged]
}

export const parseTxSingerDetail = (body: any, fallback: TVSingerSummary): TVSingerDetail => {
  const entry = Array.isArray(body?.info?.data?.singer_list) ? body.info.data.singer_list[0] : null
  const basic = entry?.basic_info
  const ex = entry?.ex_info
  const mid: string = (typeof basic?.singer_mid === 'string' && (basic.singer_mid as string).trim()) || fallback.id
  const name: string = (typeof basic?.name === 'string' && (basic.name as string).trim()) || fallback.name
  const bio: string = typeof ex?.desc === 'string' ? (ex.desc as string).trim() : ''
  const foreignName: string = typeof ex?.foreign_name === 'string' ? (ex.foreign_name as string).trim() : ''
  return {
    ...fallback,
    id: mid,
    source: 'tx',
    name,
    avatar: buildTxSingerAvatar(mid) || fallback.avatar,
    bio,
    alias: foreignName || undefined,
  }
}

export const parseWySingerDetail = (body: any, fallback: TVSingerSummary): TVSingerDetail => {
  const artist = body?.artist
  const id = artist?.id != null ? String(artist.id).trim() : fallback.id
  const name = (typeof artist?.name === 'string' && artist.name.trim()) || fallback.name
  const avatar = normalizeHttpUrl(artist?.picUrl || artist?.img1v1Url) || fallback.avatar
  const bio = typeof artist?.briefDesc === 'string' ? artist.briefDesc.trim() : ''
  const musicCount = typeof artist?.musicSize === 'number' && artist.musicSize > 0 ? artist.musicSize : fallback.musicCount
  const albumCount = typeof artist?.albumSize === 'number' && artist.albumSize > 0 ? artist.albumSize : fallback.albumCount
  const aliasArr = Array.isArray(artist?.alias) ? artist.alias.filter((x: unknown) => typeof x === 'string' && x.trim()) : []
  return {
    ...fallback,
    id,
    source: 'wy',
    name,
    avatar,
    bio,
    musicCount,
    albumCount,
    alias: aliasArr.length ? aliasArr.join(' / ') : undefined,
  }
}

const mapTxRawSong = (raw: any): RawTVSongItem | null => {
  const info = raw?.songInfo ?? raw
  if (!info) return null
  const songmid = typeof info.mid === 'string' ? info.mid.trim() : ''
  const name = typeof info.name === 'string' ? info.name.trim() : (typeof info.title === 'string' ? info.title.trim() : '')
  if (!songmid || !name) return null
  const file = info.file ?? {}
  const mediaMid = typeof file.media_mid === 'string' && file.media_mid.trim() ? file.media_mid.trim() : songmid

  const types: Array<{ type: string, size: string | null }> = []
  const _types: Record<string, { size: string | null }> = {}
  const pushQuality = (type: string, bytes: unknown) => {
    const size = formatByteSize(bytes)
    if (!size) return
    types.push({ type, size })
    _types[type] = { size }
  }
  pushQuality('128k', file.size_128mp3)
  pushQuality('320k', file.size_320mp3)
  pushQuality('flac', file.size_flac)
  pushQuality('flac24bit', file.size_hires)
  if (!types.length) {
    types.push({ type: '128k', size: null })
    _types['128k'] = { size: null }
  }

  const singers = Array.isArray(info.singer)
    ? info.singer.map((s: any) => (typeof s?.name === 'string' ? s.name.trim() : '')).filter(Boolean)
    : []
  const album = info.album ?? {}
  const albumMid: string = typeof album.mid === 'string' ? (album.mid as string).trim() : ''
  const albumName: string = typeof album.name === 'string' ? (album.name as string).trim() : ''
  // LX Music 的 tx.getPic 直接用 albumId 拼 T002R500x500M000${albumId}.jpg，必须优先传 albumMid
  const albumId = albumMid || (album.id ?? '')
  const firstSingerMid: string = typeof info.singer?.[0]?.mid === 'string' ? (info.singer[0].mid as string).trim() : ''
  const img = albumMid ? buildTxAlbumCover(albumMid) : (firstSingerMid ? buildTxSingerAvatar(firstSingerMid) : '')

  return {
    source: 'tx',
    name,
    singer: singers.join('、') || '未知歌手',
    songmid,
    songId: typeof info.id === 'number' ? info.id : undefined,
    strMediaMid: mediaMid,
    albumId,
    albumMid,
    albumName,
    interval: formatDuration(info.interval),
    img,
    types,
    _types,
    lrc: null,
    otherSource: null,
    typeUrl: {},
  }
}

export const parseTxSongsEnvelope = (node: any): { list: RawTVSongItem[], total: number } => {
  const data = node?.data ?? node
  const rawList = Array.isArray(data?.songList)
    ? data.songList
    : (Array.isArray(data?.songlist) ? data.songlist : [])
  const list: RawTVSongItem[] = []
  const seen = new Set<string>()
  for (const raw of rawList) {
    const mapped = mapTxRawSong(raw)
    if (!mapped || seen.has(mapped.songmid)) continue
    seen.add(mapped.songmid)
    list.push(mapped)
  }
  const totalRaw = data?.totalNum ?? data?.total_song ?? data?.total
  const total = typeof totalRaw === 'number' && totalRaw > 0 ? totalRaw : list.length
  return { list, total }
}

const mapWyRawSong = (item: any, fallbackAlbum?: { id?: string | number, name?: string, cover?: string }): RawTVSongItem | null => {
  if (item?.id == null) return null
  const songmid = String(item.id).trim()
  const name = typeof item.name === 'string' ? (item.name as string).trim() : ''
  if (!songmid || !name) return null

  const rawSingers = Array.isArray(item.ar) ? item.ar : (Array.isArray(item.artists) ? item.artists : [])
  const singers = rawSingers.map((s: any) => (typeof s?.name === 'string' ? (s.name as string).trim() : '')).filter(Boolean)
  const al = item.al ?? item.album ?? {}
  const albumId = al.id ?? fallbackAlbum?.id ?? ''
  const albumName: string = (typeof al.name === 'string' && (al.name as string).trim()) || (fallbackAlbum?.name ?? '')
  const img = normalizeHttpUrl(al.picUrl) || (fallbackAlbum?.cover ?? '')
  const durationMs = typeof item.dt === 'number' ? item.dt : (typeof item.duration === 'number' ? item.duration : 0)

  const types: Array<{ type: string, size: string | null }> = []
  const _types: Record<string, { size: string | null }> = {}
  const addQ = (type: string, bytes: unknown) => {
    const size = formatByteSize(bytes)
    types.push({ type, size })
    _types[type] = { size }
  }
  const lSize = item.l?.size ?? item.lMusic?.size ?? item.bMusic?.size
  const hSize = item.h?.size ?? item.hMusic?.size
  const sqSize = item.sq?.size
  const hrSize = item.hr?.size
  addQ('128k', lSize)
  if (hSize || item.h || item.hMusic) addQ('320k', hSize)
  if (sqSize || item.sq) addQ('flac', sqSize)
  if (hrSize || item.hr) addQ('flac24bit', hrSize)

  return {
    source: 'wy',
    name,
    singer: singers.join('、') || '未知歌手',
    songmid,
    albumId,
    albumName,
    interval: formatDuration(durationMs / 1000),
    img,
    types,
    _types,
    lrc: null,
    otherSource: null,
    typeUrl: {},
  }
}

export const parseWySongsList = (
  rawSongs: any,
  fallbackAlbum?: { id?: string | number, name?: string, cover?: string },
): RawTVSongItem[] => {
  if (!Array.isArray(rawSongs)) return []
  const list: RawTVSongItem[] = []
  const seen = new Set<string>()
  for (const item of rawSongs) {
    const mapped = mapWyRawSong(item, fallbackAlbum)
    if (!mapped || seen.has(mapped.songmid)) continue
    seen.add(mapped.songmid)
    list.push(mapped)
  }
  return list
}

export const parseTxSingerAlbums = (body: any, singerName: string): { list: TVAlbumSummary[], total: number } => {
  const data = body?.albums?.data ?? body?.data ?? body
  const rawList = Array.isArray(data?.list) ? data.list : []
  const list: TVAlbumSummary[] = []
  const seen = new Set<string>()
  for (const item of rawList) {
    const id: string = typeof item?.album_mid === 'string' ? (item.album_mid as string).trim() : ''
    const name: string = typeof item?.album_name === 'string' ? (item.album_name as string).trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    const count = item?.latest_song?.song_count
    list.push({
      id,
      source: 'tx',
      name,
      singer: singerName,
      cover: buildTxAlbumCover(id),
      publishTime: formatPublishDate(item?.pub_time),
      songCount: typeof count === 'number' && count > 0 ? count : undefined,
      desc: typeof item?.desc === 'string' ? (item.desc as string).trim() : '',
    })
  }
  const total = typeof data?.total === 'number' && data.total > 0 ? data.total : list.length
  return { list, total }
}

export const parseWySingerAlbums = (body: any, singerName: string): { list: TVAlbumSummary[], total: number } => {
  const rawList = Array.isArray(body?.hotAlbums) ? body.hotAlbums : []
  const list: TVAlbumSummary[] = []
  const seen = new Set<string>()
  for (const item of rawList) {
    const id = item?.id != null ? String(item.id).trim() : ''
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    const artistName = typeof item?.artist?.name === 'string' && item.artist.name.trim()
      ? item.artist.name.trim()
      : singerName
    list.push({
      id,
      source: 'wy',
      name,
      singer: artistName,
      cover: normalizeHttpUrl(item?.picUrl || item?.blurPicUrl),
      publishTime: formatPublishDate(item?.publishTime),
      songCount: typeof item?.size === 'number' && item.size > 0 ? item.size : undefined,
      desc: typeof item?.description === 'string' ? item.description.trim() : '',
    })
  }
  const total = typeof body?.artist?.albumSize === 'number' && body.artist.albumSize > 0
    ? body.artist.albumSize
    : list.length
  return { list, total }
}
