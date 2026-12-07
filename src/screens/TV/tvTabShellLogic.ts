import type { TVStartupTab } from './tvPreferences'

/**
 * 顶栏横向移动聚焦自动切页延迟（毫秒）：
 * - 方案 A（v1.9.33 老板拍板）：0ms 零延迟即时切页，顶栏焦点与下方页面内容同步切换，彻底消除割裂感；
 * - 配合 TV_TAB_NETWORK_DEFER_MS 将重联网页面的首次接口请求延后 160ms，快速掠过中间 Tab 时自动取消请求不卡顿。
 */
export const TV_TAB_FOCUS_DEBOUNCE_MS = 0

/** 重联网页面（如音乐馆）在顶栏瞬切挂载后的首次在线请求延后窗口（毫秒） */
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
