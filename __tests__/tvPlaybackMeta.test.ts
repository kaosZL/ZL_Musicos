import { test, eq } from './harness'
import {
  MAX_TV_RECENT_PLAYS,
  inferLocalFileQuality,
  mergeTVRecentPlay,
  normalizeTVRecentPlays,
  removeTVRecentPlay,
  resolveTVQualityBadge,
} from '../src/screens/TV/tvPlaybackMetaLogic'

test('动态音质徽标：全档位精准映射到 Hi-Res / SQ / HQ / 128K / 本地，未知或空值返回 null', () => {
  eq(resolveTVQualityBadge('flac24bit'), { code: 'HR', label: 'Hi-Res', tone: 'gold' })
  eq(resolveTVQualityBadge('HiRes'), { code: 'HR', label: 'Hi-Res', tone: 'gold' })
  eq(resolveTVQualityBadge('master'), { code: 'HR', label: 'Hi-Res', tone: 'gold' })
  eq(resolveTVQualityBadge('atmos_plus'), { code: 'HR', label: 'Hi-Res', tone: 'gold' })
  eq(resolveTVQualityBadge('flac'), { code: 'SQ', label: 'SQ', tone: 'blue' })
  eq(resolveTVQualityBadge('APE'), { code: 'SQ', label: 'SQ', tone: 'blue' })
  eq(resolveTVQualityBadge('320k'), { code: 'HQ', label: 'HQ', tone: 'cyan' })
  eq(resolveTVQualityBadge('128k'), { code: 'SD', label: '128K', tone: 'neutral' })
  eq(resolveTVQualityBadge('local'), { code: 'LOCAL', label: '本地', tone: 'neutral' })
  eq(resolveTVQualityBadge(''), null)
  eq(resolveTVQualityBadge(null, null), null)
})

test('动态音质徽标：无实际音质时可安全回退到 fallbackQuality，实际降档音质优先', () => {
  eq(resolveTVQualityBadge(null, 'flac'), { code: 'SQ', label: 'SQ', tone: 'blue' })
  eq(resolveTVQualityBadge('  ', '320k'), { code: 'HQ', label: 'HQ', tone: 'cyan' })
  eq(resolveTVQualityBadge(null, '128k'), { code: 'SD', label: '128K', tone: 'neutral' })
  // 实际降档为 128k 时应如实显示 128K，不再误标高位 fallback
  eq(resolveTVQualityBadge('128k', 'flac24bit'), { code: 'SD', label: '128K', tone: 'neutral' })
})

test('本地音频扩展名推断：无损与高解析格式自动识别，普通格式回落本地标识', () => {
  eq(inferLocalFileQuality('/sdcard/Music/song.flac'), 'flac')
  eq(inferLocalFileQuality('/sdcard/Music/song.APE?v=1'), 'flac')
  eq(inferLocalFileQuality('/sdcard/Music/master.wav'), 'flac24bit')
  eq(inferLocalFileQuality('/sdcard/Music/track.dsf'), 'flac24bit')
  eq(inferLocalFileQuality('/sdcard/Music/pop.mp3'), 'local')
  eq(inferLocalFileQuality(null), 'local')
})

test('最近播放合并：按 source__id 去重置顶、区分跨平台同 ID、过滤无效记录并严格截断上限', () => {
  const base: Array<{ id: string, source: string, name: string, singer?: string }> = [
    { id: '1', source: 'kw', name: '晴天', singer: '周杰伦' },
    { id: '2', source: 'tx', name: '七里香', singer: '周杰伦' },
    { id: '1', source: 'wy', name: '同 ID 跨平台', singer: '林俊杰' },
  ]
  const promoted = mergeTVRecentPlay(base, { id: '2', source: 'tx', name: '七里香', singer: '周杰伦 (新版)' })
  eq(promoted.length, 3)
  eq(promoted[0].id, '2')
  eq(promoted[0].singer, '周杰伦 (新版)')
  eq(promoted.map(i => `${i.source}__${i.id}`), ['tx__2', 'kw__1', 'wy__1'])

  // 无效记录（缺 id 或空 name）应原样忽略
  const ignored = mergeTVRecentPlay(base, { id: '', source: 'kw', name: '无效' })
  eq(ignored.length, 3)
  const ignoredBlankName = mergeTVRecentPlay(base, { id: '99', source: 'kw', name: '   ' })
  eq(ignoredBlankName.length, 3)

  // 达到上限时淘汰最旧记录
  const capped = mergeTVRecentPlay(base, { id: '9', source: 'kg', name: '新歌' }, 3)
  eq(capped.map(i => `${i.source}__${i.id}`), ['kg__9', 'kw__1', 'tx__2'])
})

test('最近播放反序列化规范化：兼容损坏输入、跳过非法条目并去重截断', () => {
  eq(normalizeTVRecentPlays(null), [])
  eq(normalizeTVRecentPlays('not-an-array'), [])

  const mixed = [
    null,
    42,
    { id: '  ', name: '无 ID' },
    { id: '10', name: '   ' },
    { id: '10', source: 'kw', name: '夜曲' },
    { id: '10', source: 'kw', name: '夜曲重复' },
    { id: '10', source: 'kg', name: '夜曲 KG' },
    { id: '11', source: 'wy', name: '稻香' },
  ]
  const normalized = normalizeTVRecentPlays<{ id: string, source?: string, name: string }>(mixed, 2)
  eq(normalized.length, 2)
  eq(normalized.map(i => `${i.source}__${i.id}`), ['kw__10', 'kg__10'])
  eq(MAX_TV_RECENT_PLAYS, 60)
})

test('最近播放单条移除：按 source__id 精准移除，不误删跨平台同 ID 记录', () => {
  const list = [
    { id: '1', source: 'kw', name: '晴天' },
    { id: '1', source: 'tx', name: '晴天 TX' },
    { id: '2', source: 'wy', name: '稻香' },
  ]
  const removed = removeTVRecentPlay(list, '1', 'kw')
  eq(removed.map(i => `${i.source}__${i.id}`), ['tx__1', 'wy__2'])
  eq(removeTVRecentPlay(list, '   ', 'kw').length, 3)
})
