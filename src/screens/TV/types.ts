import type { BoardItem } from '@/store/leaderboard/state'
import type { ListInfoItem } from '@/store/songlist/state'
import type { TVAlbumSummary, TVSingerSource } from '@/core/tvSinger'

export type TVDetailPayload =
  | {
    type: 'board'
    id: string
    source: LX.OnlineSource
    title: string
    subtitle?: string
    cover?: string | null
    playCount?: string
    board: BoardItem
  }
  | {
    type: 'songlist'
    id: string
    source: LX.OnlineSource
    title: string
    subtitle?: string
    songlist: ListInfoItem
  }
  | {
    type: 'album'
    id: string
    source: TVSingerSource
    title: string
    subtitle?: string
    cover?: string | null
    album: TVAlbumSummary
  }
  | {
    type: 'userlist'
    id: string
    title: string
    subtitle?: string
    source?: LX.OnlineSource
    userlist: LX.List.UserListInfo
  }
  | {
    type: 'recent'
    id: 'tv_recent_plays'
    title: string
    subtitle?: string
  }

export interface TVSingerPayload {
  /** 已知歌手 ID（tx: singer_mid，wy: 数字 ID 字符串）；缺省时按 name 实时检索 */
  id?: string
  source?: TVSingerSource
  name: string
  avatar?: string
  musicCount?: number
  albumCount?: number
  /** 来源面包屑提示，如「音乐馆 · 歌手」或「歌曲详情」 */
  from?: string
}
