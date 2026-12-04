import { memo, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { ScrollView, View, findNodeHandle, type ViewStyle } from 'react-native'
import TVAppleScaffold from '@/components/TV/TVAppleScaffold'
import TVTopTabs from '@/components/TV/TVTopTabs'
import TVHeroShelf from '@/components/TV/TVHeroShelf'
import TVShelf from '@/components/TV/TVShelf'
import TVPosterCard from '@/components/TV/TVPosterCard'
import TVButton from '@/components/TV/TVButton'
import TVText from '@/components/TV/TVText'
import type Focusable from '@/components/TV/Focusable'
import { tvColors, tvSize } from '@/theme/tv'
import { useTVTheme } from '@/theme/tvTheme'
import { setComponentId, updateSetting } from '@/core/common'
import { COMPONENT_IDS } from '@/config/constant'
import { togglePlay } from '@/core/player/player'
import { useIsPlay, usePlayerMusicInfo } from '@/store/player/hook'
import { useSettingValue } from '@/store/setting/hook'
import settingState from '@/store/setting/state'
import { getList as getSonglist } from '@/core/songlist'
import songlistState, { type ListInfoItem } from '@/store/songlist/state'
import { useBackHandler } from '@/utils/hooks/useBackHandler'
import { useTVRemoteActions } from '@/utils/hooks/useTVRemoteActions'
import { exitApp } from '@/utils/tools'
import { useTVFocusRef } from '@/components/TV/useTVFocusRef'
import { useTVFocusRefresh } from '@/components/TV/useTVFocusRefresh'
import { useNavigationComponentDidAppear } from '@/navigation/hooks'
import {
  pushTVDetailScreen,
  pushTVHistoryScreen,
  pushTVMyListScreen,
  pushTVPlayerScreen,
  pushTVPreferencesScreen,
  pushTVQueueScreen,
  pushTVSearchScreen,
  pushTVSettingsScreen,
} from '@/navigation/navigation'
import { createTVTabs, getSourceName } from './utils'
import { dot, tvText } from './labels'
import { getData } from '@/plugins/storage'
import { isTVDialogVisible, showTVDialog } from '@/components/TV/TVDialog'
import TVPactModal, { isTVPactModalVisible } from '@/components/TV/TVPactModal'
import { getActiveTVFocusScope, isTVDialogActive, scheduleTVInitialFocus } from '@/components/TV/tvFocusManager'
import { isTVSettingsScreenActive } from './Settings'
import { checkTVUpdate, isTVUpdateDownloading, setPendingTVUpdateAction } from './update'
import { buildTVUpdateDialogMessage, shouldShowAutoUpdatePrompt } from './updateUrlChain'
import {
  resolveStartupTabAction,
  resolveTVStartupTab,
  shouldRunStartupAutoUpdate,
  shouldShowTVPactModal,
} from './tvPreferences'
import pkg from '../../../package.json'

type FocusNode = ComponentRef<typeof Focusable> | null
type FocusRefMap = Record<string, FocusNode>

// 构建标记自动跟随 package.json（v1.9.25 教训：手工维护的版本号一定会忘——
// 226 之后连出 9 个构建标记纹丝不动，用户拿着旧包当新包测）
const BUILD_VERSION = (pkg as { version?: string }).version ?? ''
const BUILD_CODE = String((pkg as { versionCode?: number }).versionCode ?? '')
const STARTUP_UPDATE_DELAY_MS = 10_000
let startupUpdateCheckedThisSession = false
let startupTabConsumedThisSession = false

function TVHome({ componentId }: { componentId: string }) {
  const palette = useTVTheme()
  const musicInfo = usePlayerMusicInfo()
  const isPlay = useIsPlay()
  const pactAccepted = useSettingValue('tv.pactAccepted')
  const autoCheckUpdate = useSettingValue('tv.autoCheckUpdate')
  const startupTab = resolveTVStartupTab(useSettingValue('tv.startupTab'))
  const [songlists, setSonglists] = useState<ListInfoItem[]>([])
  const playFocus = useTVFocusRef()
  const queueFocus = useTVFocusRef()
  const searchFocus = useTVFocusRef()
  const firstCardFocus = useTVFocusRef()
  const contentScrollRef = useRef<ComponentRef<typeof ScrollView>>(null)
  const activeTabFocus = useRef<FocusNode>(null)
  const cardRefs = useRef<FocusRefMap>({})
  const sectionOffsetRef = useRef({ hero: 0, songlists: 0, songlistsHeight: 0 })
  const scrollYRef = useRef(0)
  const viewportHRef = useRef(0)
  const appearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const queueFocusRefresh = useTVFocusRefresh()

  useEffect(() => { setComponentId(COMPONENT_IDS.home, componentId) }, [componentId])
  useEffect(() => {
    mountedRef.current = true
    const refreshTimer = setTimeout(() => { queueFocusRefresh() }, 220)
    return () => {
      mountedRef.current = false
      clearTimeout(refreshTimer)
      if (appearTimerRef.current) clearTimeout(appearTimerRef.current)
    }
  }, [queueFocusRefresh])

  const handleAcceptPact = useCallback(() => {
    updateSetting({ 'tv.pactAccepted': true, 'common.isAgreePact': true })
    requestAnimationFrame(() => {
      if (!mountedRef.current) return
      queueFocusRefresh()
      scheduleTVInitialFocus()
    })
  }, [queueFocusRefresh])

  // 冷启动默认页面路由（偏好 → 默认启动页）：
  // 必须等版权协议确认完成后才执行，且每次冷启动仅消费一次，
  // 这样后续在「偏好」页修改默认启动页不会立即劫持当前屏幕。
  useEffect(() => {
    const decision = resolveStartupTabAction({
      pactAccepted,
      startupTab,
      alreadyConsumedThisSession: startupTabConsumedThisSession,
    })
    if (!decision.consumeSession) return
    startupTabConsumedThisSession = true
    const targetTab = decision.targetTab
    if (!targetTab) return
    const timer = setTimeout(() => {
      if (!mountedRef.current || isTVPactModalVisible()) return
      switch (targetTab) {
        case 'new':
          pushTVHistoryScreen(componentId)
          break
        case 'mylist':
          pushTVMyListScreen(componentId)
          break
        case 'search':
          pushTVSearchScreen(componentId)
          break
        case 'preferences':
          pushTVPreferencesScreen(componentId)
          break
        case 'settings':
          pushTVSettingsScreen(componentId)
          break
        default:
          break
      }
    }, 120)
    return () => { clearTimeout(timer) }
  }, [componentId, pactAccepted, startupTab])

  // 冷启动 10 秒自动静默检查更新（v1.9.28）：
  // - 必须等版权许可协议确认完成、且「偏好 → 启动自动检查更新」开启才执行；
  // - 每次冷启动查一次（去掉 24h 冷却），未检测到新版本或离线静默不弹；
  // - 检出新版弹窗点「去更新」直接带着 updateInfo 跳转设置页并立即开下。
  useEffect(() => {
    if (!shouldRunStartupAutoUpdate({
      pactAccepted,
      autoCheckUpdate,
      alreadyCheckedThisSession: startupUpdateCheckedThisSession,
    })) return

    let cancelled = false
    let deferTimer: ReturnType<typeof setTimeout> | null = null

    const timer = setTimeout(() => {
      if (cancelled || !mountedRef.current || startupUpdateCheckedThisSession) return
      if (!settingState.setting['tv.pactAccepted'] || !settingState.setting['tv.autoCheckUpdate']) return
      if (isTVPactModalVisible() || isTVUpdateDownloading()) return

      startupUpdateCheckedThisSession = true
      void checkTVUpdate().then(result => {
        if (cancelled || !mountedRef.current || !result.hasUpdate || !result.info || isTVUpdateDownloading()) return
        const latestInfo = result.info
        if (!shouldShowAutoUpdatePrompt(latestInfo.version, settingState.setting['tv.ignoredUpdateVersion'])) return

        let tries = 0
        const presentWhenIdle = () => {
          if (cancelled || !mountedRef.current || isTVUpdateDownloading()) return
          // 不仅检查 TVDialog，也检查 isTVDialogActive()（避免在全屏歌词或二维码弹层期间叠弹）
          if (isTVDialogVisible() || isTVDialogActive() || isTVPactModalVisible()) {
            if (++tries > 10) return
            deferTimer = setTimeout(presentWhenIdle, 2000)
            return
          }
          showTVDialog({
            title: `发现新版本 v${latestInfo.version}`,
            message: buildTVUpdateDialogMessage({
              currentVersion: latestInfo.currentVersion,
              version: latestInfo.version,
              sizeBytes: latestInfo.asset.size,
              body: latestInfo.body,
              fromSettings: false,
            }),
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
                  if (settingState.setting['tv.ignoredUpdateVersion']) {
                    updateSetting({ 'tv.ignoredUpdateVersion': '' })
                  }
                  setPendingTVUpdateAction({ info: latestInfo, autoDownload: true })
                  if (isTVSettingsScreenActive()) {
                    global.app_event.tvPendingUpdateReady()
                    return
                  }
                  pushTVSettingsScreen(getActiveTVFocusScope() ?? componentId)
                },
              },
            ],
          })
        }
        presentWhenIdle()
      }).catch(() => { })
    }, STARTUP_UPDATE_DELAY_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
      if (deferTimer) clearTimeout(deferTimer)
    }
  }, [autoCheckUpdate, componentId, pactAccepted])
  useBackHandler(() => {
    if (isTVPactModalVisible()) return true
    exitApp()
    return true
  })

  useTVRemoteActions({
    playPause: () => {
      if (isTVPactModalVisible()) return
      if (musicInfo.id) {
        togglePlay()
        pushTVPlayerScreen(componentId)
        return
      }
      pushTVSearchScreen(componentId)
    },
  }, componentId)

  // 排行榜推荐源跟随排行榜页选择（09-22 老板需求）：
  // 持久化键 tv_board_source（History 页写入），未选过时回退 sources[0]（酷我）
  const [boardSource, setBoardSource] = useState<LX.OnlineSource | null>(null)
  const readBoardSource = useCallback(() => {
    void getData<LX.OnlineSource>('tv_board_source').then(saved => {
      if (saved && songlistState.sources.includes(saved)) setBoardSource(saved)
    }).catch(() => { })
  }, [])
  useEffect(() => { readBoardSource() }, [readBoardSource])
  const songlistSource = boardSource ?? songlistState.sources[0]
  const sortId = songlistSource ? songlistState.sortList[songlistSource]?.[0]?.id : ''

  useEffect(() => {
    let mounted = true
    const load = async() => {
      try {
        const emptySonglistResult: Awaited<ReturnType<typeof getSonglist>> = {
          list: [],
          total: 0,
          page: 1,
          limit: 30,
          maxPage: 1,
          key: null,
          source: songlistSource ?? 'kw',
          tagId: '',
          sortId: sortId ?? '',
        }
        const songlistResult = songlistSource && sortId ? await getSonglist(songlistSource, '', sortId, 1) : emptySonglistResult
        if (!mounted) return
        setSonglists(songlistResult.list.slice(0, 12))
      } catch {
        if (!mounted) return
        setSonglists([])
      }
    }
    void load()
    return () => { mounted = false }
  }, [songlistSource, sortId])

  // 性能关键：ref 回调必须保持稳定引用，并且只在「节点真的换了」时才触发刷新。
  // 若每次渲染都新建箭头函数，React 会在每次提交时先以 null、再以节点调用它，
  // cardRefs 里的引用随之看似变化 → queueFocusRefresh() → setState → 再渲染，
  // 于是形成每帧一次的重渲染死循环（首页 30 多张卡片、每帧上百次 findNodeHandle），
  // 表现就是遥控器移动焦点明显卡顿。这里做两件事：缓存回调 + 按节点去重通知。
  const cardRefCallbacks = useRef<Record<string, (node: FocusNode) => void>>({})
  const notifiedCardNodes = useRef<Record<string, FocusNode>>({})

  const getCardRefCallback = (key: string, syncFirst = false) => {
    const cacheKey = `${key}_${syncFirst ? 1 : 0}`
    let callback = cardRefCallbacks.current[cacheKey]
    if (!callback) {
      callback = (node: FocusNode) => {
        cardRefs.current[key] = node
        if (!node) return
        const needSyncFirst = syncFirst && firstCardFocus.ref.current !== node
        if (needSyncFirst) firstCardFocus.ref.current = node as any
        const freshNode = notifiedCardNodes.current[key] !== node
        if (freshNode) notifiedCardNodes.current[key] = node
        if (freshNode || needSyncFirst) queueFocusRefresh()
      }
      cardRefCallbacks.current[cacheKey] = callback
    }
    return callback
  }
  const getActiveTabHandle = () => activeTabFocus.current ? findNodeHandle(activeTabFocus.current) : null
  const getCardHandle = (key?: string | null) => key && cardRefs.current[key] ? findNodeHandle(cardRefs.current[key]) : null
  const scrollToHero = useCallback((animated = true) => {
    contentScrollRef.current?.scrollTo({ y: 0, animated })
  }, [])
  const scrollToSonglists = useCallback((animated = true) => {
    const scroller = contentScrollRef.current
    if (!scroller) return
    const top = sectionOffsetRef.current.songlists
    const height = sectionOffsetRef.current.songlistsHeight
    const viewport = viewportHRef.current
    const margin = tvSize(14)
    if (viewport > 0 && height > 0) {
      const bottom = top + height
      const y = scrollYRef.current
      // 尽量把「分组标题 + 整排海报卡」完整带进视口；一屏已完整露出时不硬滚
      if (bottom > y + viewport - margin) {
        const targetY = Math.min(Math.max(0, top - margin), Math.max(0, bottom - viewport + margin))
        scroller.scrollTo({ y: targetY, animated })
      } else if (top < y + margin) {
        scroller.scrollTo({ y: Math.max(0, top - margin), animated })
      }
      return
    }
    scroller.scrollTo({ y: Math.max(0, top - margin), animated })
  }, [])
  const handleHeroFocusChange = useCallback((focused: boolean) => {
    if (focused) scrollToHero()
  }, [scrollToHero])
  const handleSonglistFocusChange = useCallback((focused: boolean) => {
    if (focused) scrollToSonglists()
  }, [scrollToSonglists])

  useNavigationComponentDidAppear(componentId, useCallback(() => {
    const resetHomeContent = () => { scrollToHero(false) }
    requestAnimationFrame(resetHomeContent)
    if (appearTimerRef.current) clearTimeout(appearTimerRef.current)
    appearTimerRef.current = setTimeout(() => {
      appearTimerRef.current = null
      resetHomeContent()
    }, 260)
    // 回到首页时重读排行榜页选的源，推荐架即时跟随（09-22）
    readBoardSource()
    queueFocusRefresh()
  }, [queueFocusRefresh, readBoardSource, scrollToHero]))

  const openSonglist = (songlist: ListInfoItem) => {
    pushTVDetailScreen(componentId, { type: 'songlist', id: songlist.id, source: songlist.source, title: songlist.name, subtitle: songlist.desc ?? songlist.author, songlist })
  }

  const heroTitle = musicInfo.name || tvText.livingRoom
  const heroSubtitle = musicInfo.id
    ? `${musicInfo.singer || tvText.unknownSinger}${dot}${isPlay ? tvText.playing : tvText.paused}`
    : tvText.allMusicDesc
  // Hero 上按「下」落到第一张推荐歌单卡：「我的歌单」已搬到顶部 Tab，不再出现在首页，
  // 所以焦点链改为指向下方第一条推荐内容（firstCardFocus 由首张推荐卡同步）。
  const hasSonglists = songlists.length > 0
  const heroNextDownHandle = hasSonglists ? (firstCardFocus.getNodeHandle() ?? undefined) : undefined
  const playHandle = playFocus.getNodeHandle() ?? undefined
  const queueHandle = queueFocus.getNodeHandle() ?? undefined
  const searchHandle = searchFocus.getNodeHandle() ?? undefined

  return (
    <View style={styles.screenRoot}>
      <TVAppleScaffold image={musicInfo.pic}>
        <TVTopTabs items={createTVTabs(componentId, 'home')} activeId="home" hasTVPreferredFocus nextFocusDown={playHandle} activeTabRef={activeTabFocus as any} onActiveTabReady={queueFocusRefresh} />
        <ScrollView
          ref={contentScrollRef}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={event => { scrollYRef.current = event.nativeEvent.contentOffset.y }}
          onLayout={event => { viewportHRef.current = event.nativeEvent.layout.height }}
        >
          <View onLayout={event => { sectionOffsetRef.current.hero = event.nativeEvent.layout.y }}>
            <TVHeroShelf kicker={tvText.todayRecommend} title={heroTitle} subtitle={heroSubtitle} image={musicInfo.pic}>
              <TVButton ref={playFocus.ref as any} label={musicInfo.id ? '查看详情' : tvText.viewSonglists} tone="dark" onFocus={() => { scrollToHero() }} onTVFocusChange={handleHeroFocusChange} onPress={() => {
                if (musicInfo.id) { pushTVPlayerScreen(componentId); return }
                pushTVMyListScreen(componentId)
              }} nextFocusUp={getActiveTabHandle() ?? playHandle} nextFocusLeft={playHandle} nextFocusRight={queueHandle ?? searchHandle ?? playHandle} nextFocusDown={hasSonglists ? heroNextDownHandle : playHandle} />
              <TVButton ref={queueFocus.ref as any} label={tvText.playlist} tone="dark" onFocus={() => { scrollToHero() }} onTVFocusChange={handleHeroFocusChange} onPress={() => { pushTVQueueScreen(componentId) }} nextFocusUp={getActiveTabHandle() ?? queueHandle} nextFocusLeft={playHandle ?? queueHandle} nextFocusRight={searchHandle ?? queueHandle} nextFocusDown={hasSonglists ? heroNextDownHandle : queueHandle} />
              <TVButton ref={searchFocus.ref as any} label={tvText.searchSong} tone="dark" onFocus={() => { scrollToHero() }} onTVFocusChange={handleHeroFocusChange} onPress={() => { pushTVSearchScreen(componentId) }} nextFocusUp={getActiveTabHandle() ?? searchHandle} nextFocusLeft={queueHandle ?? playHandle ?? searchHandle} nextFocusRight={searchHandle} nextFocusDown={hasSonglists ? heroNextDownHandle : searchHandle} />
            </TVHeroShelf>
          </View>

          <View onLayout={event => {
            sectionOffsetRef.current.songlists = event.nativeEvent.layout.y
            sectionOffsetRef.current.songlistsHeight = event.nativeEvent.layout.height
          }}
          >
            <TVShelf title={tvText.recommendSonglist} subtitle={songlistSource ? `${getSourceName(songlistSource)}` : tvText.loading}>
              {songlists.map((item, index) => {
                const key = `songlist_${item.source}_${item.id}`
                const nextKey = songlists[index + 1] ? `songlist_${songlists[index + 1].source}_${songlists[index + 1].id}` : null
                const prevKey = songlists[index - 1] ? `songlist_${songlists[index - 1].source}_${songlists[index - 1].id}` : null
                const selfHandle = getCardHandle(key) ?? undefined
                return <TVPosterCard key={key} ref={getCardRefCallback(key, index === 0) as any} title={item.name} subtitle={item.author || tvText.songlist} meta={item.play_count ? `${item.play_count}` : tvText.openSonglist} image={item.img} size="medium" tint={index % 2 ? tvColors.purple : tvColors.primary} onFocus={() => { scrollToSonglists() }} onTVFocusChange={handleSonglistFocusChange} onPress={() => { openSonglist(item) }} nextFocusUp={playHandle ?? getActiveTabHandle() ?? selfHandle} nextFocusLeft={getCardHandle(prevKey) ?? selfHandle} nextFocusRight={getCardHandle(nextKey) ?? selfHandle} nextFocusDown={selfHandle} />
              })}
            </TVShelf>
          </View>
          <View style={styles.bottomSpace} />
        </ScrollView>
        {/* 测试包构建标记（发布纪律：先让老板确认屏幕上的标记再测功能，验证通过后随正式版移除） */}
        <View style={styles.buildMark} pointerEvents="none">
          <TVText variant="caption" color={palette.dimText}>{`v${BUILD_VERSION} · ${BUILD_CODE}`}</TVText>
        </View>
      </TVAppleScaffold>
      <TVPactModal visible={shouldShowTVPactModal(pactAccepted)} onAccept={handleAcceptPact} />
    </View>
  )
}

const styles: Record<string, ViewStyle | any> = {
  screenRoot: { flex: 1 },
  bottomSpace: { height: 60 },
  buildMark: { position: 'absolute', right: tvSize(10), bottom: tvSize(6) },
}

export default memo(TVHome)
