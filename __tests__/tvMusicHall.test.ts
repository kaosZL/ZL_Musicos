import { test, eq, ok } from './harness'
import {
  formatPlayCount,
  parseKgBoardMetas,
  parseTxBoardMetas,
  parseWyBoardMetas,
} from '../src/core/boardCoverParser'
import {
  extractPrimarySingerName,
  formatPublishDate,
  isTVSingerFollowed,
  mergeTVSingerSearchResults,
  parseTxSingerAlbums,
  parseTxSingerDetail,
  parseTxSingerList,
  parseTxSingerListPage,
  parseTxSmartboxSingers,
  parseTxSongsEnvelope,
  parseWySingerAlbums,
  parseWySingerDetail,
  parseWySingerList,
  parseWySingerListPage,
  parseWySingerSearch,
  parseWySingerSearchPage,
  parseWySongsList,
} from '../src/core/tvSingerParser'

test('榜单元信息解析：提取 TX / WY / KG 播放量、封面与 Top3 预览歌曲', () => {
  eq(formatPlayCount(4_860_000_000), '48.6 亿')
  eq(formatPlayCount(19_700_000), '1970 万')
  eq(formatPlayCount(795_322), '79.5 万')
  eq(formatPlayCount(0), '')

  const tx = parseTxBoardMetas({
    data: {
      topList: [
        {
          id: 26,
          listenCount: 19_700_000,
          picUrl: 'http://y.gtimg.cn/a.jpg',
          songList: [
            { songname: '孤勇者', singername: '陈奕迅' },
            { songname: '稻香', singername: '周杰伦' },
            { songname: '泡沫', singername: 'G.E.M.邓紫棋' },
            { songname: '第4首应截断', singername: 'X' },
          ],
        },
      ],
    },
  })
  eq(tx['26']?.playCount, '1970 万')
  eq(tx['26']?.tracks.length, 3)
  eq(tx['26']?.tracks[0], { name: '孤勇者', singer: '陈奕迅' })

  const wy = parseWyBoardMetas({
    list: [
      {
        id: 19723756,
        playCount: 4_860_000_000,
        updateFrequency: '每日更新',
        coverImgUrl: 'https://p2.music.126.net/a.jpg',
        tracks: [
          { first: '慢冷', second: '梁静茹' },
          { first: '光年之外', second: 'G.E.M.邓紫棋' },
        ],
      },
    ],
  })
  eq(wy['19723756']?.playCount, '48.6 亿')
  eq(wy['19723756']?.updateTip, '每日更新')
  eq(wy['19723756']?.tracks[1], { name: '光年之外', singer: 'G.E.M.邓紫棋' })

  const kg = parseKgBoardMetas({
    data: {
      info: [
        {
          rankid: 8888,
          play_times: 11_142_856,
          imgurl: 'http://imge.kugou.com/{size}/a.png',
          songinfo: [
            { name: '白日梦醒', author: '周太初' },
            { songname: '江三丰 - 再唱梅花谣' },
          ],
        },
      ],
    },
  })
  eq(kg['8888']?.playCount, '1114 万')
  eq(kg['8888']?.tracks, [
    { name: '白日梦醒', singer: '周太初' },
    { name: '再唱梅花谣', singer: '江三丰' },
  ])
})

test('歌手解析：主歌手提取与日期格式化', () => {
  eq(extractPrimarySingerName('周杰伦、费玉清'), '周杰伦')
  eq(extractPrimarySingerName('林俊杰 / 蔡卓妍'), '林俊杰')
  eq(extractPrimarySingerName('A feat. B'), 'A')
  eq(extractPrimarySingerName('未知歌手'), '')
  eq(formatPublishDate('2023-11-26'), '2023-11-26')
  eq(formatPublishDate(1466697600007).slice(0, 4), '2016')
})

test('TX 歌手列表 / 详情 / 歌曲 / 专辑解析与去重', () => {
  const singers = parseTxSingerList({
    singerList: {
      data: {
        singerlist: [
          { singer_mid: '001fNHEf1SFEFN', singer_name: 'G.E.M.邓紫棋' },
          { singer_mid: '001fNHEf1SFEFN', singer_name: '重复过滤' },
        ],
      },
    },
  })
  eq(singers.length, 1)
  ok(singers[0].avatar.includes('001fNHEf1SFEFN'))

  const detail = parseTxSingerDetail({
    info: {
      data: {
        singer_list: [
          {
            basic_info: { singer_mid: '001fNHEf1SFEFN', name: 'G.E.M.邓紫棋' },
            ex_info: { desc: '中国香港唱作歌手' },
          },
        ],
      },
    },
  }, singers[0])
  eq(detail.bio, '中国香港唱作歌手')

  const songs = parseTxSongsEnvelope({
    data: {
      totalNum: 354,
      songList: [
        {
          songInfo: {
            id: 438910555,
            mid: '001NgljR0RUhy1',
            name: '唯一',
            singer: [{ mid: '001fNHEf1SFEFN', name: 'G.E.M.邓紫棋' }],
            album: { id: 41984589, mid: '002d6m7k0xCbSv', name: 'T.I.M.E.' },
            interval: 253,
            file: { media_mid: '001AzzRc42NBVo', size_128mp3: 4000000, size_320mp3: 10000000, size_flac: 30000000, size_hires: 0 },
          },
        },
      ],
    },
  })
  eq(songs.total, 354)
  eq(songs.list[0]?.songmid, '001NgljR0RUhy1')
  eq(songs.list[0]?.strMediaMid, '001AzzRc42NBVo')
  // tx.getPic 直接以 songInfo.albumId 拼专辑封面 URL，必须优先填 albumMid
  eq(songs.list[0]?.albumId, '002d6m7k0xCbSv')
  eq(songs.list[0]?.interval, '04:13')
  eq(songs.list[0]?.types.map(t => t.type), ['128k', '320k', 'flac'])

  const albums = parseTxSingerAlbums({
    albums: {
      data: {
        total: 49,
        list: [{ album_mid: '002d6m7k0xCbSv', album_name: 'T.I.M.E.', pub_time: '2023-11-26', latest_song: { song_count: 6 } }],
      },
    },
  }, 'G.E.M.邓紫棋')
  eq(albums.total, 49)
  eq(albums.list[0]?.songCount, 6)
})

test('WY 歌手列表 / 搜索 / 详情 / 歌曲 / 专辑解析', () => {
  const list = parseWySingerList({
    artists: [{ id: 7763, name: 'G.E.M.邓紫棋', picUrl: 'http://p1.music.126.net/a.jpg', musicSize: 421, albumSize: 63 }],
  })
  eq(list[0]?.avatar, 'https://p1.music.126.net/a.jpg')
  eq(list[0]?.musicCount, 421)

  const searched = parseWySingerSearch({
    result: { artists: [{ id: 7763, name: 'G.E.M.邓紫棋', picUrl: 'https://p1.music.126.net/a.jpg' }] },
  })
  eq(searched[0]?.id, '7763')

  const detail = parseWySingerDetail({
    artist: { id: 7763, name: 'G.E.M.邓紫棋', briefDesc: '简介内容', musicSize: 421, albumSize: 63 },
  }, list[0])
  eq(detail.bio, '简介内容')

  const songs = parseWySongsList([
    {
      id: 28949444,
      name: '多远都要在一起',
      dt: 216000,
      ar: [{ name: 'G.E.M.邓紫棋' }],
      al: { id: 3056951, name: '新的心跳', picUrl: 'http://p2.music.126.net/b.jpg' },
      l: { size: 3400000 },
      h: { size: 8600000 },
      sq: { size: 24000000 },
    },
  ])
  eq(songs[0]?.interval, '03:36')
  eq(songs[0]?.albumName, '新的心跳')
  eq(songs[0]?.types.map(t => t.type), ['128k', '320k', 'flac'])

  const albums = parseWySingerAlbums({
    artist: { albumSize: 63 },
    hotAlbums: [{ id: 3056951, name: '新的心跳', picUrl: 'https://p2.music.126.net/b.jpg', publishTime: 1446739200000, size: 10 }],
  }, 'G.E.M.邓紫棋')
  eq(albums.total, 63)
  eq(albums.list[0]?.songCount, 10)
})

test('歌手分页、TX Smartbox 搜索合并与跨平台关注联动判定', () => {
  const txPage = parseTxSingerListPage({
    singerList: {
      data: {
        total: 3364,
        singerlist: [
          { singer_mid: '0025NhlN2yWrP4', singer_name: '周杰伦' },
          { singer_mid: '001BLpXF2DyJe2', singer_name: '林俊杰' },
        ],
      },
    },
  }, 0)
  eq(txPage.total, 3364)
  eq(txPage.hasMore, true)

  const wyPage = parseWySingerListPage({
    more: true,
    artists: [{ id: 6452, name: '周杰伦', picUrl: 'https://p1.music.126.net/j.jpg', musicSize: 520 }],
  })
  eq(wyPage.hasMore, true)
  eq(wyPage.list[0]?.musicCount, 520)

  const txSmart = parseTxSmartboxSingers({
    data: {
      singer: {
        itemlist: [
          { mid: '0025NhlN2yWrP4', name: '周杰伦', pic: 'http://y.gtimg.cn/j.jpg' },
          { mid: '00203xA13apUJN', name: '周杰伦战队' },
        ],
      },
    },
  })
  eq(txSmart.length, 2)
  ok(txSmart[0].avatar.includes('0025NhlN2yWrP4'))

  const wySearch = parseWySingerSearchPage({
    result: {
      artistCount: 40,
      artists: [
        { id: 999, name: 'Jay Fans' },
        { id: 6452, name: '周杰伦', musicSize: 520 },
      ],
    },
  }, 0)
  eq(wySearch.hasMore, true)
  eq(wySearch.total, 40)

  // 合并去重 + 精确同名置顶
  const merged = mergeTVSingerSearchResults(wySearch.list, txSmart, '周杰伦')
  eq(merged.map(s => s.name), ['周杰伦', 'Jay Fans', '周杰伦战队'])

  // 跨平台同名歌手关注状态双向同步
  ok(isTVSingerFollowed(
    [{ id: '0025NhlN2yWrP4', source: 'tx', name: '周杰伦', avatar: '' }],
    { id: '6452', source: 'wy', name: '周杰伦' },
  ))
  eq(isTVSingerFollowed(
    [{ id: '0025NhlN2yWrP4', source: 'tx', name: '周杰伦', avatar: '' }],
    { id: '3684', source: 'wy', name: '林俊杰' },
  ), false)
})
