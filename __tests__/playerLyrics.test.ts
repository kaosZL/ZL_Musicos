import { test, eq, ok } from './harness'
import { buildLyricWindow } from '../src/screens/TV/playerLyrics'
import {
  classifyTVPlaybackStatus,
  computeLyricScrollTransition,
  getTVLyricPalette,
  resolveTVFallbackLyricText,
  resolveTVLyricRowPresentation,
} from '../src/screens/TV/playerLyricStyle'
import {
  getCachedTVBoardSource,
  hydrateTVBoardSource,
  setCachedTVBoardSource,
} from '../src/core/tvBootCache'

const line = (text: string, translation?: string) => ({ text, extendedLyrics: translation ? [translation] : [] })

test('无歌词/索引无效时返回兜底行', () => {
  eq(buildLyricWindow([], -1, '加载中…')[0].text, '加载中…')
  eq(buildLyricWindow([line('a')], 5, '加载中…')[0].text, '加载中…')
})

test('窗口 = 已唱 2 行 + 当前行 + 未唱 2 行', () => {
  const lines = [line('一'), line('二'), line('三'), line('四'), line('五'), line('六'), line('七')]
  const rows = buildLyricWindow(lines, 3, '')  // 当前行 = index 3「四」
  eq(rows.map(r => r.text), ['二', '三', '四', '五', '六'], '当前行上下各取 2 条可显示行')
  eq(rows.find(r => r.active)?.text, '四', 'index 3 应为高亮行')
})

test('杂行（元数据/版权）被跳过，不占窗口位', () => {
  const lines = [line('作词：某人'), line('一'), line('二'), line('未经许可翻唱必究'), line('三'), line('四'), line('五')]
  const rows = buildLyricWindow(lines, 4, '')  // 当前行=「三」(index 4)
  eq(rows.map(r => r.text), ['一', '二', '三', '四', '五'], '杂行应被剔除，窗口仍取满 5 行')
})

test('当前行本身是杂行时，向前借最近的可显示行', () => {
  const lines = [line('一'), line('二'), line('作词：某人'), line('三'), line('四')]
  const rows = buildLyricWindow(lines, 2, '')
  eq(rows.find(r => r.active)?.text, '三', '高亮应顺延到下一条可显示行')
})

test('重复行按 key 去重', () => {
  const lines = [line('啦啦'), line('啦啦'), line('啦啦')]
  const rows = buildLyricWindow(lines, 1, '')
  eq(new Set(rows.map(r => r.key)).size, rows.length)
})

test('翻译取自 extendedLyrics 中第一条可显示行', () => {
  const lines = [line('hello', '你好'), line('world', '世界')]
  const rows = buildLyricWindow(lines, 0, '')
  eq(rows.find(r => r.text === 'hello')?.translation, '你好')
  eq(rows.find(r => r.text === 'world')?.translation, '世界')
})

test('窗口取不满时不硬凑（短歌词）', () => {
  const rows = buildLyricWindow([line('唯一一句')], 0, '')
  eq(rows.map(r => r.text), ['唯一一句'])
  ok(rows[0].active)
})

test('全屏特大/巨幕档位支持 neighbors=1 的 3 行窗口（已唱 1 + 当前 + 未唱 1）', () => {
  const lines = [line('一'), line('二'), line('三'), line('四'), line('五')]
  const rows = buildLyricWindow(lines, 2, '', 1)
  eq(rows.map(r => r.text), ['二', '三', '四'])
  eq(rows.find(r => r.active)?.text, '三')
  eq(rows.map(r => r.relativeOffset), [-1, 0, 1])
  eq(rows.map(r => r.sourceIndex), [1, 2, 3])
})

test('跳过版权杂行后，相邻可视歌词仍保持 distance=1 且带正确已唱/未唱符号', () => {
  const lines = [line('一'), line('二'), line('未经许可翻唱必究'), line('三'), line('四'), line('五')]
  const rows = buildLyricWindow(lines, 3, '')
  const prevNear = rows.find(r => r.text === '二')
  const nextNear = rows.find(r => r.text === '四')
  eq(prevNear?.distance, 1)
  eq(prevNear?.relativeOffset, -1)
  eq(nextNear?.distance, 1)
  eq(nextNear?.relativeOffset, 1)
})

test('Apple Music / 网易云 TV 歌词质感色阶：700/600/500 字重、区分已唱与待唱、译文同色系', () => {
  const darkPalette = getTVLyricPalette(false)
  const lightPalette = getTVLyricPalette(true)
  eq(darkPalette.activeText, '#F5F7FA')
  eq(lightPalette.activeText, '#0F172A')
  ok(darkPalette.translationText.startsWith('rgba(245,247,250,'), '深色译文回归同色系柔白')
  ok(lightPalette.translationText.startsWith('rgba(15,23,42,'), '浅色译文回归同色系深灰')

  const active = resolveTVLyricRowPresentation({ isLight: false, active: true, distance: 0, relativeOffset: 0 })
  const upcomingNear = resolveTVLyricRowPresentation({ isLight: false, active: false, distance: 1, relativeOffset: 1 })
  const pastNear = resolveTVLyricRowPresentation({ isLight: false, active: false, distance: 1, relativeOffset: -1 })
  const far = resolveTVLyricRowPresentation({ isLight: false, active: false, distance: 2, relativeOffset: 2 })

  eq(active.fontWeight, '700')
  eq(upcomingNear.fontWeight, '600')
  eq(far.fontWeight, '500')
  eq(far.fontScale, 0.88)
  ok(upcomingNear.color !== pastNear.color, '待唱下一句与已唱上一句区分阅读亮度')
  eq(upcomingNear.color, darkPalette.upcomingNearText)
  eq(pastNear.color, darkPalette.pastNearText)
})

test('整列平滑滚动偏移：正向推进上滑、回拉倒滑、大跳封顶、切歌原地淡入', () => {
  const stepForward = computeLyricScrollTransition({
    prevTrackId: 'song_1',
    nextTrackId: 'song_1',
    prevActiveIndex: 3,
    nextActiveIndex: 4,
    prevActiveKey: '3_a',
    nextActiveKey: '4_b',
    rowStepPx: 50,
  })
  eq(stepForward, { initialOffsetY: 50, shouldGlide: true, isTrackChange: false })

  const seekBackward = computeLyricScrollTransition({
    prevTrackId: 'song_1',
    nextTrackId: 'song_1',
    prevActiveIndex: 8,
    nextActiveIndex: 2,
    prevActiveKey: '8_a',
    nextActiveKey: '2_b',
    rowStepPx: 50,
  })
  eq(seekBackward, { initialOffsetY: -68, shouldGlide: true, isTrackChange: false })

  const trackSwitch = computeLyricScrollTransition({
    prevTrackId: 'song_1',
    nextTrackId: 'song_2',
    prevActiveIndex: 8,
    nextActiveIndex: 0,
    prevActiveKey: '8_a',
    nextActiveKey: '0_c',
    rowStepPx: 50,
  })
  eq(trackSwitch, { initialOffsetY: 0, shouldGlide: false, isTrackChange: true })

  const unchanged = computeLyricScrollTransition({
    prevTrackId: 'song_1',
    nextTrackId: 'song_1',
    prevActiveIndex: 4,
    nextActiveIndex: 4,
    prevActiveKey: '4_b',
    nextActiveKey: '4_b',
    rowStepPx: 50,
  })
  eq(unchanged, { initialOffsetY: 0, shouldGlide: false, isTrackChange: false })
})

test('歌词前奏预览与三态兜底：前奏展示音乐前奏+即将开唱句，纯音乐与报错不再长挂加载中', () => {
  const lines = [line('作词：张三'), line('第一句歌词'), line('第二句歌词'), line('第三句歌词')]
  const introRows = buildLyricWindow(lines, -1, '歌词加载中…', 2)
  eq(introRows.map(r => r.text), ['♪ 音乐前奏…', '第一句歌词', '第二句歌词'])
  ok(introRows[0].active)
  eq(introRows[1].relativeOffset, 1)
  eq(introRows[2].relativeOffset, 2)

  // 全是版权/元数据杂行时，兜底为「纯音乐，请欣赏」
  const onlyMeta = buildLyricWindow([line('作词：张三'), line('未经许可翻唱必究')], -1, '歌词加载中…')
  eq(onlyMeta[0].text, '纯音乐，请欣赏')

  eq(resolveTVFallbackLyricText({
    hasTrack: false,
    hasDisplayableActiveLine: false,
    lyricStatus: 'idle',
    hasLoadedLyricLines: false,
    chooseSongFirstText: '请先选择歌曲',
  }), '请先选择歌曲')
  eq(resolveTVFallbackLyricText({
    hasTrack: true,
    hasDisplayableActiveLine: false,
    lyricStatus: 'empty',
    hasLoadedLyricLines: false,
    chooseSongFirstText: '请先选择歌曲',
  }), '纯音乐，请欣赏')
  eq(resolveTVFallbackLyricText({
    hasTrack: true,
    hasDisplayableActiveLine: false,
    lyricStatus: 'error',
    hasLoadedLyricLines: false,
    chooseSongFirstText: '请先选择歌曲',
  }), '歌词加载失败')
  eq(resolveTVFallbackLyricText({
    hasTrack: true,
    hasDisplayableActiveLine: false,
    lyricStatus: 'loading',
    hasLoadedLyricLines: false,
    chooseSongFirstText: '请先选择歌曲',
  }), '歌词加载中…')
})

test('播放状态胶囊分类与冷启动推荐源内存预热缓存', () => {
  eq(classifyTVPlaybackStatus(''), null)
  eq(classifyTVPlaybackStatus('歌词加载失败'), null)
  eq(classifyTVPlaybackStatus('播放完毕'), null)
  eq(classifyTVPlaybackStatus('正在获取播放链接…'), { text: '正在获取播放链接…', tone: 'loading' })
  eq(classifyTVPlaybackStatus('缓冲中…'), { text: '缓冲中…', tone: 'loading' })
  eq(classifyTVPlaybackStatus('播放出错'), { text: '播放出错', tone: 'warn' })
  eq(classifyTVPlaybackStatus('请求过于频繁，3 秒后重试'), { text: '请求过于频繁，3 秒后重试', tone: 'warn' })

  hydrateTVBoardSource('wy')
  eq(getCachedTVBoardSource(), 'wy')
  setCachedTVBoardSource('tx')
  eq(getCachedTVBoardSource(), 'tx')
  hydrateTVBoardSource('invalid_source')
  eq(getCachedTVBoardSource(), null)
})
