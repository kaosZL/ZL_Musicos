/**
 * TV 冷启动轻量内存预热缓存（消除首页首帧重复读库与盲发 'kw' 网络请求）。
 *
 * 在 app.ts 启动批量预热阶段同步写入 `tv_board_source`，Home / History 首渲染即可同步命中，
 * 避免挂载后先以默认 'kw' 发一轮请求、几毫秒后读库返回再丢弃并二次重绘。
 */

let boardSourceCached: LX.OnlineSource | null | undefined

const VALID_BOARD_SOURCES = new Set<string>(['kw', 'kg', 'tx', 'wy', 'mg'])

export const hydrateTVBoardSource = (raw: unknown) => {
  if (typeof raw === 'string' && VALID_BOARD_SOURCES.has(raw)) {
    boardSourceCached = raw as LX.OnlineSource
  } else {
    boardSourceCached = null
  }
}

export const getCachedTVBoardSource = (): LX.OnlineSource | null | undefined => boardSourceCached

export const setCachedTVBoardSource = (source: LX.OnlineSource) => {
  boardSourceCached = source
}
