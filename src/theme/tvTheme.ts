import { createContext, createElement, memo, useContext, useMemo, type ReactNode } from 'react'
import { useColorScheme } from 'react-native'
import { useSettingValue } from '@/store/setting/hook'
import {
  getTVPalette,
  normalizeTVThemeMode,
  resolveEffectiveTVTheme,
  TV_DARK_PALETTE,
  type TVPalette,
  type TVThemeMode,
} from './tvPalette'

export {
  getTVPalette,
  normalizeTVThemeMode,
  resolveEffectiveTVTheme,
  TV_DARK_PALETTE,
  TV_LIGHT_PALETTE,
  TV_THEME_MODE_OPTIONS,
  type TVPalette,
  type TVThemeMode,
  type TVThemeModeOption,
  type TVThemeModeSetting,
} from './tvPalette'

export type TVPerformanceMode = 'smooth' | 'standard'

export const resolveTVPerformanceMode = (raw?: string | null): TVPerformanceMode => (
  raw === 'standard' ? 'standard' : 'smooth'
)

interface TVThemeContextValue {
  mode: TVThemeMode
  palette: TVPalette
  performanceMode: TVPerformanceMode
  isSmoothMode: boolean
}

const DEFAULT_TV_THEME_CONTEXT: TVThemeContextValue = {
  mode: 'dark',
  palette: TV_DARK_PALETTE,
  performanceMode: 'smooth',
  isSmoothMode: true,
}

const TVThemeContext = createContext<TVThemeContextValue>(DEFAULT_TV_THEME_CONTEXT)

/**
 * 顶层单实例 TV 主题 & 性能模式 Provider：
 * 全屏仅注册 1 份配置与系统外观订阅并通过 Context 广播，
 * 彻底消灭旧版每个 TVText/Focusable/TVPosterCard 叶子组件各挂 3 个全局监听器（1000~2000+ 监听器）的卸载卡顿。
 */
export const TVThemeProvider = memo(({ children }: { children: ReactNode }) => {
  const rawMode = useSettingValue('tv.themeMode')
  const legacyLight = !!useSettingValue('tv.playerLightTheme')
  const rawPerf = useSettingValue('tv.performanceMode')
  const systemScheme = useColorScheme()

  const value = useMemo<TVThemeContextValue>(() => {
    const mode = normalizeTVThemeMode(rawMode, legacyLight)
    const effective = resolveEffectiveTVTheme(mode, systemScheme)
    const performanceMode = resolveTVPerformanceMode(rawPerf)
    return {
      mode,
      palette: getTVPalette(effective === 'light'),
      performanceMode,
      isSmoothMode: performanceMode === 'smooth',
    }
  }, [legacyLight, rawMode, rawPerf, systemScheme])

  return createElement(TVThemeContext.Provider, { value }, children)
})

/** 读取用户选中的三态外观偏好（深色 / 浅色 / 根据系统，零额外监听开销） */
export const useTVThemeMode = (): TVThemeMode => useContext(TVThemeContext).mode

/** 读取全局 TV 外观偏好并结合系统深浅色，返回当前生效的完整色板（零额外监听开销） */
export const useTVTheme = (): TVPalette => useContext(TVThemeContext).palette

/** 读取 TV 画面性能模式：'smooth'（默认流畅模式）| 'standard'（标准流光特效） */
export const useTVPerformanceMode = (): TVPerformanceMode => useContext(TVThemeContext).performanceMode

/** 当前是否处于电视流畅模式（默认 true） */
export const useTVSmoothMode = (): boolean => useContext(TVThemeContext).isSmoothMode
