import type { TVStartupTab } from './tvPreferences'

/**
 * 顶栏横向移动聚焦自动切页延迟（毫秒）：
 * - 已访问过并处于保活缓存的 Tab：0ms 一帧切换（纯原生 View 显隐，零重建开销）；
 * - 尚未访问过的重页面首次挂载：留 110ms 掠过合并窗口，连续快按 ←/→ 跨多栏时不白挂载中间 Tab。
 */
export const TV_TAB_FOCUS_DEBOUNCE_MS = 0

/** 首次挂载未访问 Tab 时的掠过合并窗口（毫秒）；按 OK / ↓ 立即 0ms 冲刷 */
export const TV_TAB_UNVISITED_MOUNT_DELAY_MS = 110

/** 重联网页面（如音乐馆）在顶栏瞬切挂载后的首次在线请求延后窗口（毫秒） */
export const TV_TAB_NETWORK_DEFER_MS = 160

/** 根据目标 Tab 是否已保活挂载，决定顶栏聚焦自动切换的延迟毫秒数 */
export const resolveTVTabSwitchDelayMs = (alreadyMounted: boolean): number => (
  alreadyMounted ? TV_TAB_FOCUS_DEBOUNCE_MS : TV_TAB_UNVISITED_MOUNT_DELAY_MS
)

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
  | { type: 'flushAndFocusContent', targetTab: TVStartupTab }
  | { type: 'normalDown' }

/**
 * 防抖窗口早按 ↓ 守卫：
 * 用户按 → 移到新 Tab 后不足 140ms 立刻按 ↓ 时，旧 Tab 尚未卸载、新 Tab 尚未挂载；
 * 此时直接刷掉防抖并切入目标 Tab + 落焦新 Tab 首焦点，绝不踩进即将卸载的旧页面造成焦点悬空。
 */
export const resolveTVTopBarDownAction = (params: {
  activeTab: TVStartupTab
  focusedTabId: TVStartupTab | null
}): TVTopBarDownAction => {
  if (params.focusedTabId && params.focusedTabId !== params.activeTab) {
    return { type: 'flushAndFocusContent', targetTab: params.focusedTabId }
  }
  return { type: 'normalDown' }
}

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
