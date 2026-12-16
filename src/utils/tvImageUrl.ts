/**
 * TV 端封面图 URL 按需降采样工具（零 React Native 依赖，有单测）。
 *
 * 解决电视小内存（1.5~2GB）痛点：
 * - WY 原图常达 1000×1000~3000×3000（单张 ARGB_8888 解压 4~36 MB），
 *   通过 CDN 缩图参数按槽位尺寸请求（列表 300px / 迷你头像 150px / 播放页封面 600px / 氛围模糊底 160px），
 *   配合 Android Image `resizeMethod="resize"` 可砍掉 60%~85% 图片内存与解码 CPU 开销。
 */

const SIGNED_QUERY_RE = /[?&](sign|token|auth_key|vkey|signature|expires)=/i

export const optimizeTVCoverUrl = (rawUrl?: string | null, preferredSize = 300): string | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  const url = rawUrl.trim()
  if (!url) return null
  if (!/^https?:\/\//i.test(url)) return url

  const size = Math.max(80, Math.min(1000, Math.round(preferredSize)))

  // WY 网易云 CDN（*.music.126.net）：追加或缩小 ?param=WxH
  if (/^https?:\/\/[^/]*\.music\.126\.net\//i.test(url)) {
    const paramMatch = /([?&])param=(\d+)y(\d+)/i.exec(url)
    if (paramMatch) {
      const curW = parseInt(paramMatch[2], 10) || 0
      if (curW > size) {
        return url.replace(/([?&])param=\d+y\d+/i, `$1param=${size}y${size}`)
      }
      return url
    }
    if (!url.includes('?')) {
      return `${url}?param=${size}y${size}`
    }
    if (!SIGNED_QUERY_RE.test(url)) {
      return `${url}&param=${size}y${size}`
    }
    return url
  }

  // TX 企鹅 CDN（y.gtimg.cn / y.qq.com）：仅在标准 T001/T002 尺寸段缩档（150 / 300 / 500）
  if (/^https?:\/\/[^/]*(?:y\.gtimg\.cn|y\.qq\.com)\//i.test(url)) {
    const txSize = size <= 180 ? 150 : size <= 360 ? 300 : 500
    return url.replace(/(T00[12]R)(?:300x300|500x500|800x800)/i, (full, prefix: string) => {
      const curMatch = /(\d+)x\d+$/i.exec(full)
      const cur = curMatch ? parseInt(curMatch[1], 10) : 500
      return cur > txSize ? `${prefix}${txSize}x${txSize}` : full
    })
  }

  // KG 酷狗 CDN（*.kugou.com）：{size} 或 /400/ /480/ 缩档（150 / 240 / 400）
  if (/^https?:\/\/[^/]*\.kugou\.com\//i.test(url)) {
    const kgSize = size <= 180 ? 150 : size <= 300 ? 240 : 400
    if (url.includes('{size}')) {
      return url.replace(/\{size\}/g, String(kgSize))
    }
    return url.replace(/\/(400|480|720)\//, (full, curStr: string) => {
      const cur = parseInt(curStr, 10)
      return cur > kgSize ? `/${kgSize}/` : full
    })
  }

  // KW 酷我 CDN（*.kuwo.cn）：/albumcover/500/ 或 /starheads/500/ 缩档（120 / 300 / 500）
  if (/^https?:\/\/[^/]*\.kuwo\.cn\//i.test(url)) {
    const kwSize = size <= 180 ? 120 : size <= 360 ? 300 : 500
    return url.replace(/\/(albumcover|starheads)\/(500|700)\//i, (full, kind: string, curStr: string) => {
      const cur = parseInt(curStr, 10)
      return cur > kwSize ? `/${kind}/${kwSize}/` : full
    })
  }

  return url
}
