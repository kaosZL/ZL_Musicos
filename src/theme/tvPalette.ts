/**
 * TV 全局深色 / 浅色外观色板（纯逻辑、零 React Native 依赖，供全端组件与单测共用）。
 *
 * 设计要点（对齐 Apple tvOS Dark / Light Appearance）：
 * - 深色模式：纯白高对比获焦底（#F7F8FB）+ 深墨黑文字（#0A0D15）
 * - 浅色模式：深墨黑高对比获焦底（#0F172A）+ 纯白文字（#FFFFFF）+ 亮蓝外环（#1D4ED8），
 *   避免在浅白界面上用白色获焦底导致 3 米外看不见焦点。
 */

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
  focusBg: string
  focusText: string
  focusSubtext: string
  focusAccent: string
  focusRing: string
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
  bgDeep: '#060810',
  text: '#F7F8FB',
  subtext: '#C4C9D4',
  dimText: '#7D8493',
  accent: '#8AADFF',
  accentText: '#D8E6FF',
  accentBg: 'rgba(138,173,255,0.20)',
  accentBorder: 'rgba(138,173,255,0.52)',
  glass: 'rgba(255,255,255,0.082)',
  glassAccent: 'rgba(145,164,196,0.13)',
  glassAccentBorder: 'rgba(216,230,255,0.24)',
  panelBg: 'rgba(10,14,24,0.58)',
  cardBg: 'rgba(255,255,255,0.068)',
  rowBg: 'rgba(20,24,36,0.55)',
  subtleBg: 'rgba(255,255,255,0.045)',
  pillBg: 'rgba(255,255,255,0.075)',
  pillActiveBg: 'rgba(138,173,255,0.22)',
  pillActiveBorder: 'rgba(138,173,255,0.52)',
  border: 'rgba(255,255,255,0.16)',
  line: 'rgba(255,255,255,0.12)',
  dangerText: '#FFD2D2',
  dangerBg: 'rgba(255,107,107,0.16)',
  dangerBorder: 'rgba(255,107,107,0.42)',
  warnText: '#FFE7B3',
  warnBg: 'rgba(241,195,109,0.16)',
  warnBorder: 'rgba(241,195,109,0.42)',
  focusBg: '#F7F8FB',
  focusText: '#0A0D15',
  focusSubtext: '#475569',
  focusAccent: '#1D4ED8',
  focusRing: '#FFFFFF',
  focusDangerBg: '#FF5B5B',
  focusWarnBg: '#F5C451',
  focusWarnText: '#0A0D15',
  modalBackdrop: 'rgba(2,4,10,0.82)',
  modalCardBg: 'rgba(18,21,32,0.98)',
  inputBg: 'rgba(255,255,255,0.08)',
  trackOff: 'rgba(255,255,255,0.18)',
  trackOffFocused: 'rgba(15,23,42,0.22)',
  thumbOff: 'rgba(247,248,251,0.68)',
  coverSurface: 'rgba(145,164,196,0.14)',
  tabInactiveText: 'rgba(247,248,251,0.72)',
  tabActiveBg: 'rgba(255,255,255,0.14)',
  tabActiveBorder: 'rgba(255,255,255,0.22)',
  posterTitle: 'rgba(247,248,251,0.88)',
  posterTitleFocused: '#FFFFFF',
}

export const TV_LIGHT_PALETTE: TVPalette = {
  isLight: true,
  bgDeep: '#EDF1F8',
  text: '#0F172A',
  subtext: '#475569',
  dimText: '#64748B',
  accent: '#2563EB',
  accentText: '#1D4ED8',
  accentBg: 'rgba(37,99,235,0.11)',
  accentBorder: 'rgba(37,99,235,0.36)',
  glass: 'rgba(255,255,255,0.82)',
  glassAccent: 'rgba(239,246,255,0.92)',
  glassAccentBorder: 'rgba(37,99,235,0.22)',
  panelBg: 'rgba(255,255,255,0.88)',
  cardBg: 'rgba(255,255,255,0.80)',
  rowBg: 'rgba(255,255,255,0.74)',
  subtleBg: 'rgba(15,23,42,0.045)',
  pillBg: 'rgba(15,23,42,0.06)',
  pillActiveBg: 'rgba(37,99,235,0.14)',
  pillActiveBorder: 'rgba(37,99,235,0.42)',
  border: 'rgba(15,23,42,0.12)',
  line: 'rgba(15,23,42,0.09)',
  dangerText: '#B91C1C',
  dangerBg: 'rgba(220,38,38,0.10)',
  dangerBorder: 'rgba(220,38,38,0.32)',
  warnText: '#B45309',
  warnBg: 'rgba(217,119,6,0.12)',
  warnBorder: 'rgba(217,119,6,0.34)',
  focusBg: '#0F172A',
  focusText: '#FFFFFF',
  focusSubtext: '#CBD5E1',
  focusAccent: '#93C5FD',
  focusRing: '#2563EB',
  focusDangerBg: '#DC2626',
  focusWarnBg: '#D97706',
  focusWarnText: '#FFFFFF',
  modalBackdrop: 'rgba(15,23,42,0.46)',
  modalCardBg: '#FFFFFF',
  inputBg: 'rgba(15,23,42,0.06)',
  trackOff: 'rgba(15,23,42,0.18)',
  trackOffFocused: 'rgba(255,255,255,0.30)',
  thumbOff: '#FFFFFF',
  coverSurface: '#E2E8F0',
  tabInactiveText: '#475569',
  tabActiveBg: 'rgba(37,99,235,0.13)',
  tabActiveBorder: 'rgba(37,99,235,0.34)',
  posterTitle: '#0F172A',
  posterTitleFocused: '#1D4ED8',
}

export const getTVPalette = (isLight: boolean): TVPalette => (
  isLight ? TV_LIGHT_PALETTE : TV_DARK_PALETTE
)
