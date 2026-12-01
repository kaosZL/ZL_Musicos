import { memo, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, Text, View, type TextStyle, type ViewStyle } from 'react-native'
import { debugLog, exitApp, onTVRemoteEvent, setImePassthrough } from '@/utils/nativeModules/utils'
import { setTVDialogActive } from './tvFocusManager'
import { registerTVBack } from './tvBackManager'
import TVText from './TVText'
import { tvColors, tvFont, tvSize } from '@/theme/tv'

let visiblePactModalCount = 0
export const isTVPactModalVisible = () => visiblePactModalCount > 0

interface PactSection {
  heading: string
  body: string
}

const PACT_SECTIONS: PactSection[] = [
  {
    heading: '一、数据来源与音频说明',
    body: '1.1 本项目（ZL-Music TV，基于开源项目 LX Music 二次开发）基于 Apache License 2.0 许可证开源发行；以下条款为补充协议，如有冲突以本协议为准。\n1.2 本项目本身不内置、不存储、不分发任何版权音乐音频，仅从公开接口整理展示歌单/榜单等基础信息，不对数据准确性负责。\n1.3 在线音频播放依赖使用者自行导入或选择的第三方音源脚本返回的链接，本项目无法校验其准确性或可用性，可能出现音频不匹配或无法播放的情况。\n1.4 本地的歌单、收藏或同步服务数据均来自使用者自身设备或自连同步服务端，本项目不对这些数据的合法性与准确性负责。',
  },
  {
    heading: '二、版权数据与 24 小时清理义务',
    body: '2.1 使用本软件过程中产生的音频缓存、封面、歌词等数据均归原权利人所有，本项目不拥有任何版权。\n2.2 为避免侵权风险，使用者务必仅作个人学习、研究与技术测试之用，并在 24 小时内清除使用本软件所产生的相关版权缓存数据。',
  },
  {
    heading: '三、资源、名称与版权保护',
    body: '3.1 本项目内对各音乐平台的简称/别名仅作技术区分用途，无任何恶意；如涉及权益问题，可联系项目仓库更改或移除。\n3.2 音乐创作与平台运营不易，请尊重知识产权，支持正版音乐服务。',
  },
  {
    heading: '四、免责声明与使用限制',
    body: '4.1 本软件完全免费且开源发布，不接受任何商业合作、广告植入或付费售卖。\n4.2 禁止在违反当地法律法规或用于商业牟利的场景下使用本项目；因使用或无法使用本软件所引发的任何直接或间接损失及合规责任均由使用者自行承担。\n4.3 继续使用本软件即代表您已完整阅读并同意本协议全部内容。',
  },
]

interface Props {
  visible: boolean
  onAccept: () => void
}

const TVPactModal = ({ visible, onAccept }: Props) => {
  // 默认聚焦「同意并继续」（索引 1），无倒计时直接可点；左键可切到「不同意并退出」（索引 0）
  const [focusedIdx, setFocusedIdx] = useState(1)
  const focusedIdxRef = useRef(1)
  const onAcceptRef = useRef(onAccept)
  onAcceptRef.current = onAccept
  const scrollRef = useRef<ScrollView>(null)
  const scrollOffsetRef = useRef(0)
  const contentHeightRef = useRef(0)
  const viewportHeightRef = useRef(0)
  const visibleAtRef = useRef(0)
  const actedRef = useRef(false)

  const handleConfirm = () => {
    if (actedRef.current) return
    actedRef.current = true
    debugLog('版权许可协议: 用户点击同意并继续')
    onAcceptRef.current()
  }

  const handleReject = () => {
    if (actedRef.current) return
    actedRef.current = true
    debugLog('版权许可协议: 用户点击不同意并退出')
    exitApp()
  }

  useEffect(() => {
    if (!visible) return
    actedRef.current = false
    setImePassthrough(false)
    visiblePactModalCount += 1
    setTVDialogActive(true)
    focusedIdxRef.current = 1
    setFocusedIdx(1)
    scrollOffsetRef.current = 0
    visibleAtRef.current = Date.now()
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false })
    })

    const unsub = onTVRemoteEvent(({ eventType, eventKeyAction, repeatCount }) => {
      if (eventKeyAction !== 0) return
      if (eventType === 'up' || eventType === 'down') {
        const step = tvSize(120)
        const maxScroll = Math.max(0, contentHeightRef.current - viewportHeightRef.current)
        const nextY = eventType === 'down'
          ? Math.min(maxScroll, scrollOffsetRef.current + step)
          : Math.max(0, scrollOffsetRef.current - step)
        scrollOffsetRef.current = nextY
        scrollRef.current?.scrollTo({ y: nextY, animated: repeatCount === 0 })
        return
      }
      if (repeatCount > 0) return
      if (eventType === 'left' || eventType === 'right') {
        const next = eventType === 'left' ? 0 : 1
        focusedIdxRef.current = next
        setFocusedIdx(next)
      } else if (eventType === 'select') {
        if (Date.now() - visibleAtRef.current < 350) return
        if (focusedIdxRef.current === 0) handleReject()
        else handleConfirm()
      }
    })

    // 协议确认前最高优先级（z=400）拦截返回键，防止按 Back 绕过协议或误退首页
    const unregisterBack = registerTVBack({
      z: 400,
      handler: () => true,
    })

    return () => {
      visiblePactModalCount -= 1
      setTVDialogActive(false)
      unsub()
      unregisterBack()
    }
  }, [visible])

  if (!visible) return null

  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <View style={styles.header}>
          <TVText variant="sectionTitle" style={styles.title}>许可协议与版权声明</TVText>
          <TVText variant="caption" color={tvColors.subtext}>
            首次使用 ZL-Music TV 请先阅读并确认 · 遥控器 上/下键滚动条款，左/右键切换按钮
          </TVText>
        </View>

        <View style={styles.noticeBanner}>
          <TVText variant="caption" color={tvColors.warn} style={styles.noticeText}>
            本软件完全免费且开源发布，如果您是花钱购买的，请立即申请退款并给差评！
          </TVText>
        </View>

        <View
          style={styles.scrollWrap}
          onLayout={event => { viewportHeightRef.current = event.nativeEvent.layout.height }}
        >
          <ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator
            onContentSizeChange={(_, height) => { contentHeightRef.current = height }}
            onScroll={event => { scrollOffsetRef.current = event.nativeEvent.contentOffset.y }}
            scrollEventThrottle={16}
            contentContainerStyle={styles.scrollContent}
          >
            {PACT_SECTIONS.map(section => (
              <View key={section.heading} style={styles.sectionBlock}>
                <TVText variant="body" style={styles.sectionHeading}>{section.heading}</TVText>
                <TVText variant="caption" color={tvColors.subtext} style={styles.sectionBody}>{section.body}</TVText>
              </View>
            ))}
          </ScrollView>
        </View>

        <TVText variant="caption" color={tvColors.dimText} style={styles.footerTip}>
          点击「同意并继续」即表示您已阅读并接受上述协议；如不同意请选择「不同意并退出」。
        </TVText>

        <View style={styles.buttonRow}>
          <Pressable
            onPress={handleReject}
            style={[styles.btnBase, styles.btnDanger, focusedIdx === 0 && styles.btnFocusedDanger]}
          >
            <Text style={[styles.btnText, focusedIdx === 0 && styles.btnTextFocusedLight]} numberOfLines={1}>不同意并退出</Text>
          </Pressable>
          <Pressable
            onPress={handleConfirm}
            style={[styles.btnBase, styles.btnPrimary, focusedIdx === 1 && styles.btnFocused]}
          >
            <Text style={[styles.btnText, focusedIdx === 1 && styles.btnTextFocusedDark]} numberOfLines={1}>同意并继续</Text>
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(2,4,10,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1100,
    elevation: 60,
  },
  card: {
    width: tvSize(820),
    maxWidth: '88%',
    maxHeight: '88%',
    backgroundColor: 'rgba(18,21,32,0.98)',
    borderRadius: tvSize(28),
    borderWidth: 1,
    borderColor: tvColors.border,
    paddingTop: tvSize(26),
    paddingBottom: tvSize(22),
    paddingHorizontal: tvSize(30),
  },
  header: {
    gap: tvSize(6),
    marginBottom: tvSize(12),
  },
  title: {
    fontSize: tvFont(28),
    lineHeight: tvFont(34),
  },
  noticeBanner: {
    backgroundColor: 'rgba(241,195,109,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(241,195,109,0.34)',
    borderRadius: tvSize(14),
    paddingVertical: tvSize(9),
    paddingHorizontal: tvSize(14),
    marginBottom: tvSize(12),
  },
  noticeText: {
    fontWeight: '700',
    lineHeight: tvSize(21),
  },
  scrollWrap: {
    flexShrink: 1,
    height: tvSize(280),
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderRadius: tvSize(18),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    marginBottom: tvSize(12),
  },
  scrollContent: {
    paddingVertical: tvSize(14),
    paddingHorizontal: tvSize(18),
    gap: tvSize(14),
  },
  sectionBlock: {
    gap: tvSize(5),
  },
  sectionHeading: {
    fontWeight: '700',
    color: tvColors.text,
  },
  sectionBody: {
    lineHeight: tvSize(23),
  },
  footerTip: {
    marginBottom: tvSize(14),
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: tvSize(14),
  },
  btnBase: {
    minHeight: tvSize(54),
    minWidth: tvSize(180),
    paddingHorizontal: tvSize(26),
    paddingVertical: tvSize(13),
    borderRadius: tvSize(28),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  btnDanger: {
    backgroundColor: 'rgba(255,107,107,0.16)',
    borderColor: 'rgba(255,107,107,0.42)',
  },
  btnPrimary: {
    backgroundColor: 'rgba(138,173,255,0.22)',
    borderColor: 'rgba(138,173,255,0.52)',
  },
  btnFocused: {
    backgroundColor: tvColors.focusBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.05 }],
  },
  btnFocusedDanger: {
    backgroundColor: tvColors.focusDangerBg,
    borderColor: tvColors.focusRing,
    transform: [{ scale: 1.05 }],
  },
  btnText: {
    fontWeight: '800',
    fontSize: tvSize(18),
    color: '#FFFFFF',
  },
  btnTextFocusedDark: {
    color: tvColors.focusText,
    fontWeight: '900',
  },
  btnTextFocusedLight: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
}

export default memo(TVPactModal)
