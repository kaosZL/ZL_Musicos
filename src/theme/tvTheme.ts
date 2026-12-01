import { useSettingValue } from '@/store/setting/hook'
import { getTVPalette, type TVPalette } from './tvPalette'

export { getTVPalette, TV_DARK_PALETTE, TV_LIGHT_PALETTE, type TVPalette } from './tvPalette'

/** 读取全局 TV 暗色/亮色偏好，返回当前生效的完整色板 */
export const useTVTheme = (): TVPalette => {
  const isLight = !!useSettingValue('tv.playerLightTheme')
  return getTVPalette(isLight)
}
