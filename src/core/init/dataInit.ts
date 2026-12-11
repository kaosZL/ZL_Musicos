// import { getPlayInfo } from '@/utils/data'
// import { log } from '@/utils/log'
import { init as musicSdkInit } from '@/utils/musicSdk'
import { getUserLists, setUserList } from '@/core/list'
import { setNavActiveId } from '../common'
import { getViewPrevState } from '@/utils/data'
import { bootLog } from '@/utils/bootLog'
import { getDislikeInfo, setDislikeInfo } from '@/core/dislikeList'
import { unlink } from '@/utils/fs'
import { TEMP_FILE_PATH } from '@/utils/tools'
import { getCachedIsTV } from '@/utils/tvMode'

export default async(appSetting: LX.AppSetting) => {
  void musicSdkInit() // 初始化音乐sdk
  bootLog('User list init...')
  const [userLists, dislikeInfo] = await Promise.all([
    getUserLists(),
    getDislikeInfo(),
  ])
  setUserList(userLists) // 获取用户列表
  setDislikeInfo(dislikeInfo) // 获取不喜欢列表
  bootLog('User list inited.')
  if (!getCachedIsTV()) {
    setNavActiveId((await getViewPrevState()).id)
  }
  void unlink(TEMP_FILE_PATH)
}
