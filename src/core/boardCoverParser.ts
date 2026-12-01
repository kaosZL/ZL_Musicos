/**
 * 排行榜官方封面与元信息解析器（纯函数，零 React Native 依赖，供 boardCovers.ts 与单测共用）。
 * 各平台官方榜单接口除真实封面外，还返回播放量、更新频次与前 3 首热歌预览（用于音乐馆 2 列官方榜卡片）。
 */

export interface BoardPreviewTrack {
  name: string
  singer: string
}

export interface BoardMeta {
  cover: string
  playCount: string
  updateTip: string
  tracks: BoardPreviewTrack[]
}

const normalizeCoverUrl = (url: unknown): string => {
  if (typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  if (!/^https?:\/\//i.test(trimmed)) return ''
  return trimmed
}

export const formatPlayCount = (value: unknown): string => {
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num) || num <= 0) return ''
  if (num >= 100_000_000) return `${(num / 100_000_000).toFixed(1)} 亿`
  if (num >= 10_000) {
    const wan = num / 10_000
    return wan >= 1000 ? `${Math.round(wan)} 万` : `${wan.toFixed(1)} 万`
  }
  return String(Math.round(num))
}

const cleanText = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

const splitKgSongName = (item: any): BoardPreviewTrack | null => {
  const name = cleanText(item?.name)
  const author = cleanText(item?.author)
  if (name) return { name, singer: author }
  const full = cleanText(item?.songname)
  if (!full) return null
  const sep = full.indexOf(' - ')
  if (sep > 0) {
    return {
      name: full.slice(sep + 3).trim(),
      singer: full.slice(0, sep).trim(),
    }
  }
  return { name: full, singer: '' }
}

export const parseKwBoardMetas = (body: any): Record<string, BoardMeta> => {
  const result: Record<string, BoardMeta> = {}
  const list = Array.isArray(body?.child) ? body.child : []
  for (const item of list) {
    const bangid = item?.sourceid != null ? String(item.sourceid).trim() : ''
    if (!bangid) continue
    const cover = normalizeCoverUrl(item?.pic || item?.pic2 || item?.pic5)
    const playCount = formatPlayCount(item?.listen)
    const updateTip = cleanText(item?.info)
    if (cover || playCount || updateTip) {
      result[bangid] = { cover, playCount, updateTip, tracks: [] }
    }
  }
  return result
}

export const parseKgBoardMetas = (body: any): Record<string, BoardMeta> => {
  const result: Record<string, BoardMeta> = {}
  const list = Array.isArray(body?.data?.info) ? body.data.info : []
  for (const item of list) {
    const bangid = item?.rankid != null ? String(item.rankid).trim() : ''
    if (!bangid) continue
    const raw = item?.imgurl || item?.banner7url || item?.album_img_9 || ''
    const cover = normalizeCoverUrl(typeof raw === 'string' ? raw.replace(/\{size\}/g, '400') : '')
    const playCount = formatPlayCount(item?.play_times)
    const rawSongs = Array.isArray(item?.songinfo) ? item.songinfo : []
    const tracks: BoardPreviewTrack[] = []
    for (const s of rawSongs.slice(0, 3)) {
      const parsed = splitKgSongName(s)
      if (parsed) tracks.push(parsed)
    }
    if (cover || playCount || tracks.length) {
      result[bangid] = { cover, playCount, updateTip: '', tracks }
    }
  }
  return result
}

export const parseTxBoardMetas = (body: any): Record<string, BoardMeta> => {
  const result: Record<string, BoardMeta> = {}
  const list = Array.isArray(body?.data?.topList) ? body.data.topList : []
  for (const item of list) {
    const bangid = item?.id != null ? String(item.id).trim() : ''
    if (!bangid) continue
    const cover = normalizeCoverUrl(item?.picUrl)
    const playCount = formatPlayCount(item?.listenCount)
    const rawSongs = Array.isArray(item?.songList) ? item.songList : []
    const tracks: BoardPreviewTrack[] = []
    for (const s of rawSongs.slice(0, 3)) {
      const name = cleanText(s?.songname)
      if (name) tracks.push({ name, singer: cleanText(s?.singername) })
    }
    if (cover || playCount || tracks.length) {
      result[bangid] = { cover, playCount, updateTip: '', tracks }
    }
  }
  return result
}

export const parseWyBoardMetas = (body: any): Record<string, BoardMeta> => {
  const result: Record<string, BoardMeta> = {}
  const list = Array.isArray(body?.list) ? body.list : []
  for (const item of list) {
    const bangid = item?.id != null ? String(item.id).trim() : ''
    if (!bangid) continue
    const cover = normalizeCoverUrl(item?.coverImgUrl)
    const playCount = formatPlayCount(item?.playCount)
    const updateTip = cleanText(item?.updateFrequency)
    const rawSongs = Array.isArray(item?.tracks) ? item.tracks : []
    const tracks: BoardPreviewTrack[] = []
    for (const s of rawSongs.slice(0, 3)) {
      const name = cleanText(s?.first)
      if (name) tracks.push({ name, singer: cleanText(s?.second) })
    }
    if (cover || playCount || updateTip || tracks.length) {
      result[bangid] = { cover, playCount, updateTip, tracks }
    }
  }
  return result
}

export const parseMgBoardMetas = (body: any): Record<string, BoardMeta> => {
  const result: Record<string, BoardMeta> = {}
  const walk = (nodes: any) => {
    if (!Array.isArray(nodes)) return
    for (const item of nodes) {
      const bangid = item?.rankId != null ? String(item.rankId).trim() : ''
      const cover = normalizeCoverUrl(item?.imageUrl || item?.picUrl)
      if (bangid && cover && !result[bangid]) {
        result[bangid] = { cover, playCount: '', updateTip: '', tracks: [] }
      }
      if (Array.isArray(item?.contents)) walk(item.contents)
    }
  }
  walk(body?.data?.contents)
  return result
}

const toCoverMap = (metas: Record<string, BoardMeta>): Record<string, string> => {
  const covers: Record<string, string> = {}
  for (const [id, meta] of Object.entries(metas)) {
    if (meta.cover) covers[id] = meta.cover
  }
  return covers
}

export const parseKwBoardCovers = (body: any): Record<string, string> => toCoverMap(parseKwBoardMetas(body))
export const parseKgBoardCovers = (body: any): Record<string, string> => toCoverMap(parseKgBoardMetas(body))
export const parseTxBoardCovers = (body: any): Record<string, string> => toCoverMap(parseTxBoardMetas(body))
export const parseWyBoardCovers = (body: any): Record<string, string> => toCoverMap(parseWyBoardMetas(body))
export const parseMgBoardCovers = (body: any): Record<string, string> => toCoverMap(parseMgBoardMetas(body))
