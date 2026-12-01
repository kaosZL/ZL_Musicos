/**
 * 逐字歌词（Karaoke）解析与平滑合成引擎（纯逻辑，零 React Native 依赖，有单测）。
 *
 * 能力覆盖：
 * 1. 原生逐字歌词（WY YRC / KG KRC / KW LRCX → LX Music lxlrc 格式 `[mm:ss.ms]<offsetMs,durationMs>字`）
 *    精确到每个字/音节的起止毫秒，兼容酷我小数时间戳与 WY/KG 未补零毫秒格式；
 * 2. 仅有普通逐行 LRC 的歌曲（TX / MG / 本地等）：按汉字单字与完整英文单词切分，
 *    依据行时长与自然语速上限合成流畅的逐字扫光节奏，避免长间奏拖慢成龟速。
 */

export interface LyricWordToken {
  text: string
  /** 相对当前行起始时间的偏移（ms） */
  startMs: number
  /** 本字/词持续时长（ms） */
  durationMs: number
}

export interface ParsedWordLine {
  /** 与 lrc-file-parser 完全一致的未偏移毫秒时间戳（直读小数位为 ms） */
  timeMs: number
  /** 标准 LRC 百分秒/十分秒解释的备选毫秒时间戳，用于兼容标准 LRC 与未补零毫秒格式 */
  altTimeMs: number
  text: string
  tokens: LyricWordToken[]
}

const LINE_TIME_TAG_RE = /\[(\d{1,3}):(\d{1,2})(?:\.(\d{1,4}))?\]/g
const OFFSET_TAG_RE = /^\[offset:\s*(-?\d+)\s*\]$/i
// 兼容整数与小数毫秒（酷我 kw/util.js 会输出 <120.5,250.5>），以及 3 段 <start,dur,0> 格式
const WORD_TAG_RE = /<(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,-?\d+(?:\.\d+)?)?>/g

/**
 * 与 lrc-file-parser 完全一致的毫秒解析（wy/kg/mg 输出 `${m}:${s}.${ms % 1000}` 不补零，
 * lrc-file-parser 直接 `parseInt(frac, 10)` 当毫秒，不乘 10/100）
 */
const parseLiteralMsTag = (minStr: string, secStr: string, fracStr?: string): number => {
  const mins = parseInt(minStr, 10) || 0
  const secs = parseInt(secStr, 10) || 0
  const ms = fracStr ? (parseInt(fracStr.slice(0, 3), 10) || 0) : 0
  return mins * 60_000 + secs * 1000 + ms
}

/** 标准 LRC 小数秒解析（`.5` = 500ms, `.50` = 500ms, `.500` = 500ms） */
const parseFractionalSecTag = (minStr: string, secStr: string, fracStr?: string): number => {
  const mins = parseInt(minStr, 10) || 0
  const secs = parseInt(secStr, 10) || 0
  let ms = 0
  if (fracStr) {
    if (fracStr.length === 1) ms = parseInt(fracStr, 10) * 100
    else if (fracStr.length === 2) ms = parseInt(fracStr, 10) * 10
    else ms = parseInt(fracStr.slice(0, 3), 10)
  }
  return mins * 60_000 + secs * 1000 + ms
}

/** 将歌词文本切分为「汉字单字 + 完整英文/数字词（连带尾随空格）」，确保英文不在单词中间折行 */
export const tokenizeLyricText = (text: string): string[] => {
  const clean = text.trim()
  if (!clean) return []
  const tokens: string[] = []
  const re = /[A-Za-z0-9''-]+(?:\s+)?|\s+|./gu
  let match: RegExpExecArray | null
  while ((match = re.exec(clean)) !== null) {
    const part = match[0]
    if (!part) continue
    // 合并孤立空白到前一个 token 避免单独占位
    if (/^\s+$/.test(part)) {
      if (tokens.length) tokens[tokens.length - 1] += part
      continue
    }
    tokens.push(part)
  }
  return tokens
}

const tokenWeight = (token: string): number => {
  const trimmed = token.trim()
  if (!trimmed) return 0.25
  if (/^[.,!?;:，。！？；：、…~—\-()（）《》"']+$/.test(trimmed)) return 0.25
  if (/^[A-Za-z0-9''-]+$/.test(trimmed)) return Math.max(0.9, Math.min(2.6, trimmed.length * 0.34))
  return 1
}

/**
 * 解析 LX Music `lxlrc` 字符串为逐行逐字结构：
 * 注意：与 lrc-file-parser 保持一致，不把 `[offset:N]` 烘焙进 `timeMs`（lrc-file-parser 保持行时间原样，
 * 仅在播放时钟上叠 offset），确保两边行时间戳坐标系严格对齐。
 */
export const parseLxLyric = (lxlrc?: string | null): ParsedWordLine[] => {
  if (!lxlrc || typeof lxlrc !== 'string') return []
  const lines = lxlrc.replace(/\r/g, '').split('\n')
  const result: ParsedWordLine[] = []

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed || OFFSET_TAG_RE.test(trimmed)) continue

    LINE_TIME_TAG_RE.lastIndex = 0
    const lineTimes: Array<{ timeMs: number, altTimeMs: number }> = []
    let lastTagEnd = 0
    let tagMatch: RegExpExecArray | null
    while ((tagMatch = LINE_TIME_TAG_RE.exec(trimmed)) !== null) {
      if (tagMatch.index !== lastTagEnd) break
      lineTimes.push({
        timeMs: Math.max(0, parseLiteralMsTag(tagMatch[1], tagMatch[2], tagMatch[3])),
        altTimeMs: Math.max(0, parseFractionalSecTag(tagMatch[1], tagMatch[2], tagMatch[3])),
      })
      lastTagEnd = tagMatch.index + tagMatch[0].length
    }
    if (!lineTimes.length) continue

    const body = trimmed.slice(lastTagEnd)
    WORD_TAG_RE.lastIndex = 0
    const tagPositions: Array<{ index: number, end: number, startMs: number, durationMs: number }> = []
    let wMatch: RegExpExecArray | null
    while ((wMatch = WORD_TAG_RE.exec(body)) !== null) {
      const parsedStart = parseFloat(wMatch[1])
      const parsedDur = parseFloat(wMatch[2])
      tagPositions.push({
        index: wMatch.index,
        end: wMatch.index + wMatch[0].length,
        startMs: Number.isFinite(parsedStart) ? Math.max(0, Math.round(parsedStart)) : 0,
        durationMs: Number.isFinite(parsedDur) ? Math.max(30, Math.round(parsedDur)) : 120,
      })
    }
    if (!tagPositions.length) continue

    const tokens: LyricWordToken[] = []
    for (let i = 0; i < tagPositions.length; i++) {
      const cur = tagPositions[i]
      const nextIndex = i + 1 < tagPositions.length ? tagPositions[i + 1].index : body.length
      const segmentText = body.slice(cur.end, nextIndex)
      if (!segmentText) continue
      // 若某个时间戳段包了多个连续字符且非纯英文词，按字符均分时长保持逐字细腻感
      const subTokens = tokenizeLyricText(segmentText)
      if (subTokens.length <= 1) {
        tokens.push({
          text: segmentText,
          startMs: cur.startMs,
          durationMs: cur.durationMs,
        })
      } else {
        const weights = subTokens.map(tokenWeight)
        const totalW = weights.reduce((sum, w) => sum + w, 0) || subTokens.length
        let cursor = cur.startMs
        for (let k = 0; k < subTokens.length; k++) {
          const sliceDur = Math.max(30, Math.round((cur.durationMs * weights[k]) / totalW))
          tokens.push({
            text: subTokens[k],
            startMs: cursor,
            durationMs: sliceDur,
          })
          cursor += sliceDur
        }
      }
    }
    if (!tokens.length) continue
    const plainText = tokens.map(t => t.text).join('').trim()
    if (!plainText) continue

    for (const pair of lineTimes) {
      result.push({ timeMs: pair.timeMs, altTimeMs: pair.altTimeMs, text: plainText, tokens })
    }
  }

  return result.sort((a, b) => a.timeMs - b.timeMs)
}

/** 无原生逐字时间戳时，依据行时长与自然语速合成本行平滑逐字时间轴 */
export const synthesizeWordTokens = (text: string, lineDurationMs?: number): LyricWordToken[] => {
  const parts = tokenizeLyricText(text)
  if (!parts.length) return []
  const weights = parts.map(tokenWeight)
  const totalUnits = weights.reduce((sum, w) => sum + w, 0) || parts.length
  const naturalCapMs = Math.max(2400, Math.round(totalUnits * 420))
  const rawDur = typeof lineDurationMs === 'number' && Number.isFinite(lineDurationMs) && lineDurationMs > 400
    ? lineDurationMs * 0.92
    : naturalCapMs
  const effectiveDurationMs = Math.max(1200, Math.min(rawDur, naturalCapMs))

  const tokens: LyricWordToken[] = []
  let cursor = 0
  for (let i = 0; i < parts.length; i++) {
    const dur = Math.max(50, Math.round((effectiveDurationMs * weights[i]) / totalUnits))
    tokens.push({
      text: parts[i],
      startMs: cursor,
      durationMs: dur,
    })
    cursor += dur
  }
  return tokens
}

const normalizeForMatch = (s: string) => s.replace(/\s+/g, '').toLowerCase()

const minTimeDiff = (candidate: ParsedWordLine, lineTimeMs: number) => (
  Math.min(Math.abs(candidate.timeMs - lineTimeMs), Math.abs(candidate.altTimeMs - lineTimeMs))
)

/**
 * 为当前高亮歌词行解析逐字时间轴：
 * 优先匹配 lxlrc 原生时间戳（同时兼容 lrc-file-parser 字面毫秒与标准小数秒，
 * 优先「时间邻近 ±260ms 且文本吻合」，其次「纯时间邻近 ±160ms」）；
 * 找不到时无缝回退至节奏合成逐字时间轴。
 */
export const resolveLineWordTokens = (params: {
  parsedWordLines: readonly ParsedWordLine[]
  lineTimeMs: number
  nextLineTimeMs?: number
  text: string
}): { tokens: LyricWordToken[], isExact: boolean } => {
  const { parsedWordLines, lineTimeMs, nextLineTimeMs, text } = params
  const targetNorm = normalizeForMatch(text)
  if (parsedWordLines.length && Number.isFinite(lineTimeMs)) {
    let bestTextMatch: ParsedWordLine | null = null
    let bestTextDiff = Infinity
    let bestTimeMatch: ParsedWordLine | null = null
    let bestTimeDiff = Infinity

    for (const candidate of parsedWordLines) {
      const diff = minTimeDiff(candidate, lineTimeMs)
      if (diff <= 260 && normalizeForMatch(candidate.text) === targetNorm && diff < bestTextDiff) {
        bestTextMatch = candidate
        bestTextDiff = diff
      }
      if (diff <= 160 && diff < bestTimeDiff) {
        bestTimeMatch = candidate
        bestTimeDiff = diff
      }
    }

    const hit = bestTextMatch ?? bestTimeMatch
    if (hit?.tokens.length) {
      return { tokens: hit.tokens, isExact: true }
    }
  }

  const lineDur = typeof nextLineTimeMs === 'number' && nextLineTimeMs > lineTimeMs
    ? nextLineTimeMs - lineTimeMs
    : undefined
  return {
    tokens: synthesizeWordTokens(text, lineDur),
    isExact: false,
  }
}

/** 计算给定行内已播放毫秒下，每个字/词的扫光进度 [0..1] */
export const computeWordProgress = (
  tokens: readonly LyricWordToken[],
  elapsedLineMs: number,
): number[] => {
  return tokens.map(token => {
    if (elapsedLineMs <= token.startMs) return 0
    const end = token.startMs + Math.max(1, token.durationMs)
    if (elapsedLineMs >= end) return 1
    return (elapsedLineMs - token.startMs) / Math.max(1, token.durationMs)
  })
}
