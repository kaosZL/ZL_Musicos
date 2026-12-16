import type { ComponentRef, MutableRefObject } from 'react'
import { popToRoot } from '@/navigation'
import { getActiveTVFocusScope } from '@/components/TV/tvFocusManager'
import type Focusable from '@/components/TV/Focusable'
import type { TVStartupTab } from './tvPreferences'

export type TVTabFocusNode = ComponentRef<typeof Focusable> | null

/**
 * 主壳单容器（方案 C）向各 Tab 内容组件下发的统一契约。
 * 独立作为全屏 Screen 打开时 embedded 为 false/undefined，组件保持原有独立渲染兼容。
 */
export interface TVTabPanelProps {
  componentId: string
  /** 宿主主壳嵌入模式：不再渲染独立 TVAppleScaffold / TVTopTabs，也不各自抢注返回键与媒体键 */
  embedded?: boolean
  /** 宿主保活激活态（v1.9.34）：当前是否为可见 Tab（默认 true，独立全屏打开时恒为 true） */
  tabActive?: boolean
  /** 宿主顶栏当前激活 Tab 的 Focusable ref，用于内容首排 nextFocusUp 直达顶栏 */
  topTabRef?: MutableRefObject<TVTabFocusNode>
  /** 向宿主上报当前 Tab 内容区的首选入口焦点（供顶栏 ↓ / 顶栏 OK / 冷启动 / 快捷跳转落焦） */
  onPrimaryFocusNodeChange?: (node: TVTabFocusNode) => void
  /** 向宿主注册「回到顶部」回调（内容区按返回键回顶栏时自动同步回顶） */
  onRegisterScrollTop?: (fn: (() => void) | null) => void
  /** 当作为嵌入 Tab 时，由宿主传入待执行的远程搜歌关键词（仅 Search 使用） */
  pendingSearchKeyword?: string | null
  onPendingSearchKeywordConsumed?: () => void
}

export interface TVMainTabRequestOptions {
  focusContent?: boolean
  searchKeyword?: string
}

interface TVMainTabHost {
  componentId: string
  getActiveTab: () => TVStartupTab
  switchTab: (tab: TVStartupTab, options?: TVMainTabRequestOptions) => void
}

let activeHost: TVMainTabHost | null = null

export const registerTVMainTabHost = (host: TVMainTabHost) => {
  activeHost = host
  return () => {
    if (activeHost === host) activeHost = null
  }
}

export const isTVMainTabHostMounted = () => activeHost !== null

export const getActiveTVMainTab = (): TVStartupTab | null => activeHost?.getActiveTab() ?? null

/**
 * 从任意位置（包括二级详情/播放页、手机互联回调、冷启动更新弹窗）请求切到主壳指定 Tab：
 * - 若当前栈顶位于二级页，先 popToRoot 回到主壳屏，再切至目标 Tab；
 * - 若主壳未挂载则返回 false，由调用方按旧独立屏逻辑兜底。
 */
export const requestTVMainTab = (tab: TVStartupTab, options?: TVMainTabRequestOptions): boolean => {
  if (!activeHost) return false
  const currentScope = getActiveTVFocusScope()
  if (currentScope && currentScope !== activeHost.componentId) {
    void popToRoot(currentScope).catch(() => { })
  }
  activeHost.switchTab(tab, options)
  return true
}

// 从 History.tsx / Settings.tsx 抽离的轻量跨页通信状态，避免 Home.tsx 静态导入二级 Tab 破坏按需懒加载
export interface TVPendingMusicHallTarget {
  tab: 'rank' | 'singer' | 'songlist'
  singerFilter?: string
}

let pendingMusicHallTarget: TVPendingMusicHallTarget | null = null

export const setPendingMusicHallTarget = (target: TVPendingMusicHallTarget) => {
  pendingMusicHallTarget = target
}

export const peekPendingMusicHallTarget = (): TVPendingMusicHallTarget | null => pendingMusicHallTarget

export const consumePendingMusicHallTarget = (): TVPendingMusicHallTarget | null => {
  const next = pendingMusicHallTarget
  pendingMusicHallTarget = null
  return next
}

const settingsScopeIds = new Set<string>()

export const registerTVSettingsScope = (componentId: string) => {
  settingsScopeIds.add(componentId)
}

export const unregisterTVSettingsScope = (componentId: string) => {
  settingsScopeIds.delete(componentId)
}

/** 当前栈顶活动屏是否已经是设置页（防止首页 10s 自动更新弹窗叠推第二层设置页） */
export const isTVSettingsScreenActive = () => {
  const active = getActiveTVFocusScope()
  return Boolean(active && settingsScopeIds.has(active))
}

const playerScopeIds = new Set<string>()

export const registerTVPlayerScope = (componentId: string) => {
  playerScopeIds.add(componentId)
}

export const unregisterTVPlayerScope = (componentId: string) => {
  playerScopeIds.delete(componentId)
}

/** 当前栈顶活动屏是否已经是 TV 播放页（防止 Scheme URL / 远程点歌叠推第二层播放页） */
export const isTVPlayerScreenActive = () => {
  const active = getActiveTVFocusScope()
  return Boolean(active && playerScopeIds.has(active))
}
