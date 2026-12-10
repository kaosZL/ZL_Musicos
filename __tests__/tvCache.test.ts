import { test, eq } from './harness'
import {
  TV_AUDIO_CACHE_LIMIT_OPTIONS,
  buildTVCacheClearToast,
  buildTVCacheSubtitle,
  classifyCacheStorageKeys,
  formatTVAudioCacheLimitLabel,
  formatTVCacheBytes,
} from '../src/screens/TV/tvCacheLogic'

test('缓存键分类安全门控：仅挑出可重建的临时缓存，严格保护用户歌单/设置/音源/历史与手动编辑歌词', () => {
  const allKeys = [
    '@music_url__kw_101_flac',
    '@music_url__tx_202_320k',
    '@lyric__kw_101',
    '@lyric__kw_101_edited',
    '@music_other_source__kw_101',
    // 以下均属用户珍贵数据，绝不可误入任何清理列表
    '@setting_v1',
    '@user_list',
    '@list__default',
    '@list__love',
    '@list__userlist_123',
    'tv_userlist_covers',
    'tv_recent_plays',
    'tv_followed_singers',
    'tv_search_history',
    '@user_api__',
    '@user_api__custom_1',
    '@sync_auth_key',
    '@play_info',
    '@___PART___1',
  ]
  const res = classifyCacheStorageKeys(allKeys)
  eq(res.musicUrlKeys, ['@music_url__kw_101_flac', '@music_url__tx_202_320k'])
  eq(res.lyricKeys, ['@lyric__kw_101'])
  eq(res.otherSourceKeys, ['@music_other_source__kw_101'])
})

test('缓存字节与音频上限格式化：覆盖 B / KB / MB / GB 与关闭缓存档位', () => {
  eq(formatTVCacheBytes(0), '0 B')
  eq(formatTVCacheBytes(-10), '0 B')
  eq(formatTVCacheBytes(512), '512 B')
  eq(formatTVCacheBytes(1024), '1 KB')
  eq(formatTVCacheBytes(1536), '1.5 KB')
  eq(formatTVCacheBytes(18 * 1024 * 1024 + 512 * 1024), '18.5 MB')
  eq(formatTVCacheBytes(1024 * 1024 * 1024), '1 GB')
  eq(formatTVCacheBytes(Math.round(1.24 * 1024 * 1024 * 1024)), '1.24 GB')

  eq(formatTVAudioCacheLimitLabel('0'), '已关闭')
  eq(formatTVAudioCacheLimitLabel(''), '已关闭')
  eq(formatTVAudioCacheLimitLabel('256'), '256 MB')
  eq(formatTVAudioCacheLimitLabel('512'), '512 MB')
  eq(formatTVAudioCacheLimitLabel('1024'), '1 GB')
  eq(formatTVAudioCacheLimitLabel('2048'), '2 GB')
  eq(TV_AUDIO_CACHE_LIMIT_OPTIONS.length, 5)
})

test('缓存副标题与清理反馈文案：准确呈现占用分解与播放中曲目残余提示', () => {
  eq(
    buildTVCacheSubtitle(null, '1024'),
    '正在统计缓存占用 · 音频上限 1 GB',
  )
  eq(
    buildTVCacheSubtitle({ audioBytes: 0, appBytes: 0, totalBytes: 0, musicUrlCount: 0, lyricCount: 0, otherSourceCount: 0 }, '512'),
    '当前暂无可清理缓存 · 音频上限 512 MB · 不删歌单与音源',
  )
  eq(
    buildTVCacheSubtitle({ audioBytes: 100 * 1024 * 1024, appBytes: 12 * 1024 * 1024, totalBytes: 112 * 1024 * 1024, musicUrlCount: 10, lyricCount: 5, otherSourceCount: 0 }, '1024'),
    '音频 100 MB · 图片与临时文件 12 MB · 链接/歌词 15 条 · 上限 1 GB',
  )
  eq(
    buildTVCacheClearToast({ freedBytes: 120 * 1024 * 1024, clearedMetaCount: 18, remainingAudioBytes: 0, isPlaying: false }),
    '缓存已清理：释放 120 MB，清理 18 条链接/歌词缓存',
  )
  eq(
    buildTVCacheClearToast({ freedBytes: 80 * 1024 * 1024, clearedMetaCount: 0, remainingAudioBytes: 5 * 1024 * 1024, isPlaying: true }),
    '缓存已清理：释放 80 MB（当前播放曲目缓冲暂保留）',
  )
  eq(
    buildTVCacheClearToast({ freedBytes: 0, clearedMetaCount: 0, remainingAudioBytes: 0, isPlaying: false }),
    '当前已很干净，无需清理',
  )
})
