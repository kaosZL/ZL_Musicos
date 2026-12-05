/**
 * 更新包下载的镜像候选链（从 update.ts 抽出的纯逻辑，便于单测）。
 * 输入清单给的 URL（可能已带镜像前缀），产出依次尝试的下载候选：
 * 原始 URL → GitHub 原链 → 各镜像前缀。
 */

export const GITHUB_DOWNLOAD_MIRRORS = ['https://ghfast.top/', 'https://gh-proxy.com/']

/** 正式 APK 体积均在 15MB+；低于 1MB 必为镜像站报错 HTML 页或半截坏包 */
export const MIN_VALID_APK_BYTES = 1024 * 1024

export const buildDownloadCandidates = (url: string, mirrors: string[] = GITHUB_DOWNLOAD_MIRRORS): string[] => {
  const candidates = [url]
  const ghIdx = url.indexOf('https://github.com/')
  if (ghIdx > 0) {
    // 清单 URL 已带镜像前缀：补 GitHub 原链与其他镜像前缀
    const origin = url.slice(ghIdx)
    candidates.push(origin)
    for (const mirror of mirrors) candidates.push(mirror + origin)
  } else if (ghIdx === 0) {
    for (const mirror of mirrors) candidates.push(mirror + url)
  }
  return [...new Set(candidates)]
}

/** 校验 RNFS.downloadFile 落盘结果：RNFS 对 HTTP 403/404/502 不会 reject，必须显式校验状态码与体积 */
export const validateDownloadedApk = (
  statusCode: number,
  bytesWritten: number,
  expectedSize = 0,
): { ok: true } | { ok: false, reason: string } => {
  if (statusCode !== 200) return { ok: false, reason: `DOWNLOAD_HTTP_${statusCode}` }
  if (!Number.isFinite(bytesWritten) || bytesWritten < MIN_VALID_APK_BYTES) {
    return { ok: false, reason: `DOWNLOAD_TOO_SMALL_${bytesWritten}` }
  }
  if (expectedSize > 0 && bytesWritten < Math.floor(expectedSize * 0.9)) {
    return { ok: false, reason: `DOWNLOAD_TRUNCATED_${bytesWritten}` }
  }
  return { ok: true }
}

export const UPDATE_SUMMARY_FALLBACK = '优化播放与交互体验，修复已知问题'
export const GITHUB_PROJECT_URL = 'https://github.com/kaosZL/ZL_Musicos'
export const GITHUB_RELEASES_URL = 'https://github.com/kaosZL/ZL_Musicos/releases'

const STOP_SECTION_RE = /^(?:安装包|下载说明|选包|安装说明|详细说明|校验|checksums?|sha256|assets?)/i
const NOISE_HEADING_RE = /^(?:(?:zl[-\s]?music(?:os)?(?:\s*tv)?)\s*v?\d+(?:\.\d+){1,3}|主要更新|更新内容|更新日志|本次更新|版本说明|changelog|what'?s\s+new|release\s+notes)$/i

/** 解析更新弹窗右侧二维码目标链接：优先直达对应版本 Release 页，异常时回退项目 Releases 列表 */
export const resolveTVUpdateQrUrl = (releaseUrl?: string | null): string => {
  const trimmed = (releaseUrl ?? '').trim()
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed
  return GITHUB_RELEASES_URL
}

const stripInlineMarkdown = (raw: string): string => {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 将 GitHub Release / tv-version.json 的 Markdown 更新说明提炼为适合电视大屏弹窗阅读的精简要点：
 * - 自动过滤安装包表格、分隔线与空泛版本标题，避免电视弹窗出现原始 Markdown 符号；
 * - 总字数超限时按条均分字数预算，避免第 1 条过长把第 2~6 条整条挤掉；
 * - 无有效内容（如旧清单只含版本号标题）时优雅回退默认提示。
 */
export const formatTVUpdateSummary = (
  body?: string | null,
  options?: { maxLines?: number, maxChars?: number },
): string => {
  const maxLines = options?.maxLines ?? 6
  const maxChars = options?.maxChars ?? 360
  const normalized = (body ?? '').replace(/\r\n/g, '\n').trim()
  if (!normalized) return UPDATE_SUMMARY_FALLBACK

  const lines: string[] = []
  for (const rawLine of normalized.split('\n')) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    if (/^[-*_]{3,}$/.test(trimmed)) continue
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) continue
    if (/^<!--.*-->$/.test(trimmed)) continue

    if (/^#{1,6}\s+/.test(trimmed)) {
      const heading = stripInlineMarkdown(trimmed.replace(/^#{1,6}\s+/, ''))
      if (!heading) continue
      if (STOP_SECTION_RE.test(heading)) break
      if (NOISE_HEADING_RE.test(heading)) continue
      lines.push(heading)
    } else {
      const noQuote = trimmed.replace(/^>\s*/, '')
      const isBullet = /^[-*+•]\s+/.test(noQuote) || /^\d+[.、)]\s+/.test(noQuote)
      const content = stripInlineMarkdown(
        noQuote.replace(/^[-*+•]\s+/, '').replace(/^\d+[.、)]\s+/, ''),
      )
      if (!content) continue
      if (STOP_SECTION_RE.test(content)) break
      if (NOISE_HEADING_RE.test(content)) continue
      lines.push(isBullet ? `• ${content}` : content)
    }

    if (lines.length >= maxLines) break
  }

  if (!lines.length) return UPDATE_SUMMARY_FALLBACK
  const joined = lines.join('\n')
  if (joined.length <= maxChars) return joined

  // 按条公平分配预算：优先保留每一条更新要点（而非第 1 条占满预算导致后续条目全部消失）
  const newlineBudget = Math.max(0, lines.length - 1)
  const usableBudget = Math.max(lines.length * 16, maxChars - newlineBudget)
  let remainingBudget = usableBudget
  const fitted: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const slotsLeft = lines.length - i
    const fairShare = Math.max(16, Math.floor(remainingBudget / slotsLeft))
    if (line.length <= fairShare) {
      fitted.push(line)
      remainingBudget -= line.length
    } else {
      const clipped = `${line.slice(0, Math.max(1, fairShare - 1)).trimEnd()}…`
      fitted.push(clipped)
      remainingBudget -= clipped.length
    }
  }
  const balanced = fitted.join('\n')
  if (balanced.length > maxChars) {
    return `${balanced.slice(0, maxChars - 1).trimEnd()}…`
  }
  return balanced
}

const formatUpdateBytes = (size?: number): string => {
  if (!size || size <= 0) return ''
  if (size > 1024 * 1024) return `${Math.round(size / 1024 / 1024 * 10) / 10} MB`
  if (size > 1024) return `${Math.round(size / 1024 * 10) / 10} KB`
  return `${size} B`
}

/** 构造统一的「发现新版本」弹窗正文（供冷启动自动检查与设置页手动检查共用） */
export const buildTVUpdateDialogMessage = (params: {
  currentVersion: string
  version: string
  sizeBytes?: number
  body?: string | null
  fromSettings?: boolean
  withQrHint?: boolean
}): string => {
  const sizeText = formatUpdateBytes(params.sizeBytes)
  const metaLine = `当前 v${params.currentVersion} → 最新 v${params.version}${sizeText ? ` · ${sizeText}` : ''}`
  const summary = formatTVUpdateSummary(params.body)
  const qrTip = params.withQrHint === false
    ? ''
    : '\n\n手机扫码可直达 GitHub Releases 查看完整更新说明与项目主页。'
  const actionTip = params.fromSettings
    ? '点击「去更新」将立即开始下载安装包。'
    : '点击「去更新」将前往设置页并立即开始下载。'
  return `${metaLine}\n\n更新内容：\n${summary}${qrTip}\n${actionTip}`
}

/** 冷启动自动检查更新忽略判断：若用户已显式点击「忽略」该版本，则不再自动打扰（手动点检查更新不受限制） */
export const shouldShowAutoUpdatePrompt = (version: string, ignoredVersion?: string | null): boolean => {
  const target = version.trim()
  const ignored = (ignoredVersion ?? '').trim()
  return Boolean(target) && target !== ignored
}
