/**
 * 歌手电台公开 Scheme URL 纯解析与洗牌逻辑（Issue #37，零 React Native 依赖，有完整单测）。
 *
 * 支持标准 LX Scheme 与便捷扁平查询/路径写法：
 * 1) 标准 JSON 参数：
 *    `lxmusic://singer/radio?data=%7B%22name%22%3A%22%E5%91%A8%E6%9D%B0%E4%BC%A6%22%7D`
 *    可选字段：`source` ('tx' | 'wy')、`id`、`limit` (1~60，默认 30)、`openPlayer` (默认 true)、`shuffle` (默认 true)
 * 2) 扁平参数 / 路径写法（方便语音助手、Tasker、Home Assistant、ADB 直接拼接）：
 *    `lxmusic://singer/radio?name=%E5%91%A8%E6%9D%B0%E4%BC%A6&limit=30&openPlayer=true`
 *    `lxmusic://singer/radio/%E5%91%A8%E6%9D%B0%E4%BC%A6`
 */

export type SingerRadioSource = 'tx' | 'wy'

export interface SingerRadioRequest {
  name: string
  id: string
  source: SingerRadioSource | null
  limit: number
  openPlayer: boolean
  shuffle: boolean
}

export type SingerRadioParseResult =
  | { ok: true, request: SingerRadioRequest }
  | { ok: false, reason: string }

export const DEFAULT_SINGER_RADIO_LIMIT = 30
export const MIN_SINGER_RADIO_LIMIT = 1
export const MAX_SINGER_RADIO_LIMIT = 60

const safeDecode = (raw: string): string => {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

const normalizeString = (value: unknown, maxLen = 128): string => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value).slice(0, maxLen)
  if (typeof value !== 'string') return ''
  return safeDecode(value).trim().slice(0, maxLen)
}

const normalizeSource = (value: unknown): SingerRadioSource | null => {
  if (typeof value !== 'string') return null
  const lower = value.trim().toLowerCase()
  if (lower === 'tx' || lower === 'wy') return lower
  return null
}

const normalizeLimit = (value: unknown): number => {
  const num = typeof value === 'number'
    ? value
    : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN)
  if (!Number.isFinite(num)) return DEFAULT_SINGER_RADIO_LIMIT
  const rounded = Math.round(num)
  if (rounded < MIN_SINGER_RADIO_LIMIT) return MIN_SINGER_RADIO_LIMIT
  if (rounded > MAX_SINGER_RADIO_LIMIT) return MAX_SINGER_RADIO_LIMIT
  return rounded
}

const normalizeBoolean = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase()
    if (lower === 'true' || lower === '1' || lower === 'yes') return true
    if (lower === 'false' || lower === '0' || lower === 'no') return false
  }
  return fallback
}

export interface RawDeeplinkParams {
  paths?: string[]
  data?: unknown
  [key: string]: unknown
}

export const parseSingerRadioParams = (params?: RawDeeplinkParams | null): SingerRadioParseResult => {
  if (!params || typeof params !== 'object') {
    return { ok: false, reason: '缺少歌手参数，请提供歌手名（name）或歌手 ID' }
  }

  let dataObj: Record<string, unknown> = {}
  if (params.data != null) {
    if (typeof params.data === 'string') {
      try {
        const parsed = JSON.parse(safeDecode(params.data))
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          dataObj = parsed as Record<string, unknown>
        } else {
          return { ok: false, reason: '歌手电台 data 参数格式无效' }
        }
      } catch {
        return { ok: false, reason: '歌手电台 data JSON 解析失败' }
      }
    } else if (typeof params.data === 'object' && !Array.isArray(params.data)) {
      dataObj = params.data as Record<string, unknown>
    } else {
      return { ok: false, reason: '歌手电台 data 参数格式无效' }
    }
  }

  const pathFallbackName = Array.isArray(params.paths) && typeof params.paths[0] === 'string'
    ? params.paths[0]
    : ''

  const name = normalizeString(dataObj.name ?? params.name ?? pathFallbackName, 80)
  const id = normalizeString(dataObj.id ?? params.id, 64)
  const source = normalizeSource(dataObj.source ?? params.source)
  const limit = normalizeLimit(dataObj.limit ?? params.limit)
  const openPlayer = normalizeBoolean(dataObj.openPlayer ?? params.openPlayer, true)
  const shuffle = normalizeBoolean(dataObj.shuffle ?? params.shuffle, true)

  if (!name && !id) {
    return { ok: false, reason: '缺少歌手名（name）或歌手 ID' }
  }
  if (!name && id && !source) {
    return { ok: false, reason: '仅传歌手 id 时需同时指定 source（tx 或 wy）' }
  }

  return {
    ok: true,
    request: {
      name,
      id,
      source,
      limit,
      openPlayer,
      shuffle,
    },
  }
}

/** Fisher-Yates 原地无偏洗牌（返回新数组，不修改入参，支持注入随机数便于单测） */
export const shuffleSingerRadioTracks = <T>(
  tracks: readonly T[],
  rng: () => number = Math.random,
): T[] => {
  const result = [...tracks]
  for (let i = result.length - 1; i > 0; i--) {
    const r = Math.max(0, Math.min(0.9999999999, rng()))
    const j = Math.floor(r * (i + 1))
    const tmp = result[i]
    result[i] = result[j]
    result[j] = tmp
  }
  return result
}
