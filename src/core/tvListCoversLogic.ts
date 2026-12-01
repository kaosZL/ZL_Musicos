/**
 * 歌单封面解析纯逻辑（零 React Native 依赖，供 tvListCovers.ts 与单测共用）。
 */

export const normalizeCoverUrl = (url?: string | null): string => {
  if (typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('//')) return `https:${trimmed}`
  // 与 boardCoverParser.ts 及 network_security_config.xml 保持一致：保留 http:// 避免仅支持明文的封面域名 TLS 失败
  return /^https?:\/\//i.test(trimmed) ? trimmed : ''
}

/**
 * 按优先级解析歌单展示封面：
 * 1) 收藏/记录的专属歌单封面；
 * 2) 歌单内第一首自带有效封面图的歌曲（不局限于第 0 首，防止第 0 首无图显示默认图标）。
 */
export const resolvePlaylistCover = (
  savedCover: string | null | undefined,
  musics: ReadonlyArray<{ meta?: { picUrl?: string | null }, pic?: string | null }>,
): string => {
  const explicit = normalizeCoverUrl(savedCover)
  if (explicit) return explicit
  for (const item of musics) {
    const pic = normalizeCoverUrl(item?.meta?.picUrl ?? item?.pic)
    if (pic) return pic
  }
  return ''
}
