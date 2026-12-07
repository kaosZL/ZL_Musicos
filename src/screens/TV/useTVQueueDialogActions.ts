import { useCallback, useState } from 'react'
import { addListMusics, clearListMusics, getListMusics, removeListMusics } from '@/core/list'
import { extractPrimarySingerName } from '@/core/tvSinger'
import { getUserLists } from '@/utils/listManage'
import { LIST_IDS } from '@/config/constant'
import { pushTVSingerScreen } from '@/navigation/navigation'
import { resolveDismissedDialogRequest, type TVDialogButtonConfig, type TVDialogRequest } from '@/components/TV/TVDialog'

/**
 * 播放列表（队列管理页 & 播放页侧边抽屉）共用的二级操作弹窗逻辑：
 * - 单曲长按菜单：加入我的歌单 / 查看歌手 / 从播放列表删除 / 取消（统一纵向操作表）
 * - 选择目标歌单弹窗：我的收藏 + 自建歌单 + 位置切换 + 取消（6+ 项自动走 2 列等宽网格）
 * - 清空列表二次确认：左「取消」右「清空(danger, autoFocus)」（统一 50/50 横排）
 */
export const useTVQueueDialogActions = (componentId: string) => {
  const [localDialog, setLocalDialog] = useState<TVDialogRequest | null>(null)
  const [addPosition, setAddPosition] = useState<'top' | 'bottom'>('top')

  const dismissLocalDialog = useCallback(() => {
    setLocalDialog(prev => {
      prev?.onDismiss?.()
      return null
    })
  }, [])

  const handleDismissDialog = useCallback((closing: TVDialogRequest | null) => {
    setLocalDialog(prev => resolveDismissedDialogRequest(prev, closing))
    closing?.onDismiss?.()
  }, [])

  const handleAddToSonglist = useCallback(async(
    listId: string,
    musicInfos: LX.Music.MusicInfo[],
    label: string,
    position: 'top' | 'bottom' = 'top',
  ) => {
    try {
      const before = await getListMusics(listId)
      const beforeIds = new Set(before.map(m => m.id))
      const alreadyCount = musicInfos.filter(m => beforeIds.has(m.id)).length
      await addListMusics(listId, musicInfos, position === 'top' ? 'top' : 'bottom')
      const after = await getListMusics(listId)
      const afterIds = new Set(after.map(m => m.id))
      const newlyLanded = musicInfos.filter(m => afterIds.has(m.id) && !beforeIds.has(m.id)).length
      if (newlyLanded === 0 && alreadyCount === musicInfos.length) {
        setLocalDialog({
          title: '无需重复添加',
          message: `「${label}」的 ${musicInfos.length} 首都已在这个歌单里（现共 ${after.length} 首）`,
          buttons: [{ label: '确定', tone: 'primary' }],
        })
        return
      }
      if (newlyLanded + alreadyCount < musicInfos.length) {
        setLocalDialog({
          title: '部分未写入',
          message: `${musicInfos.length - newlyLanded - alreadyCount} 首未写入，歌单现共 ${after.length} 首，可到「我的歌单」核对`,
          buttons: [{ label: '确定', tone: 'primary' }],
        })
        return
      }
      setLocalDialog({
        title: '添加成功',
        message: `已添加 ${newlyLanded} 首${alreadyCount ? `（${alreadyCount} 首已存在跳过）` : ''}，歌单现共 ${after.length} 首`,
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    } catch (err) {
      setLocalDialog({
        title: '添加失败',
        message: err instanceof Error ? err.message : '未知错误',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }, [])

  const openSonglistPicker = useCallback(async(
    musicInfos: LX.Music.MusicInfo[],
    label: string,
    nextPosition?: 'top' | 'bottom',
  ) => {
    if (!musicInfos.length) return
    try {
      const lists = await getUserLists()
      const loveCount = (await getListMusics(LIST_IDS.LOVE)).length
      const maxButtons = 5
      const start = Math.max(0, lists.length - maxButtons)
      const visible = lists.slice(start)
      const counted = await Promise.all(visible.map(async(list) => ({
        id: list.id,
        name: list.name,
        count: (await getListMusics(list.id)).length,
      })))
      const position = nextPosition ?? addPosition
      const positionLabel = position === 'top' ? '最前（新歌置顶）' : '末尾'
      setLocalDialog({
        title: '选择要添加到的歌单',
        message: `将「${label}」${musicInfos.length > 1 ? `（${musicInfos.length} 首）` : ''}添加到【${positionLabel}】${lists.length > visible.length ? `，共 ${lists.length} 个歌单仅列出最近 ${visible.length} 个` : ''}`,
        buttons: [
          {
            label: `❤ 我的收藏（${loveCount} 首）`,
            tone: 'primary',
            onPress: () => { void handleAddToSonglist(LIST_IDS.LOVE, musicInfos, label, position) },
          },
          ...counted.map(item => ({
            label: `${item.name}（${item.count} 首）`,
            tone: 'primary' as const,
            onPress: () => { void handleAddToSonglist(item.id, musicInfos, label, position) },
          })),
          {
            label: `位置：改为加到${position === 'top' ? '末尾' : '最前'}`,
            tone: 'dark',
            onPress: () => {
              const toggled = position === 'top' ? 'bottom' : 'top'
              setAddPosition(toggled)
              void openSonglistPicker(musicInfos, label, toggled)
            },
          },
          { label: '取消', tone: 'dark', fullWidth: true },
        ],
      })
    } catch {
      setLocalDialog({
        title: '获取歌单失败',
        message: '无法读取歌单列表',
        buttons: [{ label: '确定', tone: 'primary' }],
      })
    }
  }, [addPosition, handleAddToSonglist])

  const openTrackActionMenu = useCallback((item: LX.Music.MusicInfo, from = '播放列表', onBeforeNavigate?: () => void) => {
    const primarySinger = extractPrimarySingerName(item.singer)
    const buttons: TVDialogButtonConfig[] = [
      {
        label: '加入我的歌单',
        tone: 'primary',
        onPress: () => { void openSonglistPicker([item], item.name ?? '未知歌曲') },
      },
    ]
    if (primarySinger) {
      buttons.push({
        label: `查看歌手：${primarySinger}`,
        tone: 'dark',
        onPress: () => {
          onBeforeNavigate?.()
          pushTVSingerScreen(componentId, {
            name: primarySinger,
            source: item.source === 'wy' ? 'wy' : 'tx',
            from,
          })
        },
      })
    }
    buttons.push(
      {
        label: '从播放列表删除',
        tone: 'danger',
        onPress: () => { void removeListMusics(LIST_IDS.TEMP, [item.id]) },
      },
      { label: '取消', tone: 'dark' },
    )
    setLocalDialog({
      title: item.name ?? '未知歌曲',
      message: item.singer ? `${item.singer} · 选择要执行的操作` : '选择要执行的操作',
      buttons,
    })
  }, [componentId, openSonglistPicker])

  const openClearQueueConfirm = useCallback((totalCount: number) => {
    if (totalCount <= 0) return
    setLocalDialog({
      title: '清空播放列表',
      message: `确定清空全部 ${totalCount} 首歌曲吗？`,
      buttons: [
        { label: '取消', tone: 'dark' },
        {
          label: '清空',
          tone: 'danger',
          autoFocus: true,
          onPress: () => { void clearListMusics([LIST_IDS.TEMP]) },
        },
      ],
    })
  }, [])

  return {
    localDialog,
    dismissLocalDialog,
    handleDismissDialog,
    openSonglistPicker,
    openTrackActionMenu,
    openClearQueueConfirm,
  }
}
