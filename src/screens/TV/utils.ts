import { popToRoot } from '@/navigation'
import { pushTVHistoryScreen, pushTVMyListScreen, pushTVPreferencesScreen, pushTVSearchScreen, pushTVSettingsScreen } from '@/navigation/navigation'
import type { TVTabItem } from '@/components/TV/TVTopTabs'
import type { TVStartupTab } from './tvPreferences'
import { dot, tvText } from './labels'

type TVMusicLike = Partial<LX.Music.MusicInfo> & Partial<LX.Player.MusicInfo>

const emptyMusicInfo: TVMusicLike = {}

const sourceNames: Record<string, string> = {
  // 洛雪惯例的两字母缩写（KW/KG/TX/WY/MG）——平台全名直显有商标风险（v1.9.25 老板要求）
  kw: 'KW',
  kg: 'KG',
  tx: 'TX',
  wy: 'WY',
  mg: 'MG',
  local: tvText.local,
  tv_preset_juhe: tvText.aggregateSource,
  tv_preset_huibq: `Huibq${dot}${tvText.source}`,
  tv_preset_grass: `Grass${dot}${tvText.source}`,
  tv_preset_flower: `Flower${dot}${tvText.source}`,
}

/**
 * 顶部导航 6-Tab（单容器按 OK 确认切换模式：←/→ 仅移动高亮光标，按 OK 才切换并进入对应页面）。
 * - 传入 onSelectTab（主壳单容器模式）：所有 Tab 响应 OK/点击（已激活 Tab 按 OK 直接进内容区首焦点）；
 * - 未传 onSelectTab（独立屏兼容模式）：保留原 popToRoot / push 路由，当前屏 Tab 标记 noop。
 */
export const createTVTabs = (
  componentId: string,
  currentId?: string,
  onSelectTab?: (tabId: TVStartupTab) => void,
): TVTabItem[] => {
  if (onSelectTab) {
    return [
      { id: 'home', label: tvText.recommend, onPress: () => { onSelectTab('home') } },
      { id: 'new', label: tvText.musicHall, onPress: () => { onSelectTab('new') } },
      { id: 'mylist', label: tvText.mySonglistsNav, onPress: () => { onSelectTab('mylist') } },
      { id: 'search', label: tvText.search, onPress: () => { onSelectTab('search') } },
      { id: 'preferences', label: tvText.preferences, onPress: () => { onSelectTab('preferences') } },
      { id: 'settings', label: tvText.settings, onPress: () => { onSelectTab('settings') } },
    ]
  }
  return [
    { id: 'home', label: tvText.recommend, noop: currentId === 'home', onPress: () => { void popToRoot(componentId) } },
    { id: 'new', label: tvText.musicHall, noop: currentId === 'new', onPress: () => { pushTVHistoryScreen(componentId) } },
    { id: 'mylist', label: tvText.mySonglistsNav, noop: currentId === 'mylist', onPress: () => { pushTVMyListScreen(componentId) } },
    { id: 'search', label: tvText.search, noop: currentId === 'search', onPress: () => { pushTVSearchScreen(componentId) } },
    { id: 'preferences', label: tvText.preferences, noop: currentId === 'preferences', onPress: () => { pushTVPreferencesScreen(componentId) } },
    { id: 'settings', label: tvText.settings, noop: currentId === 'settings', onPress: () => { pushTVSettingsScreen(componentId) } },
  ]
}

export const normalizeMusicInfo = (musicInfo?: LX.Player.PlayMusic | LX.Player.MusicInfo | LX.Music.MusicInfo | null) => {
  if (!musicInfo) return emptyMusicInfo
  return ('progress' in musicInfo ? musicInfo.metadata.musicInfo : musicInfo) as TVMusicLike
}

export const getAlbumName = (musicInfo?: TVMusicLike | null) => musicInfo?.meta?.albumName ?? musicInfo?.album ?? ''

export const getMusicSubtitle = (musicInfo?: TVMusicLike | null) => {
  const singer = musicInfo?.singer ?? tvText.unknownSinger
  const album = getAlbumName(musicInfo)
  const source = getSourceName(musicInfo?.source)
  return album ? `${singer}${dot}${album}` : `${singer}${dot}${source}`
}

export const getSourceName = (source?: string | null) => source ? sourceNames[source] ?? source.toUpperCase() : tvText.aggregateSource

export const getPlayModeName = (mode?: LX.AppSetting['player.togglePlayMethod']) => {
  switch (mode) {
    case 'random': return tvText.random
    case 'singleLoop': return tvText.singleLoop
    case 'listLoop': return tvText.listLoop
    case 'list': return tvText.orderPlay
    case 'none': return tvText.stopAfterPlay
    default: return tvText.listLoop
  }
}

export const getModeLabel = (mode?: LX.AppSetting['player.togglePlayMethod']) => getPlayModeName(mode)

export const getMusicImage = (music?: TVMusicLike | null) => {
  if (!music) return null
  const imageInfo = music as TVMusicLike & { pic?: string | null, img?: string | null }
  return imageInfo.pic ?? imageInfo.img ?? imageInfo.meta?.picUrl ?? null
}
