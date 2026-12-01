import { test, eq, ok } from './harness'
import { buildAuroraPalette, hslToHex, parseHexColor, rgbToHsl } from '../src/screens/TV/playerAurora'
import {
  computeWordProgress,
  parseLxLyric,
  resolveLineWordTokens,
  synthesizeWordTokens,
  tokenizeLyricText,
} from '../src/screens/TV/playerWordLyrics'
import { getTVPalette } from '../src/theme/tvPalette'
import { resolvePlaylistCover } from '../src/core/tvListCoversLogic'

test('流光背景调色：主色派生 4 组和谐光球并区分深色/浅色通透度', () => {
  const rgb = parseHexColor('#3B82F6')
  ok(!!rgb && rgb.r === 59 && rgb.g === 130 && rgb.b === 246)
  eq(parseHexColor('bad'), null)

  const hsl = rgbToHsl(59, 130, 246)
  ok(hsl.h > 205 && hsl.h < 225)
  ok(/^#[0-9a-f]{6}$/.test(hslToHex(hsl.h, hsl.s, hsl.l)))

  const dark = buildAuroraPalette('#E11D48', false)
  const light = buildAuroraPalette('#E11D48', true)
  ok(dark.orb1 !== dark.orb2 && dark.orb2 !== dark.orb3)
  ok(light.baseBg === '#F2F4F8' && light.orbOpacityScale < dark.orbOpacityScale)

  const fallback = buildAuroraPalette(null, false)
  ok(/^#[0-9a-f]{6}$/.test(fallback.orb1))
})

test('逐字歌词分词：汉字逐字拆分、英文整词保留尾随空格不断词', () => {
  eq(tokenizeLyricText('Hello world 你好'), ['Hello ', 'world ', '你', '好'])
  eq(tokenizeLyricText('G.E.M.邓紫棋'), ['G', '.', 'E', '.', 'M', '.', '邓', '紫', '棋'])
  eq(tokenizeLyricText('   '), [])
})

test('逐字歌词解析：精准解析 WY/KG 未补零毫秒、酷我小数时间戳与多时间戳复用行', () => {
  const sample = [
    '[offset:100]',
    '[00:10.50][01:02.500]<0,300>孤<300,250>勇<550,450>者',
    '[00:15.20]<0.5,200.4,0>光<200.9,300.6,0>年之外',
  ].join('\n')

  const parsed = parseLxLyric(sample)
  eq(parsed.length, 3)
  // 与 lrc-file-parser 一致：保留未偏移时间，直读小数位为毫秒（.50 -> 50ms，altTimeMs -> 500ms）
  eq(parsed[0].timeMs, 10050)
  eq(parsed[0].altTimeMs, 10500)
  eq(parsed[0].text, '孤勇者')
  eq(parsed[0].tokens.length, 3)
  eq(parsed[0].tokens[1], { text: '勇', startMs: 300, durationMs: 250 })
  // 酷我小数标签 <0.5,200.4,0> 正确解析无原始标签泄漏，且「年之外」自动细分逐字 token
  eq(parsed[1].timeMs, 15020)
  eq(parsed[1].tokens.map(t => t.text), ['光', '年', '之', '外'])
  eq(parsed[1].tokens[0], { text: '光', startMs: 1, durationMs: 200 })
  eq(parsed[2].timeMs, 62500)
})

test('逐字歌词回退与进度：兼容字面毫秒与百分秒匹配，前奏负偏差进度为 0，无 lxlrc 自然语速合成', () => {
  const parsed = parseLxLyric('[00:10.50]<0,300>你<300,300>好')
  const exactLiteral = resolveLineWordTokens({
    parsedWordLines: parsed,
    lineTimeMs: 10050,
    nextLineTimeMs: 13000,
    text: '你好',
  })
  eq(exactLiteral.isExact, true)
  const exactCenti = resolveLineWordTokens({
    parsedWordLines: parsed,
    lineTimeMs: 10500,
    nextLineTimeMs: 13000,
    text: '你好',
  })
  eq(exactCenti.isExact, true)

  // 即使两句间隔 30 秒间奏，合成总时长也应受自然语速封顶保护
  const synth = synthesizeWordTokens('短句', 30000)
  eq(synth.length, 2)
  const totalDur = synth[synth.length - 1].startMs + synth[synth.length - 1].durationMs
  ok(totalDur <= 2600)

  // 前奏未到行起始时间时（elapsed < 0），全部字符保持未唱（0），不误扫光
  eq(computeWordProgress(exactLiteral.tokens, -5000), [0, 0])
  const progress = computeWordProgress(exactLiteral.tokens, 450)
  eq(progress[0], 1)
  eq(progress[1], 0.5)
})

test('全局深/浅色板与歌单封面解析：分层大厂焦点配色、保留 http 封面并优先展示收藏封面', () => {
  const dark = getTVPalette(false)
  const light = getTVPalette(true)
  eq(dark.focusBg, '#F7F9FC')
  eq(dark.focusText, '#0B101B')
  eq(light.focusBg, '#007AFF')
  eq(light.focusText, '#FFFFFF')
  eq(light.focusSurfaceBg, '#FFFFFF')
  eq(light.focusSurfaceBorder, '#007AFF')
  eq(light.focusSurfaceText, '#0F172A')

  eq(
    resolvePlaylistCover('http://y.gtimg.cn/playlist.jpg', [{ meta: { picUrl: 'https://a.jpg' } }]),
    'http://y.gtimg.cn/playlist.jpg',
  )
  eq(
    resolvePlaylistCover('//y.gtimg.cn/proto.jpg', []),
    'https://y.gtimg.cn/proto.jpg',
  )
  // 第 0 首歌无图时自动取后续带封面的歌曲，避免显示默认音符图标
  eq(
    resolvePlaylistCover('', [{ meta: { picUrl: '' } }, { meta: { picUrl: 'http://p2.music.126.net/song.jpg' } }]),
    'http://p2.music.126.net/song.jpg',
  )
})
