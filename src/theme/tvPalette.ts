/**
 * TV 全局深色 / 浅色 / 跟随系统外观色板（纯逻辑、零 React Native 依赖，供全端组件与单测共用）。
 *
 * 设计规范（对齐 Apple tvOS / Apple Music / Material 3 TV）：
 * - 深色模式：深邃暗夜幕布 + 通透玻璃层 + 经典 Apple tvOS 珍珠白抬升焦点（#F7F9FC）+ 深墨黑文字；
 * - 浅色模式：柔和瓷白画布 + 空气感磨砂白玻璃（让封面氛围色自然透出）+ 分层亮色焦点：
 *   · 按钮 / 顶栏 Tab / 筛选胶囊 / 键盘按键：鲜明 Apple System Blue（#007AFF）+ 纯白文字，明亮通透；
 *   · 大卡片 / 歌曲行 / 榜单卡 / 歌手卡 / 设置偏好行：悬浮纯白表面（#FFFFFF）+ 2.5dp 苹果蓝高光环（#007AFF）
 *     + 深墨黑加粗文字，告别浅色界面贴黑补丁的违和感。
 */

export type TVThemeMode = 'dark' | 'light' | 'system'
export type TVThemeModeSetting = '' | TVThemeMode

export interface TVThemeModeOption {
  id: TVThemeMode
  label: string
}

export const TV_THEME_MODE_OPTIONS: TVThemeModeOption[] = [
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'system', label: '根据系统' },
]

/** 将持久化配置规范化为三态模式，无缝兼容升级前仅写过 tv.playerLightTheme 的老用户 */
export const normalizeTVThemeMode = (
  rawMode?: string | null,
  legacyLightTheme = false,
): TVThemeMode => {
  if (rawMode === 'dark' || rawMode === 'light' || rawMode === 'system') return rawMode
  return legacyLightTheme ? 'light' : 'dark'
}

/** 结合系统颜色方案解析当前实际生效的外观（dark | light） */
export const resolveEffectiveTVTheme = (
  mode: TVThemeMode,
  systemScheme?: 'light' | 'dark' | null,
): 'light' | 'dark' => {
  if (mode === 'light') return 'light'
  if (mode === 'dark') return 'dark'
  return systemScheme === 'light' ? 'light' : 'dark'
}

export interface TVPalette {
  isLight: boolean
  bgDeep: string
  text: string
  subtext: string
  dimText: string
  accent: string
  accentText: string
  accentBg: string
  accentBorder: string
  glass: string
  glassAccent: string
  glassAccentBorder: string
  panelBg: string
  cardBg: string
  rowBg: string
  subtleBg: string
  pillBg: string
  pillActiveBg: string
  pillActiveBorder: string
  border: string
  line: string
  dangerText: string
  dangerBg: string
  dangerBorder: string
  warnText: string
  warnBg: string
  warnBorder: string
  /** 按钮 / 顶栏 Tab / 筛选胶囊 / 键盘按键 / 弹窗按钮获焦样式 */
  focusBg: string
  focusText: string
  focusSubtext: string
  focusAccent: string
  focusBorder: string
  focusRing: string
  /** 大卡片 / 歌曲行 / 榜单卡 / 歌手卡 / 设置偏好行获焦样式（浅色悬浮纯白+亮蓝环，深色经典纯白抬升） */
  focusSurfaceBg: string
  focusSurfaceBorder: string
  focusSurfaceText: string
  focusSurfaceSubtext: string
  focusSurfaceAccent: string
  focusSurfacePillBg: string
  focusSurfacePillBorder: string
  focusSurfacePillText: string
  focusDangerBg: string
  focusWarnBg: string
  focusWarnText: string
  modalBackdrop: string
  modalCardBg: string
  inputBg: string
  trackOff: string
  trackOffFocused: string
  thumbOff: string
  coverSurface: string
  tabInactiveText: string
  tabActiveBg: string
  tabActiveBorder: string
  posterTitle: string
  posterTitleFocused: string
}

export const TV_DARK_PALETTE: TVPalette = {
  isLight: false,
  bgDeep: '#070911',
  text: '#F5F7FA',
  subtext: '#B4BCCB',
  dimText: '#788296',
  accent: '#4DA3FF',
  accentText: '#8CC5FF',
  accentBg: 'rgba(77,163,255,0.18)',
  accentBorder: 'rgba(77,163,255,0.48)',
  glass: 'rgba(255,255,255,0.085)',
  glassAccent: 'rgba(130,162,216,0.14)',
  glassAccentBorder: 'rgba(176,208,255,0.26)',
  panelBg: 'rgba(14,18,30,0.62)',
  cardBg: 'rgba(255,255,255,0.072)',
  rowBg: 'rgba(255,255,255,0.055)',
  subtleBg: 'rgba(255,255,255,0.048)',
  pillBg: 'rgba(255,255,255,0.09)',
  pillActiveBg: 'rgba(77,163,255,0.22)',
  pillActiveBorder: 'rgba(77,163,255,0.56)',
  border: 'rgba(255,255,255,0.14)',
  line: 'rgba(255,255,255,0.10)',
  dangerText: '#FFD1D1',
  dangerBg: 'rgba(255,95,95,0.16)',
  dangerBorder: 'rgba(255,95,95,0.44)',
  warnText: '#FFE4A8',
  warnBg: 'rgba(245,196,81,0.16)',
  warnBorder: 'rgba(245,196,81,0.42)',
  focusBg: '#F7F9FC',
  focusText: '#0B101B',
  focusSubtext: '#475569',
  focusAccent: '#0066E6',
  focusBorder: '#FFFFFF',
  focusRing: '#FFFFFF',
  focusSurfaceBg: '#F7F9FC',
  focusSurfaceBorder: '#FFFFFF',
  focusSurfaceText: '#0B101B',
  focusSurfaceSubtext: '#475569',
  focusSurfaceAccent: '#0066E6',
  focusSurfacePillBg: 'rgba(11,16,27,0.10)',
  focusSurfacePillBorder: 'rgba(11,16,27,0.16)',
  focusSurfacePillText: '#0B101B',
  focusDangerBg: '#FF4D4F',
  focusWarnBg: '#F5C451',
  focusWarnText: '#0B101B',
  modalBackdrop: 'rgba(2,4,10,0.82)',
  modalCardBg: 'rgba(18,22,34,0.97)',
  inputBg: 'rgba(255,255,255,0.085)',
  trackOff: 'rgba(255,255,255,0.18)',
  trackOffFocused: 'rgba(11,16,27,0.22)',
  thumbOff: 'rgba(245,247,250,0.72)',
  coverSurface: 'rgba(140,164,204,0.15)',
  tabInactiveText: 'rgba(245,247,250,0.72)',
  tabActiveBg: 'rgba(255,255,255,0.14)',
  tabActiveBorder: 'rgba(255,255,255,0.24)',
  posterTitle: 'rgba(245,247,250,0.90)',
  posterTitleFocused: '#FFFFFF',
}

export const TV_LIGHT_PALETTE: TVPalette = {
  isLight: true,
  bgDeep: '#F2F4F8',
  text: '#141824',
  subtext: '#4B5568',
  dimText: '#717C90',
  accent: '#007AFF',
  accentText: '#0062D6',
  accentBg: 'rgba(0,122,255,0.10)',
  accentBorder: 'rgba(0,122,255,0.30)',
  glass: 'rgba(255,255,255,0.68)',
  glassAccent: 'rgba(240,247,255,0.82)',
  glassAccentBorder: 'rgba(0,122,255,0.22)',
  panelBg: 'rgba(255,255,255,0.64)',
  cardBg: 'rgba(255,255,255,0.74)',
  rowBg: 'rgba(255,255,255,0.70)',
  subtleBg: 'rgba(255,255,255,0.52)',
  pillBg: 'rgba(255,255,255,0.82)',
  pillActiveBg: 'rgba(0,122,255,0.13)',
  pillActiveBorder: 'rgba(0,122,255,0.38)',
  border: 'rgba(15,23,42,0.09)',
  line: 'rgba(15,23,42,0.07)',
  dangerText: '#C62828',
  dangerBg: 'rgba(229,57,53,0.10)',
  dangerBorder: 'rgba(229,57,53,0.30)',
  warnText: '#B45309',
  warnBg: 'rgba(217,119,6,0.11)',
  warnBorder: 'rgba(217,119,6,0.32)',
  // 按钮 / 顶栏 / 筛选胶囊 / 键盘按键：清澈 Apple Blue 高亮，告别浅色黑块
  focusBg: '#007AFF',
  focusText: '#FFFFFF',
  focusSubtext: 'rgba(255,255,255,0.86)',
  focusAccent: '#FFFFFF',
  focusBorder: '#66B2FF',
  focusRing: '#007AFF',
  // 大卡片 / 列表行 / 设置与偏好行：悬浮纯白 + 鲜明苹果蓝高光边框，干净通透
  focusSurfaceBg: '#FFFFFF',
  focusSurfaceBorder: '#007AFF',
  focusSurfaceText: '#0F172A',
  focusSurfaceSubtext: '#475569',
  focusSurfaceAccent: '#007AFF',
  focusSurfacePillBg: 'rgba(0,122,255,0.11)',
  focusSurfacePillBorder: 'rgba(0,122,255,0.34)',
  focusSurfacePillText: '#0062D6',
  focusDangerBg: '#E53935',
  focusWarnBg: '#F59E0B',
  focusWarnText: '#0B101B',
  modalBackdrop: 'rgba(15,23,42,0.38)',
  modalCardBg: 'rgba(255,255,255,0.97)',
  inputBg: 'rgba(255,255,255,0.86)',
  trackOff: 'rgba(15,23,42,0.16)',
  trackOffFocused: 'rgba(15,23,42,0.22)',
  thumbOff: '#FFFFFF',
  coverSurface: 'rgba(226,232,240,0.86)',
  tabInactiveText: '#4B5568',
  tabActiveBg: 'rgba(0,122,255,0.12)',
  tabActiveBorder: 'rgba(0,122,255,0.32)',
  posterTitle: '#141824',
  posterTitleFocused: '#0062D6',
}

export const getTVPalette = (isLight: boolean): TVPalette => (
  isLight ? TV_LIGHT_PALETTE : TV_DARK_PALETTE
)
