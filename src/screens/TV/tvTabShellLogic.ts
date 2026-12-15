import type { TVStartupTab } from './tvPreferences'

/**
 * 顶栏焦点移动是否自动切换下方页面：
 * 关闭（false）——低端电视上连续按 ←/→ 经过多个栏目时，若自动挂载/卸载重页面会严重卡顿；
 * 改为仅移动顶栏高亮焦点框，用户按下 OK 键（或触屏点击）后再正式切换显示对应界面。
 */
export const TV_TAB_AUTO_SWITCH_ON_FOCUS = false

/** 重联网页面（如音乐馆）在按 OK 切换挂载后的首次在线请求延后窗口（毫秒），避免网络解析与首帧渲染争抢 CPU */
export const TV_TAB_NETWORK_DEFER_MS = 160

export type TVShellBackAction =
  | { type: 'focusTopBar' }
  | { type: 'switchHomeTab', targetTab: TVStartupTab }
  | { type: 'confirmExit' }

/**
 * 大厂 TV 主壳三段式返回键仲裁（Apple TV / Google TV / QQ 音乐 TV 标配）：
 * 1. 焦点在下方内容区 → 一键滚回顶部并将焦点收回顶部导航栏当前 Tab（不再需要狂按 ↑）；
 * 2. 焦点已在顶栏、但不在主入口 Tab（默认启动页，通常为「推荐」）→ 一键切回主入口 Tab 并留在顶栏；
 * 3. 焦点已在主入口 Tab 顶栏 → 弹出防误触退出确认框，避免单次误按直接杀掉正在听的音乐。
 */
export const resolveTVShellBackAction = (params: {
  activeTab: TVStartupTab
  homeTab: TVStartupTab
  isTopBarFocused: boolean
}): TVShellBackAction => {
  if (!params.isTopBarFocused) {
    return { type: 'focusTopBar' }
  }
  if (params.activeTab !== params.homeTab) {
    return { type: 'switchHomeTab', targetTab: params.homeTab }
  }
  return { type: 'confirmExit' }
}

export type TVTopBarPressAction =
  | { type: 'focusContent' }
  | { type: 'switchAndFocusContent', targetTab: TVStartupTab }

/**
 * 顶栏 Tab 被按 OK / 触屏点击时的动作：
 * - 若点击的是当前已展示的 Tab → 直接将焦点送入下方内容区首焦点（避免死按钮感）；
 * - 若点击的是其他 Tab（如防抖尚未落定时快按 OK 或鼠标直点）→ 立刻切到该 Tab 并落焦内容首焦点。
 */
export const resolveTVTopBarPressAction = (params: {
  activeTab: TVStartupTab
  pressedTabId: TVStartupTab
}): TVTopBarPressAction => {
  if (params.activeTab === params.pressedTabId) {
    return { type: 'focusContent' }
  }
  return { type: 'switchAndFocusContent', targetTab: params.pressedTabId }
}

export type TVTopBarDownAction =
  | { type: 'normalDown' }

/**
 * 顶栏按 ↓ 动作：
 * 严格遵守「按 OK 键再切换界面」契约——即使焦点停在尚未切换的其他 Tab 上，
 * 按 ↓ 也不会静默切页，而是直接向下进入当前正在显示的页面内容区。
 */
export const resolveTVTopBarDownAction = (_params?: {
  activeTab: TVStartupTab
  focusedTabId: TVStartupTab | null
}): TVTopBarDownAction => ({ type: 'normalDown' })

const ALL_STARTUP_TABS: readonly TVStartupTab[] = [
  'home',
  'new',
  'mylist',
  'search',
  'preferences',
  'settings',
]

/**
 * 计算切 Tab 后的挂载状态表：
 * - 标准模式（smoothMode = false）：保留所有已访问过的 Tab 在内存中，回切 0ms 瞬显；
 * - 流畅模式（smoothMode = true，电视默认）：常驻保留「推荐」主 Tab（若已挂载）+ 当前目标 Tab，
 *   自动卸载其余隐藏重页面（如 80 位歌手/歌单网格），防止 1.5~2GB 内存电视累积多页原生视图与位图触发 OOM/卡顿。
 */
export const resolveNextMountedTabs = (params: {
  prev: Record<TVStartupTab, boolean>
  nextTab: TVStartupTab
  smoothMode: boolean
}): Record<TVStartupTab, boolean> => {
  const { prev, nextTab, smoothMode } = params
  if (!smoothMode) {
    if (prev[nextTab]) return prev
    return { ...prev, [nextTab]: true }
  }
  const keepHome = prev.home || nextTab === 'home'
  let changed = false
  const next: Record<TVStartupTab, boolean> = {
    home: false,
    new: false,
    mylist: false,
    search: false,
    preferences: false,
    settings: false,
  }
  for (const tab of ALL_STARTUP_TABS) {
    const shouldMount = tab === nextTab || (tab === 'home' && keepHome)
    next[tab] = shouldMount
    if (Boolean(prev[tab]) !== shouldMount) changed = true
  }
  return changed ? next : prev
}
