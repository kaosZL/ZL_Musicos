import { test, eq } from './harness'
import {
  DEFAULT_TV_HOME_QUICK_SLOTS,
  TV_FULLSCREEN_LYRIC_SIZE_OPTIONS,
  TV_HOME_QUICK_SLOT_OPTIONS,
  TV_PERFORMANCE_MODE_OPTIONS,
  TV_PREFERENCE_GROUPS,
  TV_STARTUP_TAB_OPTIONS,
  resolvePlayerSourceLabel,
  resolveStartupTabAction,
  resolveTVFullscreenLyricSize,
  resolveTVHomeQuickSlots,
  resolveTVPerformanceMode,
  resolveTVStartupApiSource,
  resolveTVStartupTab,
  shouldAutoPauseOnBackground,
  shouldRunStartupAutoUpdate,
  shouldShowTVPactModal,
  updateTVHomeQuickSlot,
} from '../src/screens/TV/tvPreferences'
import {
  getFullscreenLyricMetrics,
  stepTVFullscreenLyricSize,
} from '../src/screens/TV/fullscreenLyricScale'
import {
  normalizeTVThemeMode,
  resolveEffectiveTVTheme,
} from '../src/theme/tvPalette'

test('偏好注册表：包含全部 16 项配置且 key 唯一无重复（含默认流畅模式、电池白名单与车机顶栏避让）', () => {
  const keys = TV_PREFERENCE_GROUPS.flatMap(group => group.items.map(item => item.key))
  eq(keys.length, 16)
  eq(new Set(keys).size, 16)
  eq(keys, [
    'tv.themeMode',
    'tv.performanceMode',
    'tv.fullscreenLyricSize',
    'tv.showPlayerSource',
    'tv.showPlayerQuality',
    'tv.showPlayerProgress',
    'tv.backgroundPlay',
    'tv.showHomeQuickCards',
    'tv.homeQuickSlots',
    'tv.showTouchBackButton',
    'tv.topSafeInset',
    'tv.batteryWhitelist',
    'tv.searchSystemIme',
    'tv.startupTab',
    'tv.rememberLastSource',
    'tv.autoCheckUpdate',
  ])

  // 电视端默认一律走流畅模式，仅显式选择 standard 才开启完整流光特效
  eq(TV_PERFORMANCE_MODE_OPTIONS.map(o => o.id), ['smooth', 'standard'])
  eq(resolveTVPerformanceMode(undefined), 'smooth')
  eq(resolveTVPerformanceMode(null), 'smooth')
  eq(resolveTVPerformanceMode(''), 'smooth')
  eq(resolveTVPerformanceMode('unknown'), 'smooth')
  eq(resolveTVPerformanceMode('smooth'), 'smooth')
  eq(resolveTVPerformanceMode('standard'), 'standard')
})

test('首页快捷入口 4 槽位配置：非法/缺项/重复自动补齐，重复选目标自动互换不冲突', () => {
  eq(TV_HOME_QUICK_SLOT_OPTIONS.length, 10)
  eq(resolveTVHomeQuickSlots(null), [...DEFAULT_TV_HOME_QUICK_SLOTS])
  eq(resolveTVHomeQuickSlots(['search', 'search', 'bad_id']), ['search', 'recent', 'love', 'followed_singers'])

  // 替换为未在当前 4 槽的新页面
  const replaced = updateTVHomeQuickSlot(['recent', 'love', 'followed_singers', 'rising_chart'], 0, 'search')
  eq(replaced.changed, true)
  eq(replaced.swappedWithIndex, null)
  eq(replaced.slots, ['search', 'love', 'followed_singers', 'rising_chart'])

  // 替换为已在位置 2 的页面 → 自动与位置 2 互换
  const swapped = updateTVHomeQuickSlot(['recent', 'love', 'followed_singers', 'rising_chart'], 0, 'followed_singers')
  eq(swapped.changed, true)
  eq(swapped.swappedWithIndex, 2)
  eq(swapped.slots, ['followed_singers', 'love', 'recent', 'rising_chart'])

  // 选中当前相同目标 → no-op
  const noop = updateTVHomeQuickSlot(['recent', 'love', 'followed_singers', 'rising_chart'], 1, 'love')
  eq(noop.changed, false)
})

test('全屏歌词字号档位（Issue #27）：5 档步进钳位与特大/巨幕自动切 3 行窗口', () => {
  eq(TV_FULLSCREEN_LYRIC_SIZE_OPTIONS.map(o => o.id), ['compact', 'standard', 'large', 'xlarge', 'huge'])
  eq(resolveTVFullscreenLyricSize('huge'), 'huge')
  eq(resolveTVFullscreenLyricSize('invalid'), 'standard')
  eq(resolveTVFullscreenLyricSize(null), 'standard')

  const up1 = stepTVFullscreenLyricSize('standard', 1)
  eq(up1.size, 'large')
  eq(up1.changed, true)
  eq(up1.index, 2)
  eq(up1.total, 5)

  const clampedMax = stepTVFullscreenLyricSize('huge', 1)
  eq(clampedMax.size, 'huge')
  eq(clampedMax.changed, false)
  eq(clampedMax.atMax, true)

  const clampedMin = stepTVFullscreenLyricSize('compact', -1)
  eq(clampedMin.size, 'compact')
  eq(clampedMin.changed, false)
  eq(clampedMin.atMin, true)

  const standardMetrics = getFullscreenLyricMetrics('standard')
  const xlargeMetrics = getFullscreenLyricMetrics('xlarge')
  const hugeMetrics = getFullscreenLyricMetrics('huge')
  eq(standardMetrics.activeFontSize, 52)
  eq(standardMetrics.windowNeighbors, 2)
  eq(xlargeMetrics.windowNeighbors, 1)
  eq(hugeMetrics.activeFontSize, 88)
  eq(hugeMetrics.windowNeighbors, 1)
  eq(hugeMetrics.horizontalPadding, 56)
})

test('默认启动页配置（Issue #24）：覆盖顶部 6-Tab 全部页面，冷启动仅消费一次不中途劫持', () => {
  eq(TV_STARTUP_TAB_OPTIONS.map(o => o.id), ['home', 'new', 'mylist', 'search', 'preferences', 'settings'])
  eq(resolveTVStartupTab('mylist'), 'mylist')
  eq(resolveTVStartupTab('new'), 'new')
  eq(resolveTVStartupTab('queue'), 'home')
  eq(resolveTVStartupTab(''), 'home')
  eq(resolveTVStartupTab(null), 'home')

  // 未同意版权协议前不消费、不跳屏
  eq(resolveStartupTabAction({ pactAccepted: false, startupTab: 'mylist', alreadyConsumedThisSession: false }), {
    consumeSession: false,
    targetTab: null,
  })
  // 同意协议且设置为「我的歌单」→ 消费并跳至 mylist
  eq(resolveStartupTabAction({ pactAccepted: true, startupTab: 'mylist', alreadyConsumedThisSession: false }), {
    consumeSession: true,
    targetTab: 'mylist',
  })
  // 同意协议且设置为默认「推荐」→ 同样消费会话标记，避免稍后在偏好页改配置时当场劫持跳屏
  eq(resolveStartupTabAction({ pactAccepted: true, startupTab: 'home', alreadyConsumedThisSession: false }), {
    consumeSession: true,
    targetTab: null,
  })
  // 已消费后无论配置为何都不再跳转
  eq(resolveStartupTabAction({ pactAccepted: true, startupTab: 'mylist', alreadyConsumedThisSession: true }), {
    consumeSession: false,
    targetTab: null,
  })
})

test('三态外观主题解析：支持深色 / 浅色 / 根据系统，并无缝兼容旧版布尔开关', () => {
  eq(normalizeTVThemeMode('', false), 'dark')
  eq(normalizeTVThemeMode('', true), 'light')
  eq(normalizeTVThemeMode('system', false), 'system')
  eq(normalizeTVThemeMode('dark', true), 'dark')
  eq(resolveEffectiveTVTheme('dark', 'light'), 'dark')
  eq(resolveEffectiveTVTheme('light', 'dark'), 'light')
  eq(resolveEffectiveTVTheme('system', 'light'), 'light')
  eq(resolveEffectiveTVTheme('system', 'dark'), 'dark')
  eq(resolveEffectiveTVTheme('system', null), 'dark')
})

test('播放页音源标签（Issue #19）：自定义音源显示可读脚本名，绝不暴露 USER_API 内部 ID', () => {
  // 匹配到用户导入的音源名
  eq(resolvePlayerSourceLabel({
    apiSource: 'user_api_0.83719284',
    musicSource: 'kw',
    userApis: [{ id: 'user_api_0.83719284', name: '独家音源 v8' }],
  }), '独家音源 v8')

  // 自定义音源已删除或未命中名称时：回退到歌曲平台缩写，绝不返回 USER_API_...
  eq(resolvePlayerSourceLabel({
    apiSource: 'user_api_0.99999',
    musicSource: 'tx',
    userApis: [],
  }), 'TX')

  // 无歌曲平台且无用户源匹配时返回空串
  eq(resolvePlayerSourceLabel({
    apiSource: 'user_api_0.99999',
    musicSource: null,
    userApis: [],
  }), '')

  // 预置源与内置平台源正常映射
  eq(resolvePlayerSourceLabel({ apiSource: 'tv_preset_juhe', musicSource: 'kw' }), '聚合音源')
  eq(resolvePlayerSourceLabel({ apiSource: 'wy', musicSource: 'wy' }), 'WY')
})

test('冷启动音源恢复（Issue #17）：默认记住上次有效音源，失效或关闭时回退预置源', () => {
  // 开启且上次选中自定义音源仍存在 → 恢复自定义源
  eq(resolveTVStartupApiSource({
    rememberLastSource: true,
    savedApiSource: 'user_api_v8',
    userApiIds: ['user_api_v8'],
    presetIds: ['tv_preset_juhe', 'tv_preset_grass'],
    removedSources: [],
    builtinIds: [],
  }), { mode: 'saved', apiId: 'user_api_v8' })

  // 开启且上次选中预置源未被删除 → 恢复该预置源
  eq(resolveTVStartupApiSource({
    rememberLastSource: true,
    savedApiSource: 'tv_preset_grass',
    userApiIds: [],
    presetIds: ['tv_preset_juhe', 'tv_preset_grass'],
    removedSources: ['tv_preset_juhe'],
    builtinIds: [],
  }), { mode: 'saved', apiId: 'tv_preset_grass' })

  // 开启但上次音源已被用户删除 → 自动回退预置源链路
  eq(resolveTVStartupApiSource({
    rememberLastSource: true,
    savedApiSource: 'tv_preset_juhe',
    userApiIds: [],
    presetIds: ['tv_preset_juhe', 'tv_preset_grass'],
    removedSources: ['tv_preset_juhe'],
    builtinIds: [],
  }), { mode: 'preset' })

  eq(resolveTVStartupApiSource({
    rememberLastSource: true,
    savedApiSource: 'user_api_deleted',
    userApiIds: [],
    presetIds: ['tv_preset_juhe'],
    removedSources: [],
    builtinIds: [],
  }), { mode: 'preset' })

  // 开关关闭 → 沿用旧行为走预置源
  eq(resolveTVStartupApiSource({
    rememberLastSource: false,
    savedApiSource: 'user_api_v8',
    userApiIds: ['user_api_v8'],
    presetIds: ['tv_preset_juhe'],
    removedSources: [],
    builtinIds: [],
  }), { mode: 'preset' })
})

test('后台继续播放开关（Issue #16）：仅 TV 且关闭后台播放时自动暂停', () => {
  eq(shouldAutoPauseOnBackground(true, false), true)
  eq(shouldAutoPauseOnBackground(true, true), false)
  eq(shouldAutoPauseOnBackground(false, false), false)
  eq(shouldAutoPauseOnBackground(false, true), false)
})

test('TV 版权许可协议与冷启动自动更新门控（v1.9.28）', () => {
  // 首次安装或升级后 tv.pactAccepted=false → 必弹版权协议
  eq(shouldShowTVPactModal(false), true)
  eq(shouldShowTVPactModal(true), false)

  // 未同意协议前不跑自动更新；同意且开关开启且本轮未查才执行
  eq(shouldRunStartupAutoUpdate({ pactAccepted: false, autoCheckUpdate: true, alreadyCheckedThisSession: false }), false)
  eq(shouldRunStartupAutoUpdate({ pactAccepted: true, autoCheckUpdate: false, alreadyCheckedThisSession: false }), false)
  eq(shouldRunStartupAutoUpdate({ pactAccepted: true, autoCheckUpdate: true, alreadyCheckedThisSession: true }), false)
  eq(shouldRunStartupAutoUpdate({ pactAccepted: true, autoCheckUpdate: true, alreadyCheckedThisSession: false }), true)
})
