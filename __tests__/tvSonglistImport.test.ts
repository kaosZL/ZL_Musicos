import { test, eq } from './harness'
import {
  extractHostnameFromUrl,
  extractSonglistIdFromUrl,
  resolveSonglistSourceFromUrl,
} from '../src/screens/TV/songlistImportLogic'

test('外部歌单链接解析：不依赖 RN 未实现的 URL.hostname，精准识别五平台域名与歌单 ID', () => {
  // Issue #23 / 实机复现链接：QQ 音乐 i2.y.qq.com 分享页
  const qqShare = 'https://i2.y.qq.com/n3/other/pages/details/playlist.html?id=2262380316&hosteuin='
  eq(extractHostnameFromUrl(qqShare), 'i2.y.qq.com')
  eq(resolveSonglistSourceFromUrl(qqShare), 'tx')
  eq(extractSonglistIdFromUrl(qqShare), '2262380316')

  // QQ 音乐常见变体：ryqq / playsquare / c6 短链 / disstid
  eq(resolveSonglistSourceFromUrl('https://c6.y.qq.com/base/fcgi-bin/u?__=abc123'), 'tx')
  eq(extractSonglistIdFromUrl('https://y.qq.com/n/ryqq/playlist/7217720898'), '7217720898')
  eq(extractSonglistIdFromUrl('https://y.qq.com/n/yqq/playsquare/7217720898.html'), '7217720898')
  eq(extractSonglistIdFromUrl('https://c.y.qq.com/qzone?disstid=987654321'), '987654321')

  // 网易云 / 酷狗 / 酷我 / 咪咕
  eq(resolveSonglistSourceFromUrl('https://music.163.com/#/playlist?id=19723756'), 'wy')
  eq(resolveSonglistSourceFromUrl('https://163cn.tv/abcXYZ'), 'wy')
  eq(resolveSonglistSourceFromUrl('https://t1.kugou.com/song.html?id=123'), 'kg')
  eq(resolveSonglistSourceFromUrl('https://m.kuwo.cn/h5app/playlist/3269923562'), 'kw')
  eq(extractSonglistIdFromUrl('https://m.kuwo.cn/h5app/playlist/3269923562'), '3269923562')
  eq(resolveSonglistSourceFromUrl('https://c.migu.cn/00abcd?ifrom=xxx'), 'mg')

  // 端口、大写协议与非法链接容错
  eq(extractHostnameFromUrl('HTTPS://Y.QQ.COM:443/n/ryqq/playlist/123'), 'y.qq.com')
  eq(resolveSonglistSourceFromUrl('HTTPS://Y.QQ.COM:443/n/ryqq/playlist/123'), 'tx')
  eq(resolveSonglistSourceFromUrl('https://example.com/playlist/123'), null)
  eq(resolveSonglistSourceFromUrl('not-a-url'), null)
})
