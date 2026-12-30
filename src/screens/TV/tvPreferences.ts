/**
 * TV 端「偏好」开关中心的数据注册表与纯逻辑工具（零 React Native 依赖，供 UI 与单测共用）。
 *
 * 扩展方式：后续新增任何开关型需求，只需：
 * 1) 在 defaultSetting.ts 与 app_setting.d.ts 增加对应布尔键；
 * 2) 在下方 TV_PREFERENCE_GROUPS 对应分组追加一条配置即可自动渲染、接入焦点链与持久化。
 */

import {
  resolveTVFullscreenLyricSize,
  TV_FULLSCREEN_LYRIC_SIZE_OPTIONS,
  type TVFullscreenLyricSize,
} from './fullscreenLyricScale'

export {
  resolveTVFullscreenLyricSize,
  TV_FULLSCREEN_LYRIC_SIZE_OPTIONS,
  type TVFullscreenLyricSize,
}

export type TVStartupTab = 'home' | 'new' | 'mylist' | 'search' | 'preferences' | 'settings'

export type TVHomeQuickSlotId =
  | 'recent'
  | 'love'
  | 'followed_singers'
  | 'rising_chart'
  | 'music_rank'
  | 'music_singer'
  | 'music_songlist'
  | 'mylist'
  | 'search'
  | 'queue'

export interface TVHomeQuickSlotOption {
  id: TVHomeQuickSlotId
  label: string
  desc: string
}

export const DEFAULT_TV_HOME_QUICK_SLOTS: readonly TVHomeQuickSlotId[] = [
  'recent',
  'love',
  'followed_singers',
  'rising_chart',
]

export const TV_HOME_QUICK_SLOT_OPTIONS: readonly TVHomeQuickSlotOption[] = [
  { id: 'recent', label: '最近播放', desc: '查看最近听过的 60 首历史曲目' },
  { id: 'love', label: '我的收藏', desc: '直达红心收藏歌曲列表' },
  { id: 'followed_singers', label: '关注歌手', desc: '前往音乐馆查看已关注的歌手' },
  { id: 'rising_chart', label: '飙升热榜', desc: '直达当前音源官方飙升 / 热歌榜' },
  { id: 'music_rank', label: '音乐馆 · 排行', desc: '前往音乐馆浏览全部官方榜单' },
  { id: 'music_singer', label: '音乐馆 · 歌手', desc: '前往音乐馆浏览热门与分类歌手' },
  { id: 'music_songlist', label: '音乐馆 · 歌单', desc: '前往音乐馆浏览分类精选歌单' },
  { id: 'mylist', label: '我的歌单', desc: '直达自建歌单与导入歌单总览' },
  { id: 'search', label: '搜索音乐', desc: '快速进入全网搜歌 / 歌手 / 歌单' },
  { id: 'queue', label: '播放列表', desc: '打开当前正在播放的队列清单' },
]

export const TV_STARTUP_TAB_OPTIONS: ReadonlyArray<{ id: TVStartupTab, label: string }> = [
  { id: 'home', label: '推荐' },
  { id: 'new', label: '音乐馆' },
  { id: 'mylist', label: '我的歌单' },
  { id: 'search', label: '搜索' },
  { id: 'preferences', label: '偏好' },
  { id: 'settings', label: '设置' },
]

export type TVPerformanceMode = 'smooth' | 'standard'

export const TV_PERFORMANCE_MODE_OPTIONS: ReadonlyArray<{ id: TVPerformanceMode, label: string }> = [
  { id: 'smooth', label: '流畅模式（默认）' },
  { id: 'standard', label: '标准流光特效' },
]

export const resolveTVPerformanceMode = (raw?: string | null): TVPerformanceMode => (
  raw === 'standard' ? 'standard' : 'smooth'
)

export type TVTopSafeInsetMode = 'auto' | 'off' | '48' | '72' | '96'

export interface TVTopSafeInsetOption {
  id: TVTopSafeInsetMode
  label: string
}

export const TV_TOP_SAFE_INSET_OPTIONS: TVTopSafeInsetOption[] = [
  { id: 'auto', label: '自动' },
  { id: '48', label: '+48' },
  { id: '72', label: '+72' },
  { id: '96', label: '+96' },
  { id: 'off', label: '关闭' },
]

export const resolveTVTopSafeInsetMode = (raw?: string | null): TVTopSafeInsetMode => {
  if (raw === 'off' || raw === '48' || raw === '72' || raw === '96' || raw === 'auto') return raw
  return 'auto'
}

/**
 * 计算实际生效的顶部安全区高度（dp，Issue #49）：
 * - 'auto'：采用系统上报的真实可见 statusBars/displayCutout 顶部高度（真电视隐藏状态栏时为 0，Android 12 车机常驻顶栏时自动下移）；
 * - '48' / '72' / '96'：针对用悬浮窗自绘顶栏、不上报 WindowInsets 的非标车机提供手动避让；
 * - 'off'：强制 0dp。
 */
export const resolveTVTopSafeInset = (
  mode: string | null | undefined,
  systemTopInsetDp: number,
): number => {
  const normalized = resolveTVTopSafeInsetMode(mode)
  if (normalized === 'off') return 0
  if (normalized === '48') return 48
  if (normalized === '72') return 72
  if (normalized === '96') return 96
  return Number.isFinite(systemTopInsetDp) && systemTopInsetDp > 0
    ? Math.min(160, Math.round(systemTopInsetDp))
    : 0
}

export type TVPreferenceKey =
  | 'tv.themeMode'
  | 'tv.performanceMode'
  | 'tv.fullscreenLyricSize'
  | 'tv.showPlayerSource'
  | 'tv.showPlayerQuality'
  | 'tv.showPlayerProgress'
  | 'tv.backgroundPlay'
  | 'tv.showHomeQuickCards'
  | 'tv.homeQuickSlots'
  | 'tv.showTouchBackButton'
  | 'tv.topSafeInset'
  | 'tv.batteryWhitelist'
  | 'tv.searchSystemIme'
  | 'tv.startupTab'
  | 'tv.rememberLastSource'
  | 'tv.autoCheckUpdate'

export interface TVPreferenceItem {
  key: TVPreferenceKey
  kind?: 'switch' | 'themeMode' | 'performanceMode' | 'startupTab' | 'fullscreenLyricSize' | 'homeQuickSlots' | 'batteryWhitelist' | 'topSafeInset'
  title: string
  desc: string
  onLabel?: string
  offLabel?: string
}

export interface TVPreferenceGroup {
  id: string
  title: string
  subtitle: string
  items: TVPreferenceItem[]
}

export const TV_PREFERENCE_GROUPS: TVPreferenceGroup[] = [
  {
    id: 'playback_visual',
    title: '播放与外观',
    subtitle: '控制全局主题外观、播放信息展示与后台播放策略',
    items: [
      {
        key: 'tv.themeMode',
        kind: 'themeMode',
        title: '全局界面主题',
        desc: '控制整个软件（含开机动画、首页、音乐馆、歌单、搜索、设置与播放页）的外观模式，支持深色、浅色或跟随系统自动切换',
      },
      {
        key: 'tv.performanceMode',
        kind: 'performanceMode',
        title: '画面性能模式',
        desc: '所有电视默认开启「流畅模式」（关闭动态漂浮光球、全屏软模糊与逐字高频重排，大幅降低 CPU/GPU 占用）；旗舰电视可切为「标准流光特效」开启完整动态光影',
      },
      {
        key: 'tv.fullscreenLyricSize',
        kind: 'fullscreenLyricSize',
        title: '全屏歌词字号',
        desc: '控制播放页全屏歌词的文字大小（全屏歌词中也可按 ↓ 或菜单键随时调节，实时生效）；特大与巨幕自动切为 3 行防裁切',
      },
      {
        key: 'tv.showPlayerSource',
        title: '播放页显示音源标识',
        desc: '在歌手名后展示来源名称（已优化自定义音源名，不再显示内部编号）；关闭后彻底隐藏',
      },
      {
        key: 'tv.showPlayerQuality',
        title: '播放页显示音质徽标',
        desc: '在歌手名旁与全屏歌词顶部展示当前音质徽标（Hi-Res / SQ / HQ / 128K）；关闭后彻底隐藏',
      },
      {
        key: 'tv.showPlayerProgress',
        title: '播放页显示进度条',
        desc: '在播放页底部与控制栏展示播放进度条；关闭后彻底隐藏进度条，界面更极简纯净',
      },
      {
        key: 'tv.backgroundPlay',
        title: '后台继续播放',
        desc: '开启后按 Home 键回到电视桌面仍保持音乐播放；关闭则切后台自动暂停',
      },
    ],
  },
  {
    id: 'home_shortcuts',
    title: '首页与快捷入口',
    subtitle: '按需开启或隐藏推荐首页的 4 张快捷卡片，并自由定制每张卡片跳转的目标页面',
    items: [
      {
        key: 'tv.showHomeQuickCards',
        title: '首页显示快捷入口卡片',
        desc: '开启后在推荐页大卡下方展示 4 张快捷入口卡；关闭后首页更极简清爽，直奔推荐歌单与榜单',
      },
      {
        key: 'tv.homeQuickSlots',
        kind: 'homeQuickSlots',
        title: '自定义 4 张快捷卡片跳转页面',
        desc: '选中下方任意位置按 OK 更换目标页面（若与已有位置重复会自动互换），长按 OK 可一键恢复默认',
      },
    ],
  },
  {
    id: 'control_device',
    title: '操控与设备适配',
    subtitle: '面向触屏设备（平板 / 车机）与电视自带输入法的兼容开关',
    items: [
      {
        key: 'tv.showTouchBackButton',
        title: '触屏返回按钮（平板 / 车机模式）',
        desc: '开启后在播放页与各二级页左上角常驻「返回」按钮，无遥控器也能顺畅退回上级界面',
      },
      {
        key: 'tv.topSafeInset',
        kind: 'topSafeInset',
        title: '顶部安全区避让（车机顶栏防遮挡）',
        desc: '默认「自动」按系统状态栏高度避让（真电视为 0dp）；若车机自绘悬浮顶栏与返回键/导航栏重叠，可手动选 +48 / +72 / +96',
      },
      {
        key: 'tv.batteryWhitelist',
        kind: 'batteryWhitelist',
        title: '忽略电池优化（后台防杀）',
        desc: '将 ZL-Music 加入系统电池白名单，防止车机或电视系统在后台自动清理音乐播放进程（开启车机/后台播放时也会引导授权）',
      },
      {
        key: 'tv.searchSystemIme',
        title: '搜索框调用电视自带输入法',
        desc: '开启后遥控器可选中搜索框按 OK 唤起系统输入法（默认关闭走内置键盘，搜索页亦支持手机扫码输歌）',
      },
    ],
  },
  {
    id: 'source_startup',
    title: '音源与启动',
    subtitle: '管理默认启动页、冷启动音源恢复与自动更新策略',
    items: [
      {
        key: 'tv.startupTab',
        kind: 'startupTab',
        title: '默认启动页',
        desc: '设置每次打开软件后默认进入的页面（对应顶部导航栏 6 个主页面，下次冷启动生效）',
      },
      {
        key: 'tv.rememberLastSource',
        title: '启动时记住上次使用的音源',
        desc: '开启后重启 App 自动恢复上次选中的自定义/预置音源；若已删除则自动回退到可用预置源',
      },
      {
        key: 'tv.autoCheckUpdate',
        title: '启动自动检查更新',
        desc: '开启后每次启动约 10 秒自动静默检查新版本并弹窗提示，无新版本或离线不打扰',
      },
    ],
  },
]

const DEFAULT_PLATFORM_LABELS: Record<string, string> = {
  kw: 'KW',
  kg: 'KG',
  tx: 'TX',
  wy: 'WY',
  mg: 'MG',
  local: '本地',
  tv_preset_juhe: '聚合音源',
  tv_preset_huibq: 'Huibq · 音源',
  tv_preset_grass: 'Grass · 音源',
  tv_preset_flower: 'Flower · 音源',
}

/**
 * 解析播放页歌手后的音源展示名（修复 Issue #19）：
 * - 自定义用户音源（id 形如 user_api_xxx）优先显示脚本真实名称；
 * - 绝不把原始内部 ID（USER_API_0.xxx）直接暴露到播放界面；
 * - 找不到名称时优雅回退到当前歌曲平台缩写（KW/KG/TX/WY/MG），仍无则返回空串。
 */
export const resolvePlayerSourceLabel = (params: {
  apiSource?: string | null
  musicSource?: string | null
  userApis?: ReadonlyArray<{ id: string, name?: string | null }>
  sourceLabels?: Record<string, string>
}): string => {
  const labels = params.sourceLabels ?? DEFAULT_PLATFORM_LABELS
  const apiId = (params.apiSource ?? '').trim()
  const musicSource = (params.musicSource ?? '').trim()

  if (apiId && /^user_api/i.test(apiId)) {
    const matched = params.userApis?.find(item => item.id === apiId)
    const cleanName = matched?.name?.trim()
    if (cleanName) return cleanName
    return musicSource ? (labels[musicSource] ?? '') : ''
  }

  if (apiId && labels[apiId]) return labels[apiId]
  if (musicSource && labels[musicSource]) return labels[musicSource]
  return apiId && !/^user_api/i.test(apiId) ? apiId.toUpperCase() : ''
}

export type TVStartupApiDecision =
  | { mode: 'saved', apiId: string }
  | { mode: 'preset' }

/**
 * 决策 TV 冷启动加载哪个音源（对应偏好「启动时记住上次使用的音源」）：
 * - 开关关闭或上次记录为空 → 沿用预置源加载链路（mode: 'preset'）
 * - 开关开启且上次保存的音源仍然有效（用户音源存在，或预置/内置源未被删除）→ 恢复该音源（mode: 'saved'）
 * - 上次保存的音源已被卸载或删除 → 自动回退预置源链路（mode: 'preset'）
 */
export const resolveTVStartupApiSource = (params: {
  rememberLastSource: boolean
  savedApiSource?: string | null
  userApiIds: readonly string[]
  presetIds: readonly string[]
  removedSources: readonly string[]
  builtinIds: readonly string[]
}): TVStartupApiDecision => {
  if (!params.rememberLastSource) return { mode: 'preset' }
  const saved = (params.savedApiSource ?? '').trim()
  if (!saved) return { mode: 'preset' }

  const removed = new Set(params.removedSources)
  if (params.userApiIds.includes(saved)) return { mode: 'saved', apiId: saved }
  if (params.presetIds.includes(saved) && !removed.has(saved)) return { mode: 'saved', apiId: saved }
  if (params.builtinIds.includes(saved) && !removed.has(saved)) return { mode: 'saved', apiId: saved }

  return { mode: 'preset' }
}

/**
 * 切到后台时是否应自动暂停播放（Issue #16）：
 * 仅在 TV 端且未开启「后台继续播放」时自动暂停。
 */
export const shouldAutoPauseOnBackground = (isTV: boolean, backgroundPlayEnabled: boolean): boolean => {
  return isTV && !backgroundPlayEnabled
}

/**
 * 决定 TrackPlayer MusicService.onTaskRemoved 是否随任务移除停播（Issue #29 & #42）：
 * - 手机端保持上游 false（划掉卡片或后台回收仍可续播）；
 * - TV / 车机端：开启「后台继续播放」时为 false，防止 FlymeAuto 等车机切后台约 20s 主动 removeTask
 *   触发 MusicService.onTaskRemoved 误杀后台音乐；关闭时为 true。
 * - 用户主动点击「退出应用」已由 UtilsModule.exitApp() 显式 stopService(MusicService) + destroyPlayer()，
 *   两种配置均不影响 Sony TV 彻底退出（Issue #29）。
 */
export const shouldTrackPlayerStopWithApp = (isTV: boolean, backgroundPlayEnabled: boolean): boolean => {
  return isTV && !backgroundPlayEnabled
}

/** 首次安装或升级到含版权协议的版本后，未确认前必须展示 TV 版权与许可协议弹窗 */
export const shouldShowTVPactModal = (pactAccepted: boolean): boolean => !pactAccepted

/** 冷启动自动检查更新门控：需已同意协议、偏好开关开启、且本次启动尚未检查过 */
export const shouldRunStartupAutoUpdate = (params: {
  pactAccepted: boolean
  autoCheckUpdate: boolean
  alreadyCheckedThisSession: boolean
}): boolean => {
  return params.pactAccepted && params.autoCheckUpdate && !params.alreadyCheckedThisSession
}

/** 规范化默认启动页配置，非法或旧值一律安全回退到 'home'（推荐） */
export const resolveTVStartupTab = (raw?: string | null): TVStartupTab => {
  const matched = TV_STARTUP_TAB_OPTIONS.find(opt => opt.id === raw)
  return matched ? matched.id : 'home'
}

/**
 * 决策本次会话冷启动是否跳转默认启动页：
 * - 未同意版权协议前不消费也不跳转；
 * - 同意协议后首次冷启动立即消费本次会话标记（即便设置为 'home' 也标记已消费），
 *   避免用户在同一次会话中去「偏好」改默认启动页时意外触发立刻跳屏。
 */
export const resolveStartupTabAction = (params: {
  pactAccepted: boolean
  startupTab: TVStartupTab
  alreadyConsumedThisSession: boolean
}): { consumeSession: boolean, targetTab: TVStartupTab | null } => {
  if (!params.pactAccepted || params.alreadyConsumedThisSession) {
    return { consumeSession: false, targetTab: null }
  }
  return {
    consumeSession: true,
    targetTab: params.startupTab === 'home' ? null : params.startupTab,
  }
}

const VALID_HOME_QUICK_SLOT_SET = new Set<string>(TV_HOME_QUICK_SLOT_OPTIONS.map(o => o.id))

export const getTVHomeQuickSlotOption = (id: TVHomeQuickSlotId): TVHomeQuickSlotOption => (
  TV_HOME_QUICK_SLOT_OPTIONS.find(o => o.id === id) ?? TV_HOME_QUICK_SLOT_OPTIONS[0]
)

/**
 * 规范化首页 4 张快捷入口卡片槽位配置：
 * - 严格保留有效且不重复的 4 项；
 * - 若存储损坏、缺项或包含重复项，按默认顺序自动补齐至 4 项，确保首页始终完整不崩。
 */
export const resolveTVHomeQuickSlots = (raw?: readonly string[] | null): TVHomeQuickSlotId[] => {
  const picked: TVHomeQuickSlotId[] = []
  const seen = new Set<TVHomeQuickSlotId>()
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && VALID_HOME_QUICK_SLOT_SET.has(item)) {
        const valid = item as TVHomeQuickSlotId
        if (!seen.has(valid)) {
          seen.add(valid)
          picked.push(valid)
          if (picked.length >= 4) return picked
        }
      }
    }
  }
  for (const fallback of DEFAULT_TV_HOME_QUICK_SLOTS) {
    if (!seen.has(fallback)) {
      seen.add(fallback)
      picked.push(fallback)
      if (picked.length >= 4) return picked
    }
  }
  for (const opt of TV_HOME_QUICK_SLOT_OPTIONS) {
    if (!seen.has(opt.id)) {
      seen.add(opt.id)
      picked.push(opt.id)
      if (picked.length >= 4) return picked
    }
  }
  return picked
}

/**
 * 更新指定位置的快捷卡片目标：
 * - 若目标页面已在另一位置，则自动与该位置互换，避免首页出现两张完全重复的快捷卡；
 * - 返回更新后的 4 项数组及是否发生互换的位置索引（用于 Toast 提示）。
 */
export const updateTVHomeQuickSlot = (
  currentRaw: readonly string[] | null | undefined,
  slotIndex: number,
  nextTarget: TVHomeQuickSlotId,
): { slots: TVHomeQuickSlotId[], swappedWithIndex: number | null, changed: boolean } => {
  const slots = resolveTVHomeQuickSlots(currentRaw)
  if (slotIndex < 0 || slotIndex >= slots.length || !VALID_HOME_QUICK_SLOT_SET.has(nextTarget)) {
    return { slots, swappedWithIndex: null, changed: false }
  }
  if (slots[slotIndex] === nextTarget) {
    return { slots, swappedWithIndex: null, changed: false }
  }
  const existingIdx = slots.indexOf(nextTarget)
  if (existingIdx >= 0) {
    const prevVal = slots[slotIndex]
    slots[slotIndex] = nextTarget
    slots[existingIdx] = prevVal
    return { slots, swappedWithIndex: existingIdx, changed: true }
  }
  slots[slotIndex] = nextTarget
  return { slots, swappedWithIndex: null, changed: true }
}
