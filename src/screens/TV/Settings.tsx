import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { Image, Pressable, ScrollView, Text, View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import TVStandaloneTabScaffold from '@/components/TV/TVStandaloneTabScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVText from '@/components/TV/TVText'
import TVGlassPanel from '@/components/TV/TVGlassPanel'
import TVSourceManagerModal, { type TVSourceManagerItem } from '@/components/TV/TVSourceManagerModal'
import { TVOverlayPortal } from '@/components/TV/TVOverlayPortal'
import { showTVDialog, isTVDialogVisible, type TVDialogButtonConfig } from '@/components/TV/TVDialog'
import { showTVToast } from '@/components/TV/TVToast'
import Focusable from '@/components/TV/Focusable'
import { tvColors, tvFont, tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { useSettingValue } from '@/store/setting/hook'
import playerState from '@/store/player/state'
import { useStatus, useUserApiList } from '@/store/userApi/hook'
import apiSourceInfo from '@/utils/musicSdk/api-source-info'
import { resolveFallbackApiSource, setApiSource } from '@/core/apiSource'
import { updateSetting } from '@/core/common'
import { debugLog, generateQRCodeBase64, onTVRemoteEvent } from '@/utils/nativeModules/utils'
import { removeUserApi, setUserApiAllowShowUpdateAlert } from '@/core/userApi'
import { confirmDialog } from '@/utils/tools'
import { startTvLanSession, stopTvLanSession, subscribeTvLanSession } from '@/core/tvLan'
import { TV_PRESET_USER_API_CANDIDATES } from '@/config/tvPresetUserApi'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { focusTVTargetByRef, isActiveTVFocusScope, setTVDialogActive } from '@/components/TV/tvFocusManager'
import { registerTVBack } from '@/components/TV/tvBackManager'
import { pushTVPlayerScreen } from '@/navigation/navigation'
import { useNavigationComponentDidAppear, useNavigationComponentDidDisappear } from '@/navigation/hooks'
import { useTVNavigationBack } from '@/utils/hooks/useTVNavigationBack'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { dot, tvText } from './labels'
import { createTVTabs, getSourceName } from './utils'
import { registerTVSettingsScope, unregisterTVSettingsScope, type TVTabPanelProps } from './tvTabShell'
import { TV_CURRENT_VERSION, checkTVUpdate, consumePendingTVUpdateAction, downloadTVUpdate, getDownloadedTVUpdatePath, hasPendingTVUpdateAction, installTVUpdate, type PendingTVUpdateAction, type TVUpdateInfo } from './update'
import { GITHUB_PROJECT_URL, buildTVUpdateDialogMessage, resolveTVUpdateQrUrl } from './updateUrlChain'
import { clearTVCache, getTVCacheSummary, type TVCacheClearMode } from '@/core/tvCache'
import {
  TV_AUDIO_CACHE_LIMIT_OPTIONS,
  buildTVCacheClearToast,
  buildTVCacheSubtitle,
  formatTVAudioCacheLimitLabel,
  formatTVCacheBytes,
  type TVCacheSummary,
} from './tvCacheLogic'

interface SourceItem {
  id: string
  name: string
  desc?: string
  status?: string
}

type FocusNode = ComponentRef<typeof Focusable> | null
type TVUpdateStatus = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'error'
// 原生局域网服务（LanImportServer）是【单例】，生命周期比本页长：
// 一旦起来就会一直跑到 stopServer() 为止。因此同一时刻只能有一个 Settings 实例「拥有」这个会话，
// 否则从设置页再 push 一个设置页时，同一次手机提交会被两个实例各处理一遍（歌单被导入两遍）。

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

function TVSettings({
  componentId,
  embedded,
  tabActive = true,
  topTabRef,
  onPrimaryFocusNodeChange,
  onRegisterScrollTop,
}: TVTabPanelProps) {
  const palette = useTVTheme()
  const apiSource = useSettingValue('common.apiSource')
  const playQuality = useSettingValue('player.playQuality')
  const audioCacheLimit = useSettingValue('player.cacheSize')
  const removedSources = useSettingValue('common.tvRemovedSources')
  const alertsMigrated = useSettingValue('common.tvUpdateAlertsOffMigrated')
  const userApiList = useUserApiList()
  const apiStatus = useStatus()
  const [openedForUpdate] = useState(() => hasPendingTVUpdateAction())
  const [importMessage, setImportMessage] = useState('')
  const [cacheSummary, setCacheSummary] = useState<TVCacheSummary | null>(null)
  const [cacheClearing, setCacheClearing] = useState(false)
  const cacheBusyRef = useRef(false)
  const [updateStatus, setUpdateStatus] = useState<TVUpdateStatus>('idle')
  const [updateInfo, setUpdateInfo] = useState<TVUpdateInfo | null>(null)
  const [updateProgress, setUpdateProgress] = useState({ total: 0, current: 0 })
  const [updateMessage, setUpdateMessage] = useState('')
  const updateStatusRef = useRef<TVUpdateStatus>('idle')
  updateStatusRef.current = updateStatus
  const mountedRef = useRef(true)
  const focusUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sourceRowFocus = useTVFocusRef()
  const qualityRowFocus = useTVFocusRef()
  const lanRowFocus = useTVFocusRef()
  const cacheRowFocus = useTVFocusRef()
  const updateRowFocus = useTVFocusRef()
  const [sourceModalVisible, setSourceModalVisible] = useState(false)
  const [qrImage, setQrImage] = useState('')
  // 二维码对应的完整网址（含一次性 token）：显示在二维码下方——
  // 电脑模拟器测试时网络是 NAT 隔离的（手机扫了也连不进模拟器），可在电脑上
  // `adb forward tcp:9527 tcp:9527` 后用浏览器直接打开；也是扫码失败的兜底入口
  const [qrUrl, setQrUrl] = useState('')
  const [lanRunning, setLanRunning] = useState(false)
  const qrOpenSeqRef = useRef(0)
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const panelTopRef = useRef(0)
  const rowBoxRef = useRef<Record<string, { y: number, height: number }>>({})
  const settingsFocusRefresh = useTVFocusRefresh()
  // 顶部导航接线契约：首行按上直达导航栏
  const activeTabFocus = useRef<FocusNode>(null)
  const getActiveTabHandle = () => {
    const node = embedded ? topTabRef?.current : activeTabFocus.current
    return node ? findNodeHandle(node) : null
  }
  const primaryFocusCbRef = useRef(onPrimaryFocusNodeChange)
  primaryFocusCbRef.current = onPrimaryFocusNodeChange

  const refreshCacheSummary = useCallback(async() => {
    try {
      const next = await getTVCacheSummary()
      if (mountedRef.current) setCacheSummary(next)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      unregisterTVSettingsScope(componentId)
      primaryFocusCbRef.current?.(null)
      if (focusUpdateTimerRef.current) clearTimeout(focusUpdateTimerRef.current)
    }
  }, [componentId])

  useEffect(() => {
    if (!tabActive) {
      unregisterTVSettingsScope(componentId)
      setSourceModalVisible(false)
      setLanRunning(false)
      return
    }
    registerTVSettingsScope(componentId)
    void refreshCacheSummary()
    const reportPrimary = () => {
      const target = (openedForUpdate ? updateRowFocus.ref.current : sourceRowFocus.ref.current) as FocusNode
      if (target) primaryFocusCbRef.current?.(target)
    }
    reportPrimary()
    requestAnimationFrame(reportPrimary)
    // 首帧挂载后补刷一次焦点句柄，保证五行 nextFocusUp/Down/Left/Right 锁边全部就位
    const refreshTimer = setTimeout(() => {
      reportPrimary()
      settingsFocusRefresh()
    }, 180)
    return () => {
      clearTimeout(refreshTimer)
    }
  }, [componentId, openedForUpdate, refreshCacheSummary, settingsFocusRefresh, sourceRowFocus.ref, tabActive, updateRowFocus.ref])

  useEffect(() => {
    if (!onRegisterScrollTop || !tabActive) return
    onRegisterScrollTop(() => {
      scrollYRef.current = 0
      scrollRef.current?.scrollTo({ y: 0, animated: true })
    })
    return () => { onRegisterScrollTop(null) }
  }, [onRegisterScrollTop, tabActive])

  useTVNavigationBack(embedded ? undefined : componentId)
  useTVRemoteActions({ playPause: () => { if (playerState.musicInfo.id) pushTVPlayerScreen(componentId) } }, componentId, { enabled: !embedded })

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

  // 视口感知最小滚动：小屏或文案展开时保证「整张卡片（标题 + 说明 + 右侧胶囊）」一起完整入屏，杜绝裁切
  const revealSettingRow = useCallback((rowKey: 'source' | 'quality' | 'lan' | 'cache' | 'update') => {
    const scroller = scrollRef.current
    if (!scroller) return
    if (rowKey === 'source') {
      if (scrollYRef.current > 0) scroller.scrollTo({ y: 0, animated: true })
      return
    }
    const box = rowBoxRef.current[rowKey]
    const viewport = viewportHRef.current
    if (!box || viewport <= 0) return
    const margin = tvSize(20)
    const top = panelTopRef.current + tvSize(22) + box.y
    const bottom = top + box.height
    const y = scrollYRef.current
    if (bottom > y + viewport - margin) {
      scroller.scrollTo({ y: Math.max(0, bottom - viewport + margin), animated: true })
    } else if (top < y + margin) {
      scroller.scrollTo({ y: Math.max(0, top - margin), animated: true })
    }
  }, [])

  const focusUpdateButton = useCallback(() => {
    const scrollAndFocus = () => {
      if (!mountedRef.current) return
      revealSettingRow('update')
      if (isActiveTVFocusScope(componentId)) {
        void focusTVTargetByRef(updateRowFocus.ref.current as FocusNode)
      }
    }
    requestAnimationFrame(scrollAndFocus)
    if (focusUpdateTimerRef.current) clearTimeout(focusUpdateTimerRef.current)
    focusUpdateTimerRef.current = setTimeout(() => {
      focusUpdateTimerRef.current = null
      scrollAndFocus()
    }, 280)
  }, [componentId, revealSettingRow, updateRowFocus.ref])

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
        const latestInfo = result.info
        setUpdateInfo(latestInfo)
        updateStatusRef.current = 'available'
        setUpdateStatus('available')
        setUpdateMessage(tvText.updateAvailable)
        if (isActiveTVFocusScope(componentId) && !isTVDialogVisible()) {
          showTVDialog({
            title: `发现新版本 v${latestInfo.version}`,
            message: buildTVUpdateDialogMessage({
              currentVersion: latestInfo.currentVersion,
              version: latestInfo.version,
              sizeBytes: latestInfo.asset.size,
              body: latestInfo.body,
              fromSettings: true,
            }),
            qrCode: {
              url: resolveTVUpdateQrUrl(latestInfo.releaseUrl),
              title: '扫码查看详细更新',
              caption: 'GitHub Releases · 项目主页',
            },
            buttons: [
              {
                label: '忽略',
                tone: 'dark',
                onPress: () => {
                  updateSetting({ 'tv.ignoredUpdateVersion': latestInfo.version })
                },
              },
              {
                label: '去更新',
                tone: 'primary',
                autoFocus: true,
                onPress: () => {
                  updateSetting({ 'tv.ignoredUpdateVersion': '' })
                  focusUpdateButton()
                  void handleDownloadUpdate(latestInfo)
                },
              },
            ],
          })
        }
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
    updateSetting({ 'tv.ignoredUpdateVersion': '' })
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
    // 若音源管理浮层或二维码弹层正好打开，先收起避免遮挡更新进度并释放遮罩让路计数
    qrOpenSeqRef.current += 1
    setSourceModalVisible(false)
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
    if (!tabActive) return
    const initialPending = consumePendingTVUpdateAction()
    if (initialPending) applyPendingUpdateRef.current(initialPending)
    const onPendingUpdate = () => {
      if (!mountedRef.current || !isActiveTVFocusScope(componentId)) return
      const pending = consumePendingTVUpdateAction()
      if (pending) applyPendingUpdateRef.current(pending)
    }
    global.app_event.on('tvPendingUpdateReady', onPendingUpdate)
    return () => { global.app_event.off('tvPendingUpdateReady', onPendingUpdate) }
  }, [componentId, tabActive])

  // 手机互联会话状态（v1.9.25 全局单例化：二维码只是展示窗口，会话独立于本组件存活）
  const [tvLanSession, setTvLanSessionState] = useState({ running: false, url: '', phoneConnected: false })
  useEffect(() => subscribeTvLanSession(setTvLanSessionState), [])
  // 简化语义（v1.9.25 老板拍板）：不跟踪实时在线——扫码连上显示「已连上」后不再变；
  // 只有长按确认退出后显示「已关闭手机互联」，重新打开时复位
  const [everStopped, setEverStopped] = useState(false)

  const handleOpenLanImport = async() => {
    const seq = ++qrOpenSeqRef.current
    try {
      // 会话的开启/事件处理/快照推送都在全局单例里（src/core/tvLan.ts）；
      // 这里只负责生成并展示二维码。URL 带一次性 token：服务绑 0.0.0.0，没鉴权的话同局域网任意设备都能操作
      const session = await startTvLanSession()
      if (!mountedRef.current || seq !== qrOpenSeqRef.current || !isActiveTVFocusScope(componentId)) return
      setEverStopped(false)
      const qr = await generateQRCodeBase64(session.url, 560)
      if (!mountedRef.current || seq !== qrOpenSeqRef.current || !isActiveTVFocusScope(componentId)) return
      setQrUrl(session.url)
      setQrImage(qr)
      setLanRunning(true)
    } catch (err: unknown) {
      if (!mountedRef.current || seq !== qrOpenSeqRef.current || !isActiveTVFocusScope(componentId)) return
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
    qrOpenSeqRef.current += 1
    setLanRunning(false)
    setQrImage('')
    setQrUrl('')
  }, [])
  // 离开设置页（例如手机远程搜歌直接拉起搜索页）时自动收起弹层，释放 setTVDialogActive 防止冻结前台页
  const handleDisappearCleanup = useCallback(() => {
    setSourceModalVisible(false)
    handleCloseLanImport()
  }, [handleCloseLanImport])
  useNavigationComponentDidDisappear(componentId, handleDisappearCleanup)

  const handleStopLanSession = useCallback(() => {
    if (isTVDialogVisible()) return // 防重复弹窗（repeat 风暴下可能被触发多次）
    debugLog('长按: 请求关闭互联，弹确认框')
    void confirmDialog({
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
  }, [handleCloseLanImport])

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
      }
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
  }, [qrImage, componentId, handleCloseLanImport, handleStopLanSession])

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
        : '删除后当前没有其他可用音源，需要通过「手机扫码导入」添加新音源。确定删除吗？'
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
    const buttons: TVDialogButtonConfig[] = []
    if (userApi) {
      buttons.push({
        label: userApi.allowShowUpdateAlert ? '关闭更新提醒' : '开启更新提醒',
        tone: 'dark',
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
    buttons.push(
      { label: '删除音源', tone: 'danger', onPress: () => { confirmRemoveSource(src) } },
      // 一级音源操作菜单默认焦在「取消」防误删，同时保持「取消置底」的全局视觉统一
      { label: '取消', tone: 'dark', autoFocus: true },
    )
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
      buttons: [
        ...QUALITY_OPTIONS.map(o => ({
          label: (playQuality == o.q ? '● ' : '') + o.label,
          tone: (playQuality == o.q ? 'primary' : 'dark') as 'primary' | 'dark',
          autoFocus: playQuality == o.q,
          onPress: () => {
            updateSetting({ 'player.playQuality': o.q })
            showTVToast(`音质已设为 ${o.short}（下一首生效）`, { tone: 'success' })
          },
        })),
        { label: '取消', tone: 'dark', fullWidth: true },
      ],
    })
  }
  const maxSupportedQuality = getMaxSupportedQuality()
  const activeSource = useMemo(() => allSources.find(item => item.id === apiSource) ?? null, [allSources, apiSource])
  const sourceModalItems = useMemo<TVSourceManagerItem[]>(() => allSources.map(src => ({
    id: src.id,
    name: src.name,
    desc: src.desc ?? (src.id || tvText.defaultSource),
    status: src.status,
    active: apiSource === src.id,
    activeBadge: `${tvText.currentUsing}${maxSupportedQuality ? `${dot}${qualityShortLabel(maxSupportedQuality)}` : ''}`,
  })), [allSources, apiSource, maxSupportedQuality])

  const handleCloseSourceModal = useCallback(() => {
    setSourceModalVisible(false)
    requestAnimationFrame(() => {
      if (mountedRef.current && isActiveTVFocusScope(componentId)) {
        void focusTVTargetByRef(sourceRowFocus.ref.current as FocusNode)
      }
    })
  }, [componentId, sourceRowFocus.ref])

  const handleOpenLanFromSourceModal = () => {
    setSourceModalVisible(false)
    void handleOpenLanImport()
  }

  const sourceSubtitle = activeSource
    ? `当前使用：${activeSource.name}${maxSupportedQuality ? `${dot}最高 ${qualityShortLabel(maxSupportedQuality)}` : ''}${dot}共 ${allSources.length} 个可用音源`
    : (allSources.length > 0
        ? `共 ${allSources.length} 个可用音源${dot}按 OK 选择音源`
        : '还没有可用音源，请使用下方「手机互联」扫码导入音源脚本')
  const sourcePillLabel = allSources.length > 0 ? '切换 / 管理 ›' : '导入音源 ›'

  const lanSubtitle = tvLanSession.running
    ? (tvLanSession.phoneConnected
        ? '手机互联中 · 手机页面可正常操作 · 长按 OK 关闭互联'
        : '二维码已开启 · 等待手机扫码 · 长按 OK 关闭互联')
    : (everStopped
        ? '互联已关闭 · 按 OK 重新打开二维码'
        : '按 OK 打开二维码 · 手机扫码管理音源、歌单与远程搜歌')
  const lanPillLabel = lanRunning
    ? '收起二维码'
    : tvLanSession.running
      ? (tvLanSession.phoneConnected ? '二维码 · 互联中' : '二维码 · 等待扫码')
      : '手机扫码导入'

  const handleOpenProjectQr = () => {
    showTVDialog({
      title: 'ZL-Music TV 项目主页',
      message: `当前版本：v${TV_CURRENT_VERSION}\n\n使用手机扫描右侧二维码即可直达 GitHub 项目主页，查看全部 Releases 更新日志、历史安装包与常见使用问题解答。\n\n项目地址：\n${GITHUB_PROJECT_URL}`,
      qrCode: {
        url: GITHUB_PROJECT_URL,
        title: '扫码访问 GitHub 项目',
        caption: 'kaosZL / ZL_Musicos',
      },
      buttons: [{ label: tvText.knowIt, tone: 'primary', autoFocus: true }],
    })
  }

  const updateMetaLine = updateInfo
    ? `${tvText.latestVersion}${dot}v${updateInfo.version}${dot}${updateInfo.asset.abi}${dot}${formatUpdateSize(updateInfo.asset.size)}${updateProgressText ? `${dot}${updateProgressText}` : ''}`
    : `${tvText.appUpdateDesc}${dot}长按 OK 扫码访问 GitHub 项目`
  const updateStatusLine = updateMessage || (updateInfo ? tvText.installConfirmTip : '')
  const updateHighlight = updateStatus === 'available' || updateStatus === 'downloaded'

  const handleRunClearCache = useCallback(async(mode: TVCacheClearMode) => {
    if (cacheBusyRef.current) return
    cacheBusyRef.current = true
    setCacheClearing(true)
    try {
      const result = await clearTVCache(mode)
      if (!mountedRef.current) return
      setCacheSummary(result.after)
      if (result.blockedByUpdateDownload) {
        showTVToast('正在下载应用更新包，请等待下载完成后再清理缓存', { tone: 'warn' })
        return
      }
      if (updateStatusRef.current === 'downloaded') {
        updateStatusRef.current = updateInfo ? 'available' : 'idle'
        setUpdateStatus(updateStatusRef.current)
        setUpdateMessage(updateInfo ? tvText.updateAvailable : '')
      }
      showTVToast(buildTVCacheClearToast({
        freedBytes: result.freedBytes,
        clearedMetaCount: result.clearedMetaCount,
        remainingAudioBytes: result.after.audioBytes,
        isPlaying: playerState.isPlay,
      }))
    } catch {
      if (mountedRef.current) showTVToast('清理缓存失败，请稍后重试', { tone: 'warn' })
    } finally {
      cacheBusyRef.current = false
      if (mountedRef.current) setCacheClearing(false)
    }
  }, [updateInfo])

  const showAudioCacheLimitPicker = useCallback(() => {
    const currentLimit = String(audioCacheLimit || '1024').trim()
    showTVDialog({
      title: '音频缓存上限',
      message: '限制已播放歌曲占用的本地磁盘空间，超出后自动淘汰最早缓存；修改后在下次启动应用时生效。',
      buttons: [
        ...TV_AUDIO_CACHE_LIMIT_OPTIONS.map(opt => {
          const isCurrent = currentLimit === opt.value
          return {
            label: `${isCurrent ? '● ' : ''}${opt.label}（${opt.desc}）`,
            tone: (isCurrent ? 'primary' : 'dark') as 'primary' | 'dark',
            autoFocus: isCurrent,
            onPress: () => {
              updateSetting({ 'player.cacheSize': opt.value })
              showTVToast(`音频缓存上限已设为 ${formatTVAudioCacheLimitLabel(opt.value)}（重启生效）`)
            },
          }
        }),
        { label: '取消', tone: 'dark', fullWidth: true },
      ],
    })
  }, [audioCacheLimit])

  const showCacheManagerDialog = useCallback(() => {
    if (cacheBusyRef.current) return
    void refreshCacheSummary()
    const summary = cacheSummary
    const limitLabel = formatTVAudioCacheLimitLabel(audioCacheLimit)
    const metaCount = summary ? (summary.musicUrlCount + summary.lyricCount + summary.otherSourceCount) : 0
    const detailLines = summary
      ? [
          `音频播放缓存：${formatTVCacheBytes(summary.audioBytes)}（当前上限 ${limitLabel}）`,
          `图片、历史安装包与临时文件：${formatTVCacheBytes(summary.appBytes)}`,
          `播放链接与原始歌词缓存：${metaCount} 条`,
          '说明：清理缓存绝不会删除我的歌单、我的收藏、最近播放、关注歌手、搜索历史或自定义音源。',
        ].join('\n')
      : '正在统计缓存占用……\n说明：清理缓存绝不会删除我的歌单、收藏、最近播放、关注歌手或自定义音源。'
    showTVDialog({
      title: '缓存与存储',
      message: detailLines,
      buttons: [
        {
          label: '立即清理全部缓存',
          tone: 'primary',
          autoFocus: true,
          onPress: () => { void handleRunClearCache('all') },
        },
        {
          label: '仅清理音频与图片缓存',
          tone: 'dark',
          onPress: () => { void handleRunClearCache('media') },
        },
        {
          label: `调整音频缓存上限（${limitLabel}）`,
          tone: 'dark',
          onPress: showAudioCacheLimitPicker,
        },
        { label: '取消', tone: 'dark' },
      ],
    })
  }, [audioCacheLimit, cacheSummary, handleRunClearCache, refreshCacheSummary, showAudioCacheLimitPicker])

  const sourceRowHandle = sourceRowFocus.getNodeHandle() ?? undefined
  const qualityRowHandle = qualityRowFocus.getNodeHandle() ?? undefined
  const lanRowHandle = lanRowFocus.getNodeHandle() ?? undefined
  const cacheRowHandle = cacheRowFocus.getNodeHandle() ?? undefined
  const updateRowHandle = updateRowFocus.getNodeHandle() ?? undefined
  const cacheSubtitle = buildTVCacheSubtitle(cacheSummary, audioCacheLimit)
  const cachePillLabel = cacheClearing
    ? '清理中…'
    : (cacheSummary && cacheSummary.totalBytes > 0 ? `${formatTVCacheBytes(cacheSummary.totalBytes)} ›` : '清理缓存 ›')

  const contentBody = (
    <>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        scrollEventThrottle={80}
        onScroll={event => { scrollYRef.current = event.nativeEvent.contentOffset.y }}
        onLayout={event => { viewportHRef.current = event.nativeEvent.layout.height }}
      >
        <View style={styles.header}>
          <TVText variant="pageTitle" style={styles.title}>{tvText.settings}</TVText>
          <TVText variant="body" color={palette.subtext} style={styles.subtitle}>音源管理、音质选择、手机互联、缓存清理与应用更新 · 按 OK 立即操作</TVText>
        </View>

        <View onLayout={event => { panelTopRef.current = event.nativeEvent.layout.y }}>
          <TVGlassPanel style={styles.panel}>
            <View style={styles.rowList}>
              <View onLayout={event => { rowBoxRef.current.source = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height } }}>
                <Focusable
                  ref={sourceRowFocus.ref as any}
                  style={[
                    styles.row,
                    { backgroundColor: palette.cardBg, borderColor: palette.border },
                    activeSource ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
                  ]}
                  focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
                  hasTVPreferredFocus={!embedded && !openedForUpdate}
                  onTVFocusChange={focused => { if (focused) revealSettingRow('source') }}
                  onPress={() => { setSourceModalVisible(true) }}
                  nextFocusUp={getActiveTabHandle() ?? undefined}
                  nextFocusDown={qualityRowHandle}
                  nextFocusLeft={sourceRowHandle}
                  nextFocusRight={sourceRowHandle}
                >
                  {focused => (
                    <>
                      <View style={styles.rowBody}>
                        <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                          {`${tvText.source}管理`}
                        </TVText>
                        <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                          {sourceSubtitle}
                        </TVText>
                        {importMessage ? (
                          <TVText
                            variant="caption"
                            color={focused
                              ? (importMessage === tvText.importSuccess ? palette.focusSurfaceAccent : '#B45309')
                              : (importMessage === tvText.importSuccess ? palette.accentText : palette.warnText)}
                            style={styles.rowExtra}
                            numberOfLines={1}
                          >
                            {importMessage}
                          </TVText>
                        ) : null}
                      </View>
                      <View
                        style={[
                          styles.actionPill,
                          focused
                            ? { backgroundColor: palette.focusSurfaceAccent, borderColor: palette.focusSurfaceAccent }
                            : { backgroundColor: palette.accentBg, borderColor: palette.accentBorder },
                        ]}
                      >
                        <Text
                          style={[
                            styles.actionPillText,
                            { color: focused ? '#FFFFFF' : palette.accentText },
                            focused ? styles.actionPillTextBold : null,
                          ]}
                          numberOfLines={1}
                        >
                          {sourcePillLabel}
                        </Text>
                      </View>
                    </>
                  )}
                </Focusable>
              </View>

              <View onLayout={event => { rowBoxRef.current.quality = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height } }}>
                <Focusable
                  ref={qualityRowFocus.ref as any}
                  style={[styles.row, { backgroundColor: palette.cardBg, borderColor: palette.border }]}
                  focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
                  onTVFocusChange={focused => { if (focused) revealSettingRow('quality') }}
                  onPress={showQualityPicker}
                  nextFocusUp={sourceRowHandle}
                  nextFocusDown={lanRowHandle}
                  nextFocusLeft={qualityRowHandle}
                  nextFocusRight={qualityRowHandle}
                >
                  {focused => (
                    <>
                      <View style={styles.rowBody}>
                        <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                          音乐音质
                        </TVText>
                        <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.rowDesc} numberOfLines={1}>
                          逐首自动匹配 · 不支持自动降档 · 失败换源
                        </TVText>
                      </View>
                      <View
                        style={[
                          styles.actionPill,
                          focused
                            ? { backgroundColor: palette.focusSurfacePillBg, borderColor: palette.focusSurfacePillBorder }
                            : { backgroundColor: palette.pillBg, borderColor: palette.border },
                        ]}
                      >
                        <Text
                          style={[
                            styles.actionPillText,
                            { color: focused ? palette.focusSurfacePillText : palette.accentText },
                            focused ? styles.actionPillTextBold : null,
                          ]}
                          numberOfLines={1}
                        >
                          {`${qualityLabel(playQuality)} ›`}
                        </Text>
                      </View>
                    </>
                  )}
                </Focusable>
              </View>

              <View onLayout={event => { rowBoxRef.current.lan = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height } }}>
                <Focusable
                  ref={lanRowFocus.ref as any}
                  style={[
                    styles.row,
                    { backgroundColor: palette.cardBg, borderColor: palette.border },
                    tvLanSession.running ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
                  ]}
                  focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
                  onTVFocusChange={focused => { if (focused) revealSettingRow('lan') }}
                  onPress={() => {
                    if (lanRunning) handleCloseLanImport()
                    else void handleOpenLanImport()
                  }}
                  onLongPress={tvLanSession.running ? handleStopLanSession : undefined}
                  nextFocusUp={qualityRowHandle}
                  nextFocusDown={cacheRowHandle ?? updateRowHandle}
                  nextFocusLeft={lanRowHandle}
                  nextFocusRight={lanRowHandle}
                >
                  {focused => (
                    <>
                      <View style={styles.rowBody}>
                        <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                          {tvText.importApi}
                        </TVText>
                        <TVText
                          variant="caption"
                          color={focused
                            ? (tvLanSession.running && tvLanSession.phoneConnected ? palette.focusSurfaceAccent : palette.focusSurfaceSubtext)
                            : (tvLanSession.running ? (tvLanSession.phoneConnected ? palette.accentText : palette.subtext) : (everStopped ? palette.warnText : palette.subtext))}
                          style={styles.rowDesc}
                          numberOfLines={2}
                        >
                          {lanSubtitle}
                        </TVText>
                      </View>
                      <View
                        style={[
                          styles.actionPill,
                          focused
                            ? (tvLanSession.running
                                ? { backgroundColor: palette.focusSurfaceAccent, borderColor: palette.focusSurfaceAccent }
                                : { backgroundColor: palette.focusSurfacePillBg, borderColor: palette.focusSurfacePillBorder })
                            : (tvLanSession.running
                                ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder }
                                : { backgroundColor: palette.pillBg, borderColor: palette.border }),
                        ]}
                      >
                        <Text
                          style={[
                            styles.actionPillText,
                            {
                              color: focused
                                ? (tvLanSession.running ? '#FFFFFF' : palette.focusSurfacePillText)
                                : (tvLanSession.running ? palette.accentText : palette.text),
                            },
                            focused ? styles.actionPillTextBold : null,
                          ]}
                          numberOfLines={1}
                        >
                          {lanPillLabel}
                        </Text>
                      </View>
                    </>
                  )}
                </Focusable>
              </View>

              <View onLayout={event => { rowBoxRef.current.cache = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height } }}>
                <Focusable
                  ref={cacheRowFocus.ref as any}
                  style={[styles.row, { backgroundColor: palette.cardBg, borderColor: palette.border }]}
                  focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
                  onTVFocusChange={focused => { if (focused) revealSettingRow('cache') }}
                  onPress={showCacheManagerDialog}
                  nextFocusUp={lanRowHandle}
                  nextFocusDown={updateRowHandle}
                  nextFocusLeft={cacheRowHandle}
                  nextFocusRight={cacheRowHandle}
                >
                  {focused => (
                    <>
                      <View style={styles.rowBody}>
                        <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                          缓存与存储
                        </TVText>
                        <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : palette.subtext} style={styles.rowDesc} numberOfLines={2}>
                          {cacheSubtitle}
                        </TVText>
                      </View>
                      <View
                        style={[
                          styles.actionPill,
                          focused
                            ? { backgroundColor: palette.focusSurfacePillBg, borderColor: palette.focusSurfacePillBorder }
                            : { backgroundColor: palette.pillBg, borderColor: palette.border },
                        ]}
                      >
                        <Text
                          style={[
                            styles.actionPillText,
                            { color: focused ? palette.focusSurfacePillText : palette.accentText },
                            focused ? styles.actionPillTextBold : null,
                          ]}
                          numberOfLines={1}
                        >
                          {cachePillLabel}
                        </Text>
                      </View>
                    </>
                  )}
                </Focusable>
              </View>

              <View onLayout={event => { rowBoxRef.current.update = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height } }}>
                <Focusable
                  ref={updateRowFocus.ref as any}
                  style={[
                    styles.row,
                    { backgroundColor: palette.cardBg, borderColor: palette.border },
                    updateHighlight ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder } : null,
                  ]}
                  focusStyle={{ backgroundColor: palette.focusSurfaceBg, borderColor: palette.focusSurfaceBorder }}
                  hasTVPreferredFocus={!embedded && openedForUpdate}
                  onTVFocusChange={focused => { if (focused) revealSettingRow('update') }}
                  onPress={() => { void handleUpdatePress() }}
                  onLongPress={handleOpenProjectQr}
                  nextFocusUp={cacheRowHandle ?? lanRowHandle}
                  nextFocusDown={updateRowHandle}
                  nextFocusLeft={updateRowHandle}
                  nextFocusRight={updateRowHandle}
                >
                  {focused => (
                    <>
                      <View style={styles.rowBody}>
                        <TVText variant="cardTitle" color={focused ? palette.focusSurfaceText : palette.text} numberOfLines={1}>
                          {`${tvText.appUpdate}${dot}${tvText.currentVersion} v${TV_CURRENT_VERSION}`}
                        </TVText>
                        <TVText variant="caption" color={focused ? palette.focusSurfaceSubtext : (updateInfo ? palette.accentText : palette.subtext)} style={styles.rowDesc} numberOfLines={2}>
                          {updateMetaLine}
                        </TVText>
                        {updateStatusLine ? (
                          <TVText
                            variant="caption"
                            color={focused
                              ? (updateStatus === 'error' ? '#B91C1C' : palette.focusSurfaceAccent)
                              : (updateStatus === 'error' ? palette.warnText : palette.accentText)}
                            style={styles.rowExtra}
                            numberOfLines={1}
                          >
                            {updateStatusLine}
                          </TVText>
                        ) : null}
                      </View>
                      <View
                        style={[
                          styles.actionPill,
                          focused
                            ? (updateHighlight
                                ? { backgroundColor: palette.focusSurfaceAccent, borderColor: palette.focusSurfaceAccent }
                                : { backgroundColor: palette.focusSurfacePillBg, borderColor: palette.focusSurfacePillBorder })
                            : (updateHighlight
                                ? { backgroundColor: palette.accentBg, borderColor: palette.accentBorder }
                                : { backgroundColor: palette.pillBg, borderColor: palette.border }),
                        ]}
                      >
                        <Text
                          style={[
                            styles.actionPillText,
                            {
                              color: focused
                                ? (updateHighlight ? '#FFFFFF' : palette.focusSurfacePillText)
                                : (updateHighlight ? palette.accentText : palette.text),
                            },
                            focused ? styles.actionPillTextBold : null,
                          ]}
                          numberOfLines={1}
                        >
                          {updateButtonLabel}
                        </Text>
                      </View>
                    </>
                  )}
                </Focusable>
              </View>
            </View>
          </TVGlassPanel>
        </View>
      </ScrollView>

      <TVSourceManagerModal
        visible={sourceModalVisible}
        componentId={componentId}
        sources={sourceModalItems}
        onSelect={src => {
          setApiSource(src.id)
          showTVToast(`已切换音源：${src.name}`, { tone: 'success' })
        }}
        onManage={src => { showSourceActionMenu(src) }}
        onOpenLanImport={handleOpenLanFromSourceModal}
        onClose={handleCloseSourceModal}
      />

      {/* 手机侧操作的结果弹窗统一走全局 showTVDialog（本页 Host 渲染），
          避免局部弹窗与其他全局弹窗叠加、双弹窗同时吃按键 */}
      {qrImage ? (
        <TVOverlayPortal>
          <Pressable focusable={false} onPress={handleCloseLanImport} style={styles.qrOverlay}>
            <View style={styles.qrCard}>
              <Image source={{ uri: qrImage }} style={styles.qrBigImage} />
            </View>
            <TVText variant="body" color="#F7F8FB" style={styles.qrOverlayHint}>手机扫码打开页面，可导入音源/歌单、新建歌单、配置数据同步或远程搜歌</TVText>
            <TVText variant="caption" color="rgba(247,248,251,0.72)" style={styles.qrUrlText} numberOfLines={2}>{qrUrl}</TVText>
            <TVText variant="caption" color={tvColors.warn} style={styles.qrOverlayHint}>⚠ 手机与电视需同一局域网 · 按 OK / 返回键或轻点屏幕收起二维码（手机页保持连接，断开请到设置页长按手机互联）</TVText>
          </Pressable>
        </TVOverlayPortal>
      ) : null}
    </>
  )

  if (embedded) return contentBody

  return (
    <TVStandaloneTabScaffold>
      <TVTopTabs
        items={createTVTabs(componentId, 'settings')}
        activeId="settings"
        subtitle={tvText.settings}
        backComponentId={componentId}
        nextFocusDown={sourceRowHandle}
        activeTabRef={activeTabFocus}
        onActiveTabReady={settingsFocusRefresh}
      />
      {contentBody}
    </TVStandaloneTabScaffold>
  )
}

const styles: Record<string, ViewStyle | TextStyle | any> = {
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: tvSize(36) },
  header: { marginBottom: tvSize(18) },
  title: { fontSize: tvFont(40), lineHeight: tvFont(48) },
  subtitle: { marginTop: tvSize(6) },
  panel: { padding: tvSize(22) },
  rowList: { gap: tvSize(12) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tvSize(20),
    paddingHorizontal: tvSize(22),
    paddingVertical: tvSize(18),
    borderRadius: tvSize(20),
    borderWidth: 2,
  },
  rowBody: { flex: 1, minWidth: 0, gap: tvSize(5) },
  rowDesc: { lineHeight: tvFont(21) },
  rowExtra: { fontWeight: '700', lineHeight: tvFont(20) },
  actionPill: {
    minHeight: tvSize(42),
    paddingHorizontal: tvSize(18),
    paddingVertical: tvSize(9),
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexShrink: 0,
  },
  actionPillText: {
    fontSize: tvFont(16),
    fontWeight: '800',
  },
  actionPillTextBold: {},
  // 二维码居中弹层：全屏遮罩 + 中央白卡（elevation 严格低于 TVDialog=48，防止长按关闭确认框被遮挡）
  qrOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(2,3,8,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 900, elevation: 24, shadowColor: 'transparent', gap: tvSize(18), paddingHorizontal: tvSize(80) },
  qrCard: { backgroundColor: '#FFFFFF', borderRadius: tvSize(24), padding: tvSize(28), elevation: 26 },
  qrBigImage: { width: tvSize(420), height: tvSize(420) },
  qrOverlayHint: { textAlign: 'center' },
  qrUrlText: { textAlign: 'center', marginTop: tvSize(6) },
}

export default memo(TVSettings)
