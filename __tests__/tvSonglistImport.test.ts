import { test, eq } from './harness'
import {
  buildFallbackImportIds,
  extractHostnameFromUrl,
  extractSonglistIdFromUrl,
  extractUrlsFromLine,
  isPlatformShareLine,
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

  // 网易云（含 163cn.tv / 163cn.link 新短链与路径型 /playlist/<id>）
  eq(resolveSonglistSourceFromUrl('https://music.163.com/#/playlist?id=19723756'), 'wy')
  eq(extractSonglistIdFromUrl('https://music.163.com/#/playlist?id=19723756'), '19723756')
  eq(resolveSonglistSourceFromUrl('https://y.music.163.com/m/playlist/24381616?userid=1'), 'wy')
  eq(extractSonglistIdFromUrl('https://y.music.163.com/m/playlist/24381616?userid=1'), '24381616')
  eq(resolveSonglistSourceFromUrl('https://163cn.tv/abcXYZ'), 'wy')
  eq(resolveSonglistSourceFromUrl('https://163cn.link/xyz123'), 'wy')

  // 酷狗（含 special/single、plist/list、t1 短链）
  eq(resolveSonglistSourceFromUrl('https://www.kugou.com/yy/special/single/3339907.html'), 'kg')
  eq(extractSonglistIdFromUrl('https://www.kugou.com/yy/special/single/3339907.html'), '3339907')
  eq(resolveSonglistSourceFromUrl('https://m.kugou.com/plist/list/3339907'), 'kg')
  eq(extractSonglistIdFromUrl('https://m.kugou.com/plist/list/3339907'), '3339907')
  eq(resolveSonglistSourceFromUrl('https://t1.kugou.com/song.html?id=123'), 'kg')

  // 酷我（含 playlist / playlist_detail / ?pid= / 波点）
  eq(resolveSonglistSourceFromUrl('https://m.kuwo.cn/h5app/playlist/3269923562'), 'kw')
  eq(extractSonglistIdFromUrl('https://m.kuwo.cn/h5app/playlist/3269923562'), '3269923562')
  eq(extractSonglistIdFromUrl('https://www.kuwo.cn/playlist_detail/3678442295'), '3678442295')
  eq(extractSonglistIdFromUrl('https://m.kuwo.cn/newh5/singles/songlist?pid=3678442295'), '3678442295')
  eq(resolveSonglistSourceFromUrl('https://h5app.kuwo.cn/m/bodian/collection.html?uid=1&playlistId=222&source=4'), 'kw')
  eq(extractSonglistIdFromUrl('https://h5app.kuwo.cn/m/bodian/collection.html?uid=1&playlistId=222&source=4'), '222')

  // 咪咕（含 v3 路径、v5 playlistId、h5 share id、c.migu.cn 短链）
  eq(resolveSonglistSourceFromUrl('https://music.migu.cn/v3/music/playlist/184187437?page=1'), 'mg')
  eq(extractSonglistIdFromUrl('https://music.migu.cn/v3/music/playlist/184187437?page=1'), '184187437')
  eq(resolveSonglistSourceFromUrl('https://music.migu.cn/v5/#/playlist?playlistId=221573417'), 'mg')
  eq(extractSonglistIdFromUrl('https://music.migu.cn/v5/#/playlist?playlistId=221573417'), '221573417')
  eq(extractSonglistIdFromUrl('https://h5.nf.migu.cn/app/v4/p/share/playlist/index.html?id=184187437&channel=0146921'), '184187437')
  eq(resolveSonglistSourceFromUrl('https://c.migu.cn/00abcd?ifrom=xxx'), 'mg')

  // 端口、大写协议与非法链接容错
  eq(extractHostnameFromUrl('HTTPS://Y.QQ.COM:443/n/ryqq/playlist/123'), 'y.qq.com')
  eq(resolveSonglistSourceFromUrl('HTTPS://Y.QQ.COM:443/n/ryqq/playlist/123'), 'tx')
  eq(resolveSonglistSourceFromUrl('https://example.com/playlist/123'), null)
  eq(resolveSonglistSourceFromUrl('not-a-url'), null)
})

test('外部歌单导入：手机 App 带文案分享链接不误把分享语当成歌曲搜索', () => {
  const qqCopy = '分享某用户的歌单《经典老歌》https://i2.y.qq.com/n3/other/pages/details/playlist.html?id=2262380316&hosteuin= (@QQ音乐)'
  const qqUrls = extractUrlsFromLine(qqCopy)
  eq(qqUrls, ['https://i2.y.qq.com/n3/other/pages/details/playlist.html?id=2262380316&hosteuin='])
  eq(isPlatformShareLine(qqUrls), true)

  const wyCopy = '分享张三创建的歌单「夜晚开车」: https://y.music.163.com/m/playlist?id=24381616&userid=1 (来自@网易云音乐)'
  const wyUrls = extractUrlsFromLine(wyCopy)
  eq(wyUrls, ['https://y.music.163.com/m/playlist?id=24381616&userid=1'])
  eq(isPlatformShareLine(wyUrls), true)

  // 包在括号或中文句号里的链接也能干净剥离尾标点
  eq(extractUrlsFromLine('(https://www.kuwo.cn/playlist_detail/3678442295)。'), [
    'https://www.kuwo.cn/playlist_detail/3678442295',
  ])

  // 非音乐平台外链行不算平台分享行
  eq(isPlatformShareLine(extractUrlsFromLine('晴天 - 周杰伦 https://example.com/note')), false)
})

test('外部歌单导入：酷狗官方歌单兜底优先尝试 id_ 前缀，避免误走酷狗码分支', () => {
  eq(buildFallbackImportIds('kg', 'https://www.kugou.com/yy/special/single/3339907.html'), [
    'id_3339907',
    '3339907',
  ])
  eq(buildFallbackImportIds('kg', 'https://m.kugou.com/plist/list/3339907'), [
    'id_3339907',
    '3339907',
  ])
  eq(buildFallbackImportIds('kg', 'https://t1.kugou.com/share?id=3917521'), [
    '3917521',
    'id_3917521',
  ])
  eq(buildFallbackImportIds('tx', 'https://i2.y.qq.com/n3/other/pages/details/playlist.html?id=2262380316&hosteuin='), [
    '2262380316',
  ])
  eq(buildFallbackImportIds('mg', 'https://music.migu.cn/v5/#/playlist?playlistId=221573417'), [
    '221573417',
  ])
})
