import { memo, type PropsWithChildren } from 'react'
import TVAppleScaffold from './TVAppleScaffold'
import { usePlayerMusicInfo } from '@/store/player/hook'

/**
 * 独立二级屏（非 embedded 单容器保活模式）专用的背景容器：
 * 仅在独立屏挂载时订阅 usePlayerMusicInfo()，避免 5 个隐藏保活 Tab
 * 在切歌时跟随无谓重渲染。
 */
const TVStandaloneTabScaffold = ({ children }: PropsWithChildren) => {
  const musicInfo = usePlayerMusicInfo()
  return (
    <TVAppleScaffold image={musicInfo.pic}>
      {children}
    </TVAppleScaffold>
  )
}

export default memo(TVStandaloneTabScaffold)
