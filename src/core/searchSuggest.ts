import { httpFetch } from '@/utils/request'
import {
  parseKwHotSearch,
  parseKwTipSearch,
  parseTxHotSearch,
  parseTxTipSearch,
} from './searchSuggestLogic'

/**
 * TV 搜索联网热搜与实时联想服务（v1.9.27）：
 * - 热门搜索：会话级缓存，优先 KW 实时热搜 → 失败降级 TX → 静默回退本地默认词
 * - 输入联想：有界内存缓存（最多 60 条），优先 KW（首字母/全拼联想最干净）→ 失败降级 TX → 静默回退本地词库
 */

const TIP_CACHE_MAX = 60
const tipCache = new Map<string, string[]>()
let hotSearchCache: string[] | null = null
let hotSearchInflight: Promise<string[]> | null = null
let activeTipCancel: (() => void) | null = null
let tipReqSeq = 0

export const cancelOnlineTipSearch = () => {
  tipReqSeq += 1
  if (activeTipCancel) {
    const cancel = activeTipCancel
    activeTipCancel = null
    cancel()
  }
}

const rememberTipCache = (key: string, list: string[]) => {
  if (tipCache.has(key)) tipCache.delete(key)
  tipCache.set(key, list)
  if (tipCache.size > TIP_CACHE_MAX) {
    const oldestKey = tipCache.keys().next().value
    if (oldestKey !== undefined) tipCache.delete(oldestKey)
  }
}

const fetchKwHotSearch = async(): Promise<string[]> => {
  const resp = await httpFetch(
    'http://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
    {
      method: 'get',
      timeout: 5000,
      headers: {
        'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)',
      },
    },
  ).promise
  return resp.statusCode === 200 ? parseKwHotSearch(resp.body, 8) : []
}

const fetchTxHotSearch = async(): Promise<string[]> => {
  const resp = await httpFetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'post',
    timeout: 5000,
    headers: {
      Referer: 'https://y.qq.com/portal/player.html',
    },
    body: {
      comm: {
        ct: '19',
        cv: '1803',
        guid: '0',
        patch: '118',
        uin: '0',
      },
      hotkey: {
        method: 'GetHotkeyForQQMusicPC',
        module: 'tencent_musicsoso_hotkey.HotkeyService',
        param: {
          search_id: '',
          uin: 0,
        },
      },
    },
  }).promise
  return resp.statusCode === 200 ? parseTxHotSearch(resp.body, 8) : []
}

export const getCachedOnlineHotSearch = (): string[] => hotSearchCache ?? []

export const getOnlineHotSearch = async(): Promise<string[]> => {
  if (hotSearchCache) return hotSearchCache
  if (hotSearchInflight) return hotSearchInflight

  const task = (async() => {
    try {
      const kwList = await fetchKwHotSearch()
      if (kwList.length > 0) {
        hotSearchCache = kwList
        return kwList
      }
    } catch { /* 降级尝试 TX */ }

    try {
      const txList = await fetchTxHotSearch()
      if (txList.length > 0) {
        hotSearchCache = txList
        return txList
      }
    } catch { /* 静默回退本地默认热词 */ }

    return []
  })().finally(() => {
    hotSearchInflight = null
  })

  hotSearchInflight = task
  return task
}

const fetchKwTipSearch = (keyword: string) => {
  const req = httpFetch(
    `https://tips.kuwo.cn/t.s?corp=kuwo&newver=3&p2p=1&notrace=0&c=mbox&w=${encodeURIComponent(keyword)}&encoding=utf8&rformat=json`,
    {
      method: 'get',
      timeout: 4000,
      headers: {
        Referer: 'http://www.kuwo.cn/',
      },
    },
  )
  return {
    cancel: () => { req.cancelHttp() },
    promise: req.promise.then(resp => (resp.statusCode === 200 ? parseKwTipSearch(resp.body, 8) : [])),
  }
}

const fetchTxTipSearch = (keyword: string) => {
  const req = httpFetch(
    `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?is_xml=0&format=json&key=${encodeURIComponent(keyword)}&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0`,
    {
      method: 'get',
      timeout: 4000,
      headers: {
        Referer: 'https://y.qq.com/portal/player.html',
      },
    },
  )
  return {
    cancel: () => { req.cancelHttp() },
    promise: req.promise.then(resp => (resp.statusCode === 200 ? parseTxTipSearch(resp.body, 8) : [])),
  }
}

export const getCachedOnlineTipSearch = (keyword: string): string[] | null => {
  const key = keyword.trim().toLowerCase()
  if (!key) return []
  return tipCache.get(key) ?? null
}

export const getOnlineTipSearch = async(keyword: string): Promise<string[]> => {
  const trimmed = keyword.trim()
  if (!trimmed) {
    cancelOnlineTipSearch()
    return []
  }
  const cacheKey = trimmed.toLowerCase()
  const cached = tipCache.get(cacheKey)
  if (cached) {
    cancelOnlineTipSearch()
    return cached
  }

  cancelOnlineTipSearch()
  const reqSeq = tipReqSeq

  try {
    const kwReq = fetchKwTipSearch(trimmed)
    activeTipCancel = kwReq.cancel
    const kwTips = await kwReq.promise
    if (reqSeq !== tipReqSeq) return []
    activeTipCancel = null
    if (kwTips.length > 0) {
      rememberTipCache(cacheKey, kwTips)
      return kwTips
    }
  } catch {
    if (reqSeq !== tipReqSeq) return []
    activeTipCancel = null
    /* 降级尝试 TX */
  }

  try {
    const txReq = fetchTxTipSearch(trimmed)
    activeTipCancel = txReq.cancel
    const txTips = await txReq.promise
    if (reqSeq !== tipReqSeq) return []
    activeTipCancel = null
    if (txTips.length > 0) {
      rememberTipCache(cacheKey, txTips)
      return txTips
    }
  } catch {
    if (reqSeq === tipReqSeq) activeTipCancel = null
    /* 静默回退本地词库 */
  }

  return []
}
