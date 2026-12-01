/**
 * 外部歌单链接解析纯逻辑（零 React Native 依赖，供 songlistImport.ts 与单测共用）。
 *
 * 历史坑（2026-12-01 实机复现，Issue #23 根因）：
 * React Native 0.73 内置的 URL polyfill（Libraries/Blob/URL.js）未实现 `.hostname` getter，
 * 调用 `new URL(url).hostname` 会直接抛 `Error: URL.hostname is not implemented`；
 * 原代码 `catch { return null }` 把所有平台的歌单链接全部静默判为无效，导致真机端
 * 网易云 / QQ / 酷狗 / 酷我 / 咪咕 链接导入全部失败。
 * 这里改用纯正则提取主机名与歌单 ID，彻底摆脱 RN URL polyfill 缺陷。
 */

export type SonglistOnlineSource = 'wy' | 'tx' | 'kg' | 'kw' | 'mg'

/** 匹配分享文本中的 http/https URL，排除中英文括弧和句末标点 */
export const IMPORT_URL_RXP = /https?:\/\/[^\s"'<>()（）【】[\]，,。；;！!]+/gi

const SOURCE_HOST_RULES: Array<{ source: SonglistOnlineSource, host: RegExp }> = [
  { source: 'wy', host: /(^|\.)music\.163\.com$|(^|\.)163cn\.(?:tv|link)$|(^|\.)music\.126\.net$/ },
  { source: 'tx', host: /(^|\.)y\.qq\.com$/ },
  { source: 'kg', host: /(^|\.)kugou\.com$/ },
  { source: 'kw', host: /(^|\.)kuwo\.cn$/ },
  { source: 'mg', host: /(^|\.)music\.migu\.cn$|(^|\.)migu\.cn$/ },
]

/** 从单行文本中提取所有 URL（兼容手机 App 一键复制的带文案分享链接） */
export const extractUrlsFromLine = (line: string): string[] => {
  const matched = line.match(IMPORT_URL_RXP)
  return matched ? [...matched] : []
}

/** 不依赖 `new URL().hostname`，兼容 React Native 0.73 的纯正则主机名提取 */
export const extractHostnameFromUrl = (rawUrl: string): string => {
  if (typeof rawUrl !== 'string') return ''
  const match = /^https?:\/\/([^/?#]+)/i.exec(rawUrl.trim())
  if (!match) return ''
  const authority = match[1].replace(/^[^@]*@/, '')
  return authority.replace(/:\d+$/, '').toLowerCase()
}

export const resolveSonglistSourceFromUrl = (url: string): SonglistOnlineSource | null => {
  const host = extractHostnameFromUrl(url)
  if (!host) return null
  for (const rule of SOURCE_HOST_RULES) {
    if (rule.host.test(host)) return rule.source
  }
  return null
}

/** 这一行里只要包含已识别的五大平台歌单链接，周围文案（如「分享xxx的歌单 (@QQ音乐)」）就不是歌名 */
export const isPlatformShareLine = (urls: string[]): boolean => {
  return urls.some(url => resolveSonglistSourceFromUrl(url) !== null)
}

/** 从主流音乐平台歌单分享链接中提取数字歌单 ID */
export const extractSonglistIdFromUrl = (url: string): string => {
  const byQuery = /[?&](?:id|disstid|tid|playlistId|pid)=(\d+)/.exec(url)
  if (byQuery) return byQuery[1]
  const byPath = /\/(?:playlist|playsquare|playlist_detail|songlist|special|toplist|plist\/list)\/(\d+)/.exec(url)
  if (byPath) return byPath[1]
  const byHtml = /\/(\d+)\.html/.exec(url)
  if (byHtml) return byHtml[1]
  return ''
}

/**
 * 构造链接直拉失败后的 ID 兜底候选列表：
 * 酷狗 SDK 把纯数字视为「酷狗码」，`id_<数字>` 才走官方歌单详情接口，
 * 因此酷狗官方歌单链接（special/single 或 plist/list）需优先尝试 `id_<id>`。
 */
export const buildFallbackImportIds = (source: SonglistOnlineSource, url: string): string[] => {
  const id = extractSonglistIdFromUrl(url)
  if (!id) return []
  if (source === 'kg' && /^\d+$/.test(id)) {
    const isOfficialSpecial = /\/(?:special\/single|plist\/list)\//i.test(url)
    return isOfficialSpecial ? [`id_${id}`, id] : [id, `id_${id}`]
  }
  return [id]
}
