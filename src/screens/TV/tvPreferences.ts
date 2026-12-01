/**
 * TV 端「偏好」开关中心的数据注册表与纯逻辑工具（零 React Native 依赖，供 UI 与单测共用）。
 *
 * 扩展方式：后续新增任何开关型需求，只需：
 * 1) 在 defaultSetting.ts 与 app_setting.d.ts 增加对应布尔键；
 * 2) 在下方 TV_PREFERENCE_GROUPS 对应分组追加一条配置即可自动渲染、接入焦点链与持久化。
 */

export type TVPreferenceKey =
  | 'tv.playerLightTheme'
  | 'tv.showPlayerSource'
  | 'tv.backgroundPlay'
  | 'tv.showTouchBackButton'
  | 'tv.searchSystemIme'
  | 'tv.rememberLastSource'
  | 'tv.autoCheckUpdate'

export interface TVPreferenceItem {
  key: TVPreferenceKey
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
    subtitle: '控制播放页主题、信息展示与后台播放策略',
    items: [
      {
        key: 'tv.playerLightTheme',
        title: '全局界面主题（深色 / 浅色切换）',
        desc: '控制整个软件（首页、音乐馆、歌单、搜索、设置与播放页）的明暗外观，浅色模式白天观看更清晰',
        onLabel: '浅色亮白',
        offLabel: '深色沉浸',
      },
      {
        key: 'tv.showPlayerSource',
        title: '播放页显示音源标识',
        desc: '在歌手名后展示来源名称（已优化自定义音源名，不再显示内部编号）；关闭后彻底隐藏',
      },
      {
        key: 'tv.backgroundPlay',
        title: '后台继续播放',
        desc: '开启后按 Home 键回到电视桌面仍保持音乐播放；关闭则切后台自动暂停',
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
        key: 'tv.searchSystemIme',
        title: '搜索框调用电视自带输入法',
        desc: '开启后遥控器可选中搜索框按 OK 唤起系统输入法（默认关闭走内置键盘，搜索页亦支持手机扫码输歌）',
      },
    ],
  },
  {
    id: 'source_startup',
    title: '音源与启动',
    subtitle: '管理冷启动时的音源恢复与自动更新策略',
    items: [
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
