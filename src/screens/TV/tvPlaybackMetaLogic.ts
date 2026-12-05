/**
 * TV 播放页动态音质徽标与最近播放纯逻辑（零 React Native 依赖，供 UI 与单测共用）。
 */

export type TVQualityBadgeTone = 'gold' | 'blue' | 'cyan' | 'neutral'

export interface TVQualityBadge {
  code: 'HR' | 'SQ' | 'HQ' | 'SD' | 'LOCAL'
  label: string
  tone: TVQualityBadgeTone
}

/**
 * 按本地音频文件扩展名推断音质档位（供播放页兜底与本地曲目直播使用）。
 */
export const inferLocalFileQuality = (filePath?: string | null): 'flac24bit' | 'flac' | 'local' => {
  const cleaned = (filePath ?? '').trim().split(/[?#]/)[0].toLowerCase()
  if (/\.(wav|dsf|dff|aiff|aif)$/.test(cleaned)) return 'flac24bit'
  if (/\.(flac|ape|alac)$/.test(cleaned)) return 'flac'
  return 'local'
}

/**
 * 将实际拉取的音质档位映射为大屏音质徽标：
 * - Hi-Res / flac24bit / master / atmos → Hi-Res（香槟金）
 * - flac / ape（无损） → SQ（苹果蓝）
 * - 320k（高清） → HQ（青碧）
 * - 128k（标准流畅） → 128K（磨砂银灰，默认 128k 与降档场景也清晰可见）
 * - local（本地音频） → 本地（磨砂银灰）
 * - 未知 / 空值 → null
 */
export const resolveTVQualityBadge = (
  actualQuality?: string | null,
  fallbackQuality?: string | null,
): TVQualityBadge | null => {
  const raw = ((actualQuality ?? '').trim() || (fallbackQuality ?? '').trim()).toLowerCase()
  if (!raw) return null
  if (raw === 'flac24bit' || raw === 'hires' || raw === 'master' || raw === 'atmos' || raw === 'atmos_plus') {
    return { code: 'HR', label: 'Hi-Res', tone: 'gold' }
  }
  if (raw === 'flac' || raw === 'ape') {
    return { code: 'SQ', label: 'SQ', tone: 'blue' }
  }
  if (raw === '320k') {
    return { code: 'HQ', label: 'HQ', tone: 'cyan' }
  }
  if (raw === '128k') {
    return { code: 'SD', label: '128K', tone: 'neutral' }
  }
  if (raw === 'local') {
    return { code: 'LOCAL', label: '本地', tone: 'neutral' }
  }
  return null
}

export const MAX_TV_RECENT_PLAYS = 60

export interface TVRecentPlayLike {
  id: string
  name?: string | null
  source?: string | null
}

/**
 * 规范化并置顶追加「最近播放」记录：
 * - 按 `source__id` 去重（同曲重新播放时置顶，保留最新完整对象）；
 * - 自动过滤缺少 id/name 的无效项并截断至上限（默认 60 首）。
 */
export const mergeTVRecentPlay = <T extends TVRecentPlayLike>(
  existing: readonly T[],
  incoming: T,
  maxItems = MAX_TV_RECENT_PLAYS,
): T[] => {
  const id = (incoming?.id ?? '').trim()
  const name = (incoming?.name ?? '').trim()
  if (!id || !name) return [...existing]
  const incomingKey = `${incoming.source ?? ''}__${id}`
  const deduped = existing.filter(item => {
    if (!item?.id) return false
    return `${item.source ?? ''}__${item.id}` !== incomingKey
  })
  return [incoming, ...deduped].slice(0, Math.max(1, maxItems))
}

export const removeTVRecentPlay = <T extends TVRecentPlayLike>(
  existing: readonly T[],
  targetId: string,
  targetSource?: string | null,
): T[] => {
  const id = targetId.trim()
  if (!id) return [...existing]
  const targetKey = targetSource != null ? `${targetSource}__${id}` : null
  return existing.filter(item => {
    if (!item?.id) return false
    if (targetKey != null) return `${item.source ?? ''}__${item.id}` !== targetKey
    return item.id !== id
  })
}

export const normalizeTVRecentPlays = <T extends TVRecentPlayLike>(
  raw: unknown,
  maxItems = MAX_TV_RECENT_PLAYS,
): T[] => {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as T
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : ''
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : ''
    if (!id || !name) continue
    const key = `${candidate.source ?? ''}__${id}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(candidate)
    if (out.length >= Math.max(1, maxItems)) break
  }
  return out
}
