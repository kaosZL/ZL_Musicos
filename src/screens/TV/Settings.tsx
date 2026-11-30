import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type MutableRefObject } from 'react'
import { Image, Pressable, ScrollView, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVButton from '@/components/TV/TVButton'
import TVSettingsPane from '@/components/TV/TVSettingsPane'
import { showTVDialog, isTVDialogVisible, type TVDialogButtonConfig } from '@/components/TV/TVDialog'
import Focusable from '@/components/TV/Focusable'
import { tvColors, tvSize } from '@/theme/tv'
import { useSettingValue } from '@/store/setting/hook'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useMyList } from '@/store/list/hook'
import { useStatus, useUserApiList } from '@/store/userApi/hook'
import syncState from '@/store/sync/state'
import apiSourceInfo from '@/utils/musicSdk/api-source-info'
import { LIST_IDS } from '@/config/constant'
import { resolveFallbackApiSource, setApiSource } from '@/core/apiSource'
import { updateSetting } from '@/core/common'
import { debugLog, generateQRCodeBase64, onTVRemoteEvent } from '@/utils/nativeModules/utils'
import { removeUserApi, setUserApiAllowShowUpdateAlert } from '@/core/userApi'
import { confirmDialog } from '@/utils/tools'
import { startTvLanSession, stopTvLanSession, subscribeTvLanSession } from '@/core/tvLan'
import { TV_PRESET_USER_API_CANDIDATES } from '@/config/tvPresetUserApi'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { focusTVTargetByRef, getActiveTVFocusScope, isActiveTVFocusScope, setTVDialogActive } from '@/components/TV/tvFocusManager'
import { registerTVBack } from '@/components/TV/tvBackManager'
import { pushTVPlayerScreen } from '@/navigation/navigation'
import { useNavigationComponentDidAppear, useNavigationComponentDidDisappear } from '@/navigation/hooks'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { dot, tvText } from './labels'
import { createTVTabs, getSourceName } from './utils'
import { TV_CURRENT_VERSION, checkTVUpdate, consumePendingTVUpdateAction, downloadTVUpdate, getDownloadedTVUpdatePath, hasPendingTVUpdateAction, installTVUpdate, type PendingTVUpdateAction, type TVUpdateInfo } from './update'

interface SourceItem {
  id: string
  name: string
  desc?: string
  status?: string
}

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>
type TVUpdateStatus = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'error'
// 原生局域网服务（LanImportServer）是【单例】，生命周期比本页长：
// 一旦起来就会一直跑到 stopServer() 为止。因此同一时刻只能有一个 Settings 实例「拥有」这个会话，
// 否则从设置页再 push 一个设置页时，同一次手机提交会被两个实例各处理一遍（歌单被导入两遍）。
// 这个 token 记录「当前会话的归属实例」。

const settingsScopeIds = new Set<string>()
/** 当前栈顶活动屏是否已经是设置页（防止首页 10s 自动更新弹窗叠推第二层设置页） */
export const isTVSettingsScreenActive = () => {
  const active = getActiveTVFocusScope()
  return !!active && settingsScopeIds.has(active)
}

const DEFAULT_SOURCE_FOCUS_KEY = '__default__'
const getFocusKey = (id: string) => id || DEFAULT_SOURCE_FOCUS_KEY
const getHandleFromMap = (mapRef: MutableRefObject<FocusRefMap>, key?: string | null) => {
  if (!key) return null
  const node = mapRef.current[key]
  return node ? findNodeHandle(node) : null
}
const formatUpdateSize = (size: number) => {
  if (!size || size <= 0) return tvText.unknownSize
  if (size > 1024 * 1024) return `${Math.round(size / 1024 / 1024 * 10) / 10} MB`
  if (size > 1024) return `${Math.round(size / 1024 * 10) / 10} KB`
  return `${size} B`
}
const getUpdateErrorText = (err: unknown) => {
  const message = err instanceof Error ? err.message : ''
  if (message === 'NO_APK_ASSET') return tvText.updateNoPackage
  if (message.startsWith('DOWNLOAD_')) return '更新包下载失败，请稍后重试'
  return tvText.updateFailed
}

// 音乐音质四档（v1.9.23）：写 player.playQuality，核心链路按歌逐首自动降档（getPlayQuality）
const QUALITY_OPTIONS: Array<{ q: LX.Quality, label: string, short: string }> = [
  { q: '128k', label: '流畅 · 128K', short: '流畅' },
  { q: '320k', label: '高清 · 320K', short: '高清' },
  { q: 'flac', label: '无损 · FLAC', short: '无损' },
  { q: 'flac24bit', label: 'Hi-Res · FLAC 24bit', short: 'Hi-Res' },
]
const qualityLabel = (q: LX.Quality) => QUALITY_OPTIONS.find(o => o.q == q)?.label ?? q
const qualityShortLabel = (q: LX.Quality) => QUALITY_OPTIONS.find(o => o.q == q)?.short ?? q
// 当前音源申报的最高音质：global.lx.qualityList 在源初始化时填充（只覆盖使用中的源），
// 未安装/未初始化的源要切过去用一次才知道
const getMaxSupportedQuality = (): LX.Quality | null => {
  const all = new Set<LX.Quality>()
  for (const qs of Object.values(global.lx.qualityList ?? {})) qs?.forEach(q => all.add(q))
  for (let i = QUALITY_OPTIONS.length - 1; i >= 0; i--) {
    if (all.has(QUALITY_OPTIONS[i].q)) return QUALITY_OPTIONS[i].q
  }
  return null
}

function TVSettings({ componentId }: { componentId: string }) {
  const apiSource = useSettingValue('common.apiSource')
  const playQuality = useSettingValue('player.playQuality')
  const removedSources = useSettingValue('common.tvRemovedSources')
  const alertsMigrated = useSettingValue('common.tvUpdateAlertsOffMigrated')
  const musicInfo = usePlayerMusicInfo()
  const userApiList = useUserApiList()
  const apiStatus = useStatus()
  const [openedForUpdate] = useState(() => hasPendingTVUpdateAction())
  const [importMessage, setImportMessage] = useState('')
  const [updateStatus, setUpdateStatus] = useState<TVUpdateStatus>('idle')
  const [updateInfo, setUpdateInfo] = useState<TVUpdateInfo | null>(null)
  const [updateProgress, setUpdateProgress] = useState({ total: 0, current: 0 })
  const [updateMessage, setUpdateMessage] = useState('')
  const updateStatusRef = useRef<TVUpdateStatus>('idle')
  updateStatusRef.current = updateStatus
  const mountedRef = useRef(true)
  const updatePaneYRef = useRef(0)
  const focusUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const firstSourceFocus = useTVFocusRef()
  const qualityButtonFocus = useTVFocusRef()
  const updateButtonFocus = useTVFocusRef()
  const sourceRefs = useRef<FocusRefMap>({})
  const [qrImage, setQrImage] = useState('')
  // 二维码对应的完整网址（含一次性 token）：显示在二维码下方——
  // 电脑模拟器测试时网络是 NAT 隔离的（手机扫了也连不进模拟器），可在电脑上
  // `adb forward tcp:9527 tcp:9527` 后用浏览器直接打开；也是扫码失败的兜底入口
  const [qrUrl, setQrUrl] = useState('')
  const [lanRunning, setLanRunning] = useState(false)
  const lanButtonFocus = useTVFocusRef()
  const sourceScrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const rightScrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const sourceLayoutRef = useRef<Record<string, number>>({})
  const settingsFocusRefresh = useTVFocusRefresh()
  // 顶部导航接线契约：音源列表首项按上直达导航栏
  const activeTabFocus = useRef<FocusNode>(null)
  const getActiveTabHandle = () => (activeTabFocus.current ? findNodeHandle(activeTabFocus.current) : null)

  useEffect(() => {
    mountedRef.current = true
    settingsScopeIds.add(componentId)
    return () => {
      mountedRef.current = false
      settingsScopeIds.delete(componentId)
      if (focusUpdateTimerRef.current) clearTimeout(focusUpdateTimerRef.current)
    }
  }, [componentId])

  useTVNavigationBack(componentId)
  useTVRemoteActions({ playPause: () => { if (musicInfo.id) pushTVPlayerScreen(componentId) } }, componentId)

  useEffect(() => {
    if (alertsMigrated || !userApiList.length) return
    updateSetting({ 'common.tvUpdateAlertsOffMigrated': true })
    for (const api of userApiList) {
      if (api.allowShowUpdateAlert) void setUserApiAllowShowUpdateAlert(api.id, false)
    }
  }, [alertsMigrated, userApiList])

  const defaultSources = useMemo<SourceItem[]>(() => apiSourceInfo.filter(item => !removedSources.includes(item.id)).map(item => ({
    id: item.id,
    name: getSourceName(item.id) || item.name,
    desc: item.disabled ? tvText.unavailable : tvText.builtinSource,
    status: item.disabled ? tvText.unavailable : tvText.available,
  })), [removedSources])

  const presetSources = useMemo<SourceItem[]>(() => TV_PRESET_USER_API_CANDIDATES.filter(item => !removedSources.includes(item.id)).map(item => ({
    id: item.id,
    name: getSourceName(item.id),
    desc: `TV ${tvText.preset}${tvText.userApi}`,
    status: apiSource === item.id ? (apiStatus.status ? tvText.loaded : apiStatus.message === 'initing' ? tvText.loading : tvText.loadFailed) : tvText.preset,
  })), [apiSource, apiStatus.message, apiStatus.status, removedSources])

  // 不再插入 id='' 的伪「聚合音源」占位项（底层 apiSource='' 是未选源，选了所有歌必报 Api is not found）
  const baseSources = useMemo<SourceItem[]>(() => ([
    ...presetSources,
    ...defaultSources,
  ]), [defaultSources, presetSources])

  const userApiById = useMemo(() => new Map(userApiList.map(item => [item.id, item])), [userApiList])
  const allSources = useMemo<SourceItem[]>(() => [
    ...userApiList.map(item => ({
      id: item.id,
      name: item.name,
      desc: item.version ? `${tvText.userApi}${dot}v${item.version}` : tvText.userApi,
      status: apiSource === item.id ? (apiStatus.status ? tvText.loaded : apiStatus.message === 'initing' ? tvText.loading : tvText.loadFailed) : '',
    })),
    ...baseSources,
  ], [apiSource, apiStatus.message, apiStatus.status, baseSources, userApiList])

  const bindFocusRef = (mapRef: MutableRefObject<FocusRefMap>, key: string, syncFirstSource = false) => (node: FocusNode) => {
    mapRef.current[key] = node
    if (syncFirstSource) firstSourceFocus.ref.current = node as any
  }
  const getSourceHandle = (id?: string | null) => getHandleFromMap(sourceRefs, id ? getFocusKey(id) : null)
  const updateProgressText = useMemo(() => {
    if (updateStatus !== 'downloading' && updateStatus !== 'downloaded') return ''
    if (!updateProgress.total) return formatUpdateSize(updateProgress.current)
    const percent = Math.min(100, Math.round(updateProgress.current / updateProgress.total * 100))
    return `${percent}%${dot}${formatUpdateSize(updateProgress.current)} / ${formatUpdateSize(updateProgress.total)}`
  }, [updateProgress, updateStatus])
  const updateButtonLabel = useMemo(() => {
    switch (updateStatus) {
      case 'checking':
        return tvText.checkingUpdate
      case 'available':
        return tvText.downloadUpdate
      case 'downloading':
        return updateProgressText ? `${tvText.downloadingUpdate}${dot}${updateProgressText}` : tvText.downloadingUpdate
      case 'downloaded':
        return tvText.installUpdate
      case 'installing':
        return tvText.installingUpdate
      default:
        return tvText.checkUpdate
    }
  }, [updateProgressText, updateStatus])

  const handleSourceItemFocus = (key: string) => {
    const targetY = sourceLayoutRef.current[key]
    if (targetY == null) return
    sourceScrollRef.current?.scrollTo({ y: Math.max(0, targetY - 24), animated: true })
  }

  const scrollRightToUpdate = useCallback(() => {
    rightScrollRef.current?.scrollTo({ y: Math.max(0, updatePaneYRef.current - tvSize(12)), animated: true })
  }, [])

  const focusUpdateButton = useCallback(() => {
    const scrollAndFocus = () => {
      if (!mountedRef.current) return
      scrollRightToUpdate()
      if (isActiveTVFocusScope(componentId)) {
        void focusTVTargetByRef(updateButtonFocus.ref.current as FocusNode)
      }
    }
    requestAnimationFrame(scrollAndFocus)
    if (focusUpdateTimerRef.current) clearTimeout(focusUpdateTimerRef.current)
    focusUpdateTimerRef.current = setTimeout(() => {
      focusUpdateTimerRef.current = null
      scrollAndFocus()
    }, 280)
  }, [componentId, scrollRightToUpdate, updateButtonFocus.ref])

  useNavigationComponentDidAppear(componentId, useCallback(() => {
    if (openedForUpdate) focusUpdateButton()
  }, [focusUpdateButton, openedForUpdate]))

  const handleCheckUpdate = async() => {
    updateStatusRef.current = 'checking'
    setUpdateStatus('checking')
    setUpdateMessage('')
    setUpdateProgress({ total: 0, current: 0 })
    try {
      const result = await checkTVUpdate()
      // 若检查在途期间外部触发了自动下载，不覆盖正在进行的下载态
      if (!mountedRef.current || updateStatusRef.current !== 'checking') return
      if (result.hasUpdate && result.info) {
        setUpdateInfo(result.info)
        updateStatusRef.current = 'available'
        setUpdateStatus('available')
        setUpdateMessage(tvText.updateAvailable)
      } else {
        setUpdateInfo(null)
        updateStatusRef.current = 'latest'
        setUpdateStatus('latest')
        setUpdateMessage(tvText.updateLatest)
      }
    } catch (err: unknown) {
      if (!mountedRef.current || updateStatusRef.current !== 'checking') return
      updateStatusRef.current = 'error'
      setUpdateStatus('error')
      setUpdateMessage(getUpdateErrorText(err))
    }
  }

  const handleDownloadUpdate = async(infoOverride?: TVUpdateInfo) => {
    const targetInfo = infoOverride ?? updateInfo
    if (!targetInfo) {
      await handleCheckUpdate()
      return
    }
    if (updateStatusRef.current === 'downloading' || updateStatusRef.current === 'installing') return
    setUpdateInfo(targetInfo)
    updateStatusRef.current = 'downloading'
    setUpdateStatus('downloading')
    setUpdateMessage('正在下载新版本安装包，请稍候…')
    setUpdateProgress({ total: targetInfo.asset.size, current: 0 })
    try {
      await downloadTVUpdate(targetInfo, (total, current) => {
        if (mountedRef.current) setUpdateProgress({ total, current })
      })
      if (!mountedRef.current) return
      updateStatusRef.current = 'downloaded'
      setUpdateStatus('downloaded')
      setUpdateMessage(tvText.updateDownloaded)
      focusUpdateButton()
    } catch (err: unknown) {
      if (!mountedRef.current) return
      updateStatusRef.current = 'error'
      setUpdateStatus('error')
      setUpdateMessage(getUpdateErrorText(err))
      focusUpdateButton()
    }
  }

  const handleInstallUpdate = async() => {
    updateStatusRef.current = 'installing'
    setUpdateStatus('installing')
    setUpdateMessage(tvText.installConfirmTip)
    try {
      await installTVUpdate(getDownloadedTVUpdatePath())
      if (!mountedRef.current) return
      updateStatusRef.current = 'downloaded'
      setUpdateStatus('downloaded')
    } catch (err: unknown) {
      if (!mountedRef.current) return
      updateStatusRef.current = 'error'
      setUpdateStatus('error')
      setUpdateMessage(getUpdateErrorText(err))
    }
  }

  const handleUpdatePress = async() => {
    switch (updateStatus) {
      case 'checking':
      case 'downloading':
      case 'installing':
        return
      case 'available':
        await handleDownloadUpdate()
        return
      case 'downloaded':
        await handleInstallUpdate()
        return
      case 'error':
        if (updateInfo) await handleDownloadUpdate(updateInfo)
        else await handleCheckUpdate()
        return
      default:
        await handleCheckUpdate()
    }
  }

  const applyPendingUpdateRef = useRef<(pending: PendingTVUpdateAction) => void>(() => { })
  applyPendingUpdateRef.current = (pending: PendingTVUpdateAction) => {
    // 若二维码弹层正好打开，先收起避免遮挡更新进度并释放遮罩让路计数
    setLanRunning(false)
    setQrImage('')
    setQrUrl('')
    setUpdateInfo(pending.info)
    focusUpdateButton()
    if (updateStatusRef.current === 'downloading' || updateStatusRef.current === 'installing') return
    if (updateStatusRef.current === 'downloaded' && updateInfo?.version === pending.info.version && getDownloadedTVUpdatePath()) return
    if (pending.autoDownload) {
      void handleDownloadUpdate(pending.info)
      return
    }
    updateStatusRef.current = 'available'
    setUpdateStatus('available')
    setUpdateMessage(tvText.updateAvailable)
  }

  useEffect(() => {
    const initialPending = consumePendingTVUpdateAction()
    if (initialPending) applyPendingUpdateRef.current(initialPending)
    const onPendingUpdate = () => {
      if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
      const pending = consumePendingTVUpdateAction()
      if (pending) applyPendingUpdateRef.current(pending)
    }
    global.app_event.on('tvPendingUpdateReady', onPendingUpdate)
    return () => { global.app_event.off('tvPendingUpdateReady', onPendingUpdate) }
  }, [componentId])

  // 手机互联会话状态（v1.9.25 全局单例化：二维码只是展示窗口，会话独立于本组件存活）
  const [tvLanSession, setTvLanSessionState] = useState({ running: false, url: '', phoneConnected: false })
  useEffect(() => subscribeTvLanSession(setTvLanSessionState), [])
  // 简化语义（v1.9.25 老板拍板）：不跟踪实时在线——扫码连上显示「已连上」后不再变；
  // 只有长按确认退出后显示「已关闭手机互联」，重新打开时复位
  const [everStopped, setEverStopped] = useState(false)

  const handleOpenLanImport = async() => {
    try {
      // 会话的开启/事件处理/快照推送都在全局单例里（src/core/tvLan.ts）；
      // 这里只负责生成并展示二维码。URL 带一次性 token：服务绑 0.0.0.0，没鉴权的话同局域网任意设备都能操作
      const session = await startTvLanSession()
      setEverStopped(false)
      const qr = await generateQRCodeBase64(session.url, 560)
      setQrUrl(session.url)
      setQrImage(qr)
      setLanRunning(true)
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : ''
      const message = detail ? `${tvText.lanStartFailed}：${detail}` : tvText.lanStartFailed
      showTVDialog({
        title: tvText.lanStartFailed,
        message,
        buttons: [{ label: tvText.knowIt, tone: 'primary' }],
      })
    }
  }

  // 收起二维码弹层——只是隐藏展示，手机页连接保持（v1.9.25 老板实测反馈：
  // 「返回/OK 关二维码导致手机页断连」——断开只能走长按按钮 → 确认 → stopTvLanSession）
  const handleCloseLanImport = useCallback(() => {
    setLanRunning(false)
    setQrImage('')
    setQrUrl('')
  }, [])
  // 离开设置页（例如手机远程搜歌直接拉起搜索页）时自动收起二维码弹层，释放 setTVDialogActive 防止冻结前台页
  useNavigationComponentDidDisappear(componentId, handleCloseLanImport)

  const handleStopLanSession = () => {
    if (isTVDialogVisible()) return // 防重复弹窗（repeat 风暴下可能被触发多次）
    debugLog('长按: 请求关闭互联，弹确认框')
    confirmDialog({
      title: '关闭手机互联',
      message: '断开后手机页面将无法操作电视（音乐播放不受影响）。确定关闭吗？',
      confirmButtonText: '关闭互联',
      cancelButtonText: tvText.cancelAction,
    }).then(confirmed => {
      debugLog(`长按: 确认结果=${confirmed}`)
      if (!confirmed) return
      setEverStopped(true)
      handleCloseLanImport()
      void stopTvLanSession()
    })
  }

  // 二维码弹层期间接管按键：弹层里没有可聚焦项，焦点控制器让路（setTVDialogActive），
  // OK 短按收起 / 长按 OK 关闭互联（244 实测修复：弹层开着时焦点控制器已让路，
  // 长按底下的按钮永远到不了——这就是「关闭后文字不变、手机页仍可用」的根因）。
  // 长按判定与遥控控制器同款：repeat 连发立即触发 + 550ms 兜底（部分固件 OK 键无连发）。
  // 有结果/确认弹窗在显示时按键让给弹窗（isTVDialogVisible 守卫）。
  useEffect(() => {
    if (!qrImage) return
    // 计数式让路：弹层打开即获取一份，关闭时在 cleanup 里释放。
    setTVDialogActive(true)
    const openedAt = Date.now()
    let longTimer: ReturnType<typeof setTimeout> | null = null
    let longFired = false
    let selectDownOnQr = false
    const clearLongTimer = () => { if (longTimer) { clearTimeout(longTimer); longTimer = null } }
    const unsub = onTVRemoteEvent(({ eventType, eventKeyAction, repeatCount }) => {
      if (eventType === 'select') {
        if (eventKeyAction === 0 && repeatCount > 0 && !longFired && selectDownOnQr && !isTVDialogVisible()) {
          // 固件有连发：立即按长按处理
          clearLongTimer()
          longFired = true
          selectDownOnQr = false
          handleStopLanSession()
          return
        }
        if (eventKeyAction === 0 && repeatCount === 0) {
          if (isTVDialogVisible()) {
            selectDownOnQr = false
            return
          }
          // 按下：起 550ms 兜底计时器
          selectDownOnQr = true
          longFired = false
          clearLongTimer()
          longTimer = setTimeout(() => {
            longTimer = null
            longFired = true
            selectDownOnQr = false
            handleStopLanSession()
          }, 550)
          return
        }
        if (eventKeyAction === 1) {
          clearLongTimer()
          const matchedDown = selectDownOnQr
          selectDownOnQr = false
          if (longFired || !matchedDown) return // 长按触发或由弹窗吃掉的按下：不收起弹层
          if (isTVDialogVisible()) return
          if (Date.now() - openedAt > 400) handleCloseLanImport() // 400ms 防抖：忽略打开弹层那次的余波
        }
        return
      }
      if (eventKeyAction !== 1 || repeatCount > 0) return
      if (isTVDialogVisible()) return
    })
    // 返回键关弹层走统一路由（z=200 弹层级，低于 TVDialog 的 300）
    const unregisterBack = registerTVBack({
      z: 200,
      componentId,
      handler: () => {
        if (isTVDialogVisible()) return false // 让给确认弹窗的 z=300
        handleCloseLanImport()
        return true
      },
    })
    return () => {
      setTVDialogActive(false)
      clearLongTimer()
      unsub()
      unregisterBack()
    }
  }, [qrImage, componentId])

  const handleRemove = async(id: string) => {
    setImportMessage('')
    try {
      const removedIsActive = apiSource === id
      await removeUserApi([id])
      if (removedIsActive) setApiSource(resolveFallbackApiSource(id))
      setImportMessage(tvText.removeSuccess)
    } catch (err: unknown) {
      setImportMessage(err instanceof Error ? err.message : tvText.removeFailed)
    }
  }

  const handleToggleUpdateAlert = async(id: string, enable: boolean) => {
    setImportMessage('')
    try {
      await setUserApiAllowShowUpdateAlert(id, enable)
      setImportMessage(enable ? tvText.updateAlertOn : tvText.updateAlertOff)
    } catch (err: unknown) {
      setImportMessage(err instanceof Error ? err.message : tvText.updateAlertFailed)
    }
  }

  const removePresetOrBuiltinSource = (id: string) => {
    const nextRemoved = Array.from(new Set([...(removedSources ?? []), id]))
    updateSetting({ 'common.tvRemovedSources': nextRemoved })
    debugLog(`[音源] 已删除预置/内置源: ${id}`)
    if (apiSource === id) setApiSource(resolveFallbackApiSource(id, nextRemoved))
    setImportMessage('已删除该音源')
  }

  const doRemoveSource = async(id: string) => {
    if (userApiById.has(id)) {
      await handleRemove(id)
      return
    }
    removePresetOrBuiltinSource(id)
  }

  const confirmRemoveSource = (src: SourceItem) => {
    if (apiSource === src.id) {
      const fallbackId = resolveFallbackApiSource(src.id)
      const fallbackItem = allSources.find(item => item.id === fallbackId)
      const fallbackTip = fallbackItem
        ? `删除后将自动切换到「${fallbackItem.name}」，当前歌曲会继续播放完。确定删除吗？`
        : '删除后当前没有其他可用音源，需要通过右侧「手机扫码导入」添加新音源。确定删除吗？'
      showTVDialog({
        title: '删除正在使用的音源',
        message: `「${src.name}」正在使用中。\n${fallbackTip}`,
        buttons: [
          { label: '取消', tone: 'dark' },
          { label: '删除', tone: 'danger', autoFocus: true, onPress: () => { void doRemoveSource(src.id) } },
        ],
      })
      return
    }
    void doRemoveSource(src.id)
  }

  const showSourceActionMenu = (src: SourceItem) => {
    if (src.id === '') return
    const userApi = userApiById.get(src.id)
    const buttons: TVDialogButtonConfig[] = [{ label: '取消', tone: 'dark' }]
    if (userApi) {
      buttons.push({
        label: userApi.allowShowUpdateAlert ? '关闭更新提醒' : '开启更新提醒',
        tone: 'ghost',
        onPress: () => {
          if (userApi.allowShowUpdateAlert) {
            void handleToggleUpdateAlert(src.id, false)
            return
          }
          showTVDialog({
            title: '开启更新提醒',
            message: '好处：音源接口失效后，作者发布新版时你会第一时间收到弹窗提醒，可及时更新修复。\n\n代价：偶尔会有弹窗打扰。确定开启吗？',
            buttons: [
              { label: '取消', tone: 'dark' },
              { label: '开启', tone: 'primary', onPress: () => { void handleToggleUpdateAlert(src.id, true) } },
            ],
          })
        },
      })
    }
    buttons.push({ label: '删除音源', tone: 'danger', onPress: () => { confirmRemoveSource(src) } })
    showTVDialog({ title: src.name, message: '选择要执行的操作', buttons })
  }

  // 音乐音质选择（v1.9.23）：选高档位后逐首自动匹配，取链失败同源降档重试、全败才换源
  const showQualityPicker = () => {
    const maxQ = getMaxSupportedQuality()
    showTVDialog({
      title: '音乐音质',
      message: maxQ
        ? `当前音源申报最高支持${dot}${qualityLabel(maxQ)}\n选高档位后逐首自动匹配，歌曲/音源不支持或取链失败时自动降档`
        : '选高档位后逐首自动匹配，歌曲/音源不支持或取链失败时自动降档',
      buttons: QUALITY_OPTIONS.map(o => ({
        label: (playQuality == o.q ? '● ' : '') + o.label,
        tone: playQuality == o.q ? 'primary' : 'dark',
        onPress: () => { updateSetting({ 'player.playQuality': o.q }) },
      })),
    })
  }
  const maxSupportedQuality = useMemo(() => getMaxSupportedQuality(), [apiSource, apiStatus.status, apiStatus.message])

  return (
    <TVAppleScaffold image={musicInfo.pic}>
      <TVTopTabs items={createTVTabs(componentId, 'settings')} activeId="settings" subtitle={tvText.settings} backComponentId={componentId} nextFocusDown={lanButtonFocus.getNodeHandle() ?? firstSourceFocus.getNodeHandle() ?? undefined} activeTabRef={activeTabFocus} onActiveTabReady={settingsFocusRefresh} />
      <View style={styles.root}>
        <TVSettingsPane title={`${tvText.source}${dot}${tvText.userApi}`} subtitle={tvText.sourceSettingsDesc} style={styles.sourcePanel}>
          <TVText variant="caption" color={tvColors.dimText} style={styles.listHint}>OK 键使用音源 · 长按 OK 键删除/管理</TVText>
          <ScrollView ref={sourceScrollRef} style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={styles.sourceContent}>
            {allSources.length === 0 ? (
              <TVText variant="body" color={tvColors.subtext} style={styles.message}>还没有可用音源，请使用右侧「手机扫码导入」导入音源脚本。</TVText>
            ) : allSources.map((src, index) => {
              const focusKey = getFocusKey(src.id)
              const prevSourceId = allSources[index - 1]?.id
              const nextSourceId = allSources[index + 1]?.id
              const active = apiSource === src.id
              return (
                <View key={focusKey} style={styles.sourceBlock} onLayout={event => { sourceLayoutRef.current[focusKey] = event.nativeEvent.layout.y }}>
                  <Focusable
                    ref={bindFocusRef(sourceRefs, focusKey, index === 0) as any}
                    style={[styles.sourceItem, active ? styles.sourceActive : null]}
                    onFocus={() => { handleSourceItemFocus(focusKey) }}
                    onPress={() => { setApiSource(src.id) }}
                    onLongPress={() => { showSourceActionMenu(src) }}
                    hasTVPreferredFocus={index === 0 && !openedForUpdate}
                    nextFocusUp={index === 0 ? getActiveTabHandle() ?? undefined : getSourceHandle(prevSourceId) ?? undefined}
                    nextFocusRight={updateButtonFocus.getNodeHandle() ?? lanButtonFocus.getNodeHandle() ?? undefined}
                    nextFocusDown={getSourceHandle(nextSourceId) ?? undefined}
                  >
                    <View style={styles.sourceRow}>
                      <View style={styles.sourceInfo}>
                        <TVText variant="cardTitle" numberOfLines={1}>{src.name}</TVText>
                        <TVText variant="caption" style={styles.line} numberOfLines={1}>{src.desc ?? (src.id || tvText.defaultSource)}</TVText>
                      </View>
                      <TVText variant="caption" color={active ? tvColors.primaryHigh : tvColors.subtext}>{active ? `${tvText.currentUsing}${maxSupportedQuality ? `${dot}${qualityShortLabel(maxSupportedQuality)}` : ''}` : src.status ?? ''}</TVText>
                    </View>
                  </Focusable>
                </View>
              )
            })}
          </ScrollView>
        </TVSettingsPane>

        <ScrollView ref={rightScrollRef} style={styles.rightColumn} showsVerticalScrollIndicator={false} contentContainerStyle={styles.rightContent}>
          <TVSettingsPane title="播放" subtitle="音乐音质 · 能高则高，自动降档" style={styles.playPanel}>
            <Focusable
              ref={qualityButtonFocus.ref as any}
              style={styles.qualityItem}
              onPress={showQualityPicker}
              nextFocusLeft={firstSourceFocus.getNodeHandle() ?? undefined}
              nextFocusDown={updateButtonFocus.getNodeHandle() ?? undefined}
            >
              <View style={styles.sourceRow}>
                <View style={styles.sourceInfo}>
                  <TVText variant="cardTitle" numberOfLines={1}>音乐音质</TVText>
                  <TVText variant="caption" style={styles.line} numberOfLines={1}>逐首自动匹配 · 不支持自动降档 · 失败换源</TVText>
                </View>
                <TVText variant="caption" color={tvColors.primaryHigh}>{qualityLabel(playQuality)}</TVText>
              </View>
            </Focusable>
          </TVSettingsPane>

          <View onLayout={event => { updatePaneYRef.current = event.nativeEvent.layout.y }}>
            <TVSettingsPane title={tvText.appUpdate} subtitle={tvText.appUpdateDesc} style={styles.updatePanel}>
              <View style={styles.updateMeta}>
                <TVText variant="caption" color={tvColors.subtext} numberOfLines={1}>{tvText.currentVersion}{dot}v{TV_CURRENT_VERSION}</TVText>
                {updateInfo ? <TVText variant="caption" color={tvColors.primaryHigh} numberOfLines={1}>{tvText.latestVersion}{dot}v{updateInfo.version}</TVText> : null}
                {updateInfo ? <TVText variant="caption" color={tvColors.subtext} numberOfLines={1}>{tvText.updatePackage}{dot}{updateInfo.asset.abi}{dot}{formatUpdateSize(updateInfo.asset.size)}</TVText> : null}
                {updateProgressText ? <TVText variant="caption" color={tvColors.subtext} numberOfLines={1}>{tvText.downloadProgress}{dot}{updateProgressText}</TVText> : null}
              </View>
              <TVButton ref={updateButtonFocus.ref as any} hasTVPreferredFocus={openedForUpdate} label={updateButtonLabel} tone={updateStatus === 'available' || updateStatus === 'downloaded' ? 'primary' : 'dark'} onTVFocusChange={focused => { if (focused) scrollRightToUpdate() }} onPress={() => { void handleUpdatePress() }} nextFocusUp={qualityButtonFocus.getNodeHandle() ?? undefined} nextFocusLeft={firstSourceFocus.getNodeHandle() ?? undefined} nextFocusDown={lanButtonFocus.getNodeHandle() ?? undefined} />
              <TVText variant="caption" color={updateStatus === 'error' ? tvColors.warn : tvColors.primaryHigh} style={styles.message}>{updateMessage || tvText.installConfirmTip}</TVText>
            </TVSettingsPane>
          </View>

          <TVSettingsPane title={tvText.importApi} subtitle={tvText.inputRemoteApi} style={styles.importPanel}>
            {importMessage ? <TVText variant="caption" color={importMessage === tvText.importSuccess ? tvColors.primaryHigh : tvColors.warn} style={styles.message}>{importMessage}</TVText> : null}
            {/* 手机互联会话状态行：二维码收起后手机页仍在连接（会话是全局单例，v1.9.25）。
                文案 v2（244 实测反馈）：去掉「手机已连上·收起不断开」的口癖，收敛为「互联中」体系 */}
            <View style={[styles.lanResult, tvLanSession.running ? styles.lanResultOk : null]}>
              <TVText variant="body" color={tvLanSession.running ? (tvLanSession.phoneConnected ? tvColors.primaryHigh : tvColors.subtext) : (everStopped ? tvColors.warn : tvColors.subtext)}>
                {tvLanSession.running
                  ? (tvLanSession.phoneConnected ? '手机互联中 · 手机页面可正常操作' : '二维码已打开 · 等待手机扫码')
                  : (everStopped ? '互联已关闭 · 按 OK 重新打开' : '按 OK 打开二维码 · 手机扫码管理音源与歌单')}
              </TVText>
            </View>
            <TVButton
              ref={lanButtonFocus.ref as any}
              label={lanRunning ? '收起二维码' : tvLanSession.running ? (tvLanSession.phoneConnected ? '二维码 · 互联中' : '二维码 · 等待扫码') : '手机扫码导入'}
              tone={tvLanSession.running ? 'primary' : 'dark'}
              onPress={() => { void (lanRunning ? handleCloseLanImport() : handleOpenLanImport()) }}
              onLongPress={tvLanSession.running ? handleStopLanSession : undefined}
              nextFocusUp={updateButtonFocus.getNodeHandle() ?? undefined}
              nextFocusLeft={firstSourceFocus.getNodeHandle() ?? undefined}
            />
            {tvLanSession.running ? <TVText variant="caption" color={tvColors.dimText} style={styles.message}>长按此按钮（或二维码打开时长按 OK）关闭互联</TVText> : null}
          </TVSettingsPane>
        </ScrollView>
      </View>
      {/* 手机侧操作的结果弹窗统一走全局 showTVDialog（本页 Host 渲染），
          避免局部弹窗与其他全局弹窗叠加、双弹窗同时吃按键 */}
      {qrImage ? (
        <Pressable focusable={false} onPress={handleCloseLanImport} style={styles.qrOverlay}>
          <View style={styles.qrCard}>
            <Image source={{ uri: qrImage }} style={styles.qrBigImage} />
          </View>
          <TVText variant="body" style={styles.qrOverlayHint}>手机扫码打开页面，可导入音源/歌单、新建歌单、配置数据同步或远程搜歌</TVText>
          <TVText variant="caption" style={styles.qrUrlText} numberOfLines={2}>{qrUrl}</TVText>
          <TVText variant="caption" color={tvColors.warn} style={styles.qrOverlayHint}>⚠ 手机与电视需同一局域网 · 按 OK / 返回键或轻点屏幕收起二维码（手机页保持连接，断开请到设置页长按按钮）</TVText>
        </Pressable>
      ) : null}
    </TVAppleScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  root: { flex: 1, flexDirection: 'row', gap: tvSize(26) },
  sourcePanel: { flex: 1 },
  sourceContent: { paddingBottom: tvSize(20) },
  sourceBlock: { marginBottom: tvSize(12) },
  sourceItem: { borderRadius: tvSize(24), backgroundColor: 'rgba(255,255,255,0.075)', borderWidth: 1, borderColor: tvColors.border, padding: tvSize(18) },
  sourceActive: { backgroundColor: tvColors.primarySoft, borderColor: tvColors.primaryHigh },
  sourceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tvSize(16) },
  sourceInfo: { flex: 1 },
  listHint: { marginBottom: tvSize(8) },
  rightColumn: { width: tvSize(430), flexShrink: 0 },
  rightContent: { gap: tvSize(18), paddingBottom: tvSize(20) },
  playPanel: { minHeight: tvSize(160) },
  qualityItem: { borderRadius: tvSize(24), backgroundColor: 'rgba(255,255,255,0.075)', borderWidth: 1, borderColor: tvColors.border, padding: tvSize(18) },
  updatePanel: { minHeight: tvSize(270) },
  updateMeta: { gap: tvSize(8), marginBottom: tvSize(18) },
  importPanel: { flex: 1 },
  line: { marginTop: tvSize(9) },
  message: { marginTop: tvSize(14) },
  // 手机扫码结果框：放在按钮上方，带边框与底色，保证不用滚动就能看到
  lanResult: { marginTop: tvSize(14), marginBottom: tvSize(14), paddingVertical: tvSize(12), paddingHorizontal: tvSize(16), borderRadius: tvSize(12), borderWidth: 1 },
  lanResultOk: { backgroundColor: 'rgba(255,255,255,0.06)', borderColor: tvColors.primaryHigh },
  lanResultWarn: { backgroundColor: 'rgba(241,195,109,0.10)', borderColor: tvColors.warn },
  // 二维码居中弹层：全屏遮罩 + 中央白卡（此前嵌在右栏里被其他 UI 遮住一部分，扫不了码）
  qrOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(2,3,8,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 900, elevation: 40, gap: tvSize(18), paddingHorizontal: tvSize(80) },
  qrCard: { backgroundColor: '#FFFFFF', borderRadius: tvSize(24), padding: tvSize(28), elevation: 50 },
  qrBigImage: { width: tvSize(420), height: tvSize(420) },
  qrOverlayHint: { textAlign: 'center' },
  qrUrlText: { textAlign: 'center', color: 'rgba(247,248,251,0.72)', marginTop: tvSize(6) },
}

export default memo(TVSettings)
