/**
 * 借鉴 Coda / Apple Music 的动态流光背景调色引擎（纯逻辑，零 React Native 依赖，有单测）。
 *
 * 从原生 getDominantColor 提取的封面主色出发，在 HSL 空间派生 4 组和谐光球色（主光 / 邻近光 / 互补点缀光 / 氛围底光）：
 * - 深色模式：电影感高饱和深邃流光，与白字歌词保持极高对比度；
 * - 浅色模式：通透柔彩水彩流光，保持浅白画布上的黑字歌词清晰锐利。
 */

export interface AuroraPalette {
  baseBg: string
  /** 流畅模式纯色氛围底：保留封面主色倾向，仅需单层不透明绘制，免去全屏半透明光球过绘 */
  smoothBg: string
  orb1: string
  orb2: string
  orb3: string
  orb4: string
  lyricGlow: string
  orbOpacityScale: number
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

export const parseHexColor = (hex?: string | null): { r: number, g: number, b: number } | null => {
  if (typeof hex !== 'string') return null
  const clean = hex.trim().replace(/^#/, '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null
  const n = parseInt(clean, 16)
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  }
}

export const rgbToHsl = (r: number, g: number, b: number): { h: number, s: number, l: number } => {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return { h: (h * 60) % 360, s, l }
}

const hueToRgb = (p: number, q: number, tInput: number) => {
  let t = tInput
  if (t < 0) t += 1
  if (t > 1) t -= 1
  if (t < 1 / 6) return p + (q - p) * 6 * t
  if (t < 1 / 2) return q
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
  return p
}

export const hslToHex = (hDeg: number, sRaw: number, lRaw: number): string => {
  const h = (((hDeg % 360) + 360) % 360) / 360
  const s = clamp(sRaw, 0, 1)
  const l = clamp(lRaw, 0, 1)
  let r: number
  let g: number
  let b: number
  if (s === 0) {
    r = l; g = l; b = l
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    r = hueToRgb(p, q, h + 1 / 3)
    g = hueToRgb(p, q, h)
    b = hueToRgb(p, q, h - 1 / 3)
  }
  const toHex = (v: number) => Math.round(clamp(v * 255, 0, 255)).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

const hexToRgba = (hex: string, alpha: number) => {
  const rgb = parseHexColor(hex)
  if (!rgb) return `rgba(138,173,255,${alpha})`
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`
}

export const buildAuroraPalette = (dominantHex?: string | null, isLight = false): AuroraPalette => {
  const parsed = parseHexColor(dominantHex)
  // 无封面主色时给一组蓝紫青氛围流光作为默认签名色
  const hsl = parsed ? rgbToHsl(parsed.r, parsed.g, parsed.b) : { h: 222, s: 0.65, l: 0.45 }
  const isNeutral = hsl.s < 0.09
  const baseHue = isNeutral ? 222 : hsl.h
  const baseSat = isNeutral ? 0.45 : clamp(hsl.s * 1.18, 0.44, 0.88)

  if (isLight) {
    const orb1 = hslToHex(baseHue, clamp(baseSat * 0.82, 0.38, 0.78), 0.72)
    const orb2 = hslToHex(baseHue + 36, clamp(baseSat * 0.78, 0.35, 0.74), 0.75)
    const orb3 = hslToHex(baseHue - 42, clamp(baseSat * 0.72, 0.34, 0.72), 0.78)
    const orb4 = hslToHex(baseHue + 135, clamp(baseSat * 0.56, 0.28, 0.62), 0.80)
    return {
      baseBg: '#F2F4F8',
      smoothBg: parsed ? hslToHex(baseHue, clamp(baseSat * 0.28, 0.08, 0.24), 0.94) : '#F2F4F8',
      orb1,
      orb2,
      orb3,
      orb4,
      lyricGlow: hexToRgba(hslToHex(baseHue, clamp(baseSat, 0.5, 0.85), 0.46), 0.24),
      orbOpacityScale: 0.62,
    }
  }

  const orb1 = hslToHex(baseHue, baseSat, 0.52)
  const orb2 = hslToHex(baseHue + 38, clamp(baseSat * 0.94, 0.42, 0.86), 0.46)
  const orb3 = hslToHex(baseHue - 44, clamp(baseSat * 0.88, 0.40, 0.84), 0.50)
  const orb4 = hslToHex(baseHue + 148, clamp(baseSat * 0.72, 0.34, 0.72), 0.36)
  return {
    baseBg: '#070911',
    smoothBg: parsed ? hslToHex(baseHue, clamp(baseSat * 0.44, 0.16, 0.38), 0.09) : '#0B1020',
    orb1,
    orb2,
    orb3,
    orb4,
    lyricGlow: hexToRgba(orb1, 0.58),
    orbOpacityScale: 1,
  }
}
