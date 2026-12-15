import { test, eq } from './harness'
import {
  TV_TAB_FOCUS_DEBOUNCE_MS,
  TV_TAB_NETWORK_DEFER_MS,
  TV_TAB_UNVISITED_MOUNT_DELAY_MS,
  resolveNextMountedTabs,
  resolveTVShellBackAction,
  resolveTVTabSwitchDelayMs,
  resolveTVTopBarDownAction,
  resolveTVTopBarPressAction,
} from '../src/screens/TV/tvTabShellLogic'

test('方案 C 主壳三段式返回键：内容区回顶栏 → 非主 Tab 顶栏回主 Tab → 主 Tab 顶栏弹退出确认', () => {
  // 焦点在内容区（无论在哪个 Tab）：一律先滚回顶部并把焦点收回顶栏当前 Tab
  eq(resolveTVShellBackAction({ activeTab: 'home', homeTab: 'home', isTopBarFocused: false }), {
    type: 'focusTopBar',
  })
  eq(resolveTVShellBackAction({ activeTab: 'mylist', homeTab: 'home', isTopBarFocused: false }), {
    type: 'focusTopBar',
  })
  eq(resolveTVShellBackAction({ activeTab: 'settings', homeTab: 'mylist', isTopBarFocused: false }), {
    type: 'focusTopBar',
  })

  // 焦点已在顶栏，但不在默认主入口 Tab：先切回默认主入口 Tab 并停在顶栏，不误退应用
  eq(resolveTVShellBackAction({ activeTab: 'new', homeTab: 'home', isTopBarFocused: true }), {
    type: 'switchHomeTab',
    targetTab: 'home',
  })
  eq(resolveTVShellBackAction({ activeTab: 'home', homeTab: 'mylist', isTopBarFocused: true }), {
    type: 'switchHomeTab',
    targetTab: 'mylist',
  })

  // 焦点已在默认主入口 Tab 的顶栏：弹出防误触退出确认框
  eq(resolveTVShellBackAction({ activeTab: 'home', homeTab: 'home', isTopBarFocused: true }), {
    type: 'confirmExit',
  })
  eq(resolveTVShellBackAction({ activeTab: 'mylist', homeTab: 'mylist', isTopBarFocused: true }), {
    type: 'confirmExit',
  })
})

test('方案 C 顶栏交互：保活已访问 Tab 0ms 瞬切、未访问重页 110ms 掠过合并 + 160ms 联网延后，快按 OK/↓ 立刻落焦内容', () => {
  eq(TV_TAB_FOCUS_DEBOUNCE_MS, 0)
  eq(TV_TAB_UNVISITED_MOUNT_DELAY_MS, 110)
  eq(TV_TAB_NETWORK_DEFER_MS, 160)
  eq(resolveTVTabSwitchDelayMs(true), 0)
  eq(resolveTVTabSwitchDelayMs(false), 110)

  // 已在当前 Tab 上按 OK → 直接将焦点送进内容区首焦点
  eq(resolveTVTopBarPressAction({ activeTab: 'mylist', pressedTabId: 'mylist' }), {
    type: 'focusContent',
  })
  // 在未切换落地的目标 Tab 上按 OK（或触屏直点）→ 立即切页并进内容区首焦点
  eq(resolveTVTopBarPressAction({ activeTab: 'home', pressedTabId: 'search' }), {
    type: 'switchAndFocusContent',
    targetTab: 'search',
  })

  // 140ms 防抖窗口内手快按 ↓：提前刷掉防抖并进入目标 Tab 内容首焦点，避免踩进即将卸载的旧页面
  eq(resolveTVTopBarDownAction({ activeTab: 'home', focusedTabId: 'new' }), {
    type: 'flushAndFocusContent',
    targetTab: 'new',
  })
  // 焦点已在当前激活 Tab 或焦点在内容区：走常规向下导航
  eq(resolveTVTopBarDownAction({ activeTab: 'new', focusedTabId: 'new' }), {
    type: 'normalDown',
  })
  eq(resolveTVTopBarDownAction({ activeTab: 'new', focusedTabId: null }), {
    type: 'normalDown',
  })
})

test('流畅模式 Tab 挂载上限：常驻保留推荐首页 + 当前页，自动卸载其余隐藏重页防低端电视 OOM', () => {
  const initial = {
    home: true,
    new: false,
    mylist: false,
    search: false,
    preferences: false,
    settings: false,
  }

  // 流畅模式：home -> new，仅挂载 home + new
  const step1 = resolveNextMountedTabs({ prev: initial, nextTab: 'new', smoothMode: true })
  eq(step1, { home: true, new: true, mylist: false, search: false, preferences: false, settings: false })

  // 流畅模式：new -> search，自动卸载隐藏的 new，保留 home + search
  const step2 = resolveNextMountedTabs({ prev: step1, nextTab: 'search', smoothMode: true })
  eq(step2, { home: true, new: false, mylist: false, search: true, preferences: false, settings: false })

  // 流畅模式：search -> home，卸载 search 仅保留 home（0ms 瞬回推荐页）
  const step3 = resolveNextMountedTabs({ prev: step2, nextTab: 'home', smoothMode: true })
  eq(step3, { home: true, new: false, mylist: false, search: false, preferences: false, settings: false })

  // 标准模式：保留所有已访问过的 Tab
  const std1 = resolveNextMountedTabs({ prev: initial, nextTab: 'new', smoothMode: false })
  const std2 = resolveNextMountedTabs({ prev: std1, nextTab: 'search', smoothMode: false })
  eq(std2, { home: true, new: true, mylist: false, search: true, preferences: false, settings: false })
})
