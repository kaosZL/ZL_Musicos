import { useColorScheme } from 'react-native'
import { useSettingValue } from '@/store/setting/hook'
import {
  getTVPalette,
  normalizeTVThemeMode,
  resolveEffectiveTVTheme,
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

/** 读取用户选中的三态外观偏好（深色 / 浅色 / 根据系统） */
export const useTVThemeMode = (): TVThemeMode => {
  const rawMode = useSettingValue('tv.themeMode')
  const legacyLight = !!useSettingValue('tv.playerLightTheme')
  return normalizeTVThemeMode(rawMode, legacyLight)
}

/** 读取全局 TV 外观偏好并结合系统深浅色，返回当前生效的完整色板 */
export const useTVTheme = (): TVPalette => {
  const mode = useTVThemeMode()
  const systemScheme = useColorScheme()
  const effective = resolveEffectiveTVTheme(mode, systemScheme)
  return getTVPalette(effective === 'light')
}
