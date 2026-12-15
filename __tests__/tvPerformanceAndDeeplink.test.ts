import { test, eq, ok } from './harness'
import Event from '../src/event/Event'
import { optimizeTVCoverUrl } from '../src/utils/tvImageUrl'
import {
  DEFAULT_SINGER_RADIO_LIMIT,
  MAX_SINGER_RADIO_LIMIT,
  MIN_SINGER_RADIO_LIMIT,
  parseSingerRadioParams,
  shuffleSingerRadioTracks,
} from '../src/core/init/deeplink/singerActionLogic'

test('TV 封面 CDN 降采样：WY/TX/KG/KW 按槽位尺寸请求小图，签名 URL 与本地文件原样透传', () => {
  eq(optimizeTVCoverUrl(null, 240), null)
  eq(optimizeTVCoverUrl('', 240), null)

  // 网易云（WY）：无参追加 param，已有 param 替换为目标尺寸
  eq(
    optimizeTVCoverUrl('http://p2.music.126.net/abc/12345.jpg', 240),
    'http://p2.music.126.net/abc/12345.jpg?param=240y240',
  )
  eq(
    optimizeTVCoverUrl('https://p1.music.126.net/abc/12345.jpg?param=1000y1000', 180),
    'https://p1.music.126.net/abc/12345.jpg?param=180y180',
  )

  // QQ 音乐（TX）：T002R / T001R 自动缩放到对应标准档位（150 / 300 / 500）
  eq(
    optimizeTVCoverUrl('https://y.gtimg.cn/music/photo_new/T002R800x800M000001.jpg', 150),
    'https://y.gtimg.cn/music/photo_new/T002R150x150M000001.jpg',
  )
  eq(
    optimizeTVCoverUrl('https://y.qq.com/music/photo_new/T001R500x500M000002.jpg', 280),
    'https://y.qq.com/music/photo_new/T001R300x300M000002.jpg',
  )
  eq(
    optimizeTVCoverUrl('https://y.gtimg.cn/music/photo_new/T002R800x800M000003.jpg', 600),
    'https://y.gtimg.cn/music/photo_new/T002R500x500M000003.jpg',
  )

  // 酷狗（KG）与酷我（KW）
  eq(
    optimizeTVCoverUrl('http://imge.kugou.com/stdmusic/{size}/20240101/test.jpg', 240),
    'http://imge.kugou.com/stdmusic/240/20240101/test.jpg',
  )
  eq(
    optimizeTVCoverUrl('https://img4.kuwo.cn/star/albumcover/500/12/34/56.jpg', 150),
    'https://img4.kuwo.cn/star/albumcover/120/12/34/56.jpg',
  )

  // 带签名参数的链接与本地文件绝不改写
  const signed = 'https://p2.music.126.net/abc/123.jpg?sign=deadbeef&expires=1700000000'
  eq(optimizeTVCoverUrl(signed, 200), signed)
  eq(optimizeTVCoverUrl('file:///storage/emulated/0/cover.jpg', 200), 'file:///storage/emulated/0/cover.jpg')
})

test('Event 总线 Set 化：O(1) 增删、重复订阅自动去重、派发期间安全取消监听不漏通知', async() => {
  const bus = new Event()
  const trace: string[] = []
  const flush = async() => new Promise<void>(resolve => setImmediate(resolve))
  const second = (v: string) => { trace.push(`b:${v}`) }
  const first = (v: string) => {
    trace.push(`a:${v}`)
    // 在派发回调内注销自身，快照迭代应安全执行不抛错且不漏后续监听
    bus.off('ping', first)
  }

  bus.on('ping', first)
  bus.on('ping', first) // 重复注册同函数只触发一次
  bus.on('ping', second)

  bus.emit('ping', '1')
  await flush()
  eq(trace, ['a:1', 'b:1'])

  bus.emit('ping', '2')
  await flush()
  eq(trace, ['a:1', 'b:1', 'b:2'])

  bus.offAll('ping')
  bus.emit('ping', '3')
  await flush()
  eq(trace, ['a:1', 'b:1', 'b:2'])
})

test('歌手电台 Scheme URL（Issue #37）：解析标准 data JSON、扁平查询、路径兜底与边界钳位', () => {
  // 标准 LX data 对象（已由 deeplink/index.ts JSON.parse）
  const parsedObj = parseSingerRadioParams({
    paths: [],
    data: { name: '周杰伦', source: 'tx', limit: 45, openPlayer: false, shuffle: false },
  })
  eq(parsedObj, {
    ok: true,
    request: {
      name: '周杰伦',
      id: '',
      source: 'tx',
      limit: 45,
      openPlayer: false,
      shuffle: false,
    },
  })

  // 未预解析的 URL 编码 JSON 字符串
  const parsedJsonStr = parseSingerRadioParams({
    data: encodeURIComponent(JSON.stringify({ name: '陈奕迅' })),
  })
  eq(parsedJsonStr, {
    ok: true,
    request: {
      name: '陈奕迅',
      id: '',
      source: null,
      limit: DEFAULT_SINGER_RADIO_LIMIT,
      openPlayer: true,
      shuffle: true,
    },
  })

  // 扁平查询参数 + limit 越界钳位 + 仅 id+source
  const parsedFlat = parseSingerRadioParams({
    id: '0025NhlN2yWrP4',
    source: 'TX',
    limit: '999',
    openPlayer: '0',
  })
  eq(parsedFlat, {
    ok: true,
    request: {
      name: '',
      id: '0025NhlN2yWrP4',
      source: 'tx',
      limit: MAX_SINGER_RADIO_LIMIT,
      openPlayer: false,
      shuffle: true,
    },
  })

  const parsedLowLimit = parseSingerRadioParams({
    paths: ['林俊杰'],
    limit: '-5',
  })
  eq(parsedLowLimit, {
    ok: true,
    request: {
      name: '林俊杰',
      id: '',
      source: null,
      limit: MIN_SINGER_RADIO_LIMIT,
      openPlayer: true,
      shuffle: true,
    },
  })

  // 异常入参安全拒绝（不抛错、不打断当前播放）
  eq(parseSingerRadioParams({}).ok, false)
  eq(parseSingerRadioParams({ id: '12345' }).ok, false) // 仅 id 无 source
  eq(parseSingerRadioParams({ data: '{bad-json' }).ok, false)
  eq(parseSingerRadioParams({ data: '[]' }).ok, false)
})

test('歌手电台 Fisher-Yates 洗牌：不修改原数组、元素集合完全守恒', () => {
  const input = [1, 2, 3, 4, 5, 6]
  let seed = 0.1
  const out = shuffleSingerRadioTracks(input, () => {
    seed = (seed + 0.37) % 1
    return seed
  })
  eq(input, [1, 2, 3, 4, 5, 6], '不得原地修改入参')
  eq(out.length, input.length)
  eq([...out].sort((a, b) => a - b), input, '洗牌前后歌曲集合应完全一致')
  ok(out.join(',') !== input.join(','), '洗牌后顺序应打乱')
})
