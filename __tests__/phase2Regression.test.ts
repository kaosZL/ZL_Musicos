import { test, eq } from './harness'
import { mergeSettingValues } from '../src/config/settingMerge'
import {
  resolveTVTopSafeInset,
  resolveTVTopSafeInsetMode,
  shouldTrackPlayerStopWithApp,
  TV_PREFERENCE_GROUPS,
} from '../src/screens/TV/tvPreferences'
import {
  buildDialogGridRows,
  resolveDialogButtonLayout,
  resolveDismissedDialogRequest,
  resolveInitialDialogButtonIndex,
  resolveNextDialogButtonIndex,
  runDialogButtonPress,
} from '../src/components/TV/tvDialogState'
import {
  parseKgBoardCovers,
  parseKwBoardCovers,
  parseMgBoardCovers,
  parseTxBoardCovers,
  parseWyBoardCovers,
} from '../src/core/boardCoverParser'

test('配置合并：允许保存原始类型数组（如 common.tvRemovedSources）并浅拷贝隔离', () => {
  const origin = {
    'common.apiSource': 'tv_preset_juhe',
    'common.tvRemovedSources': [] as string[],
    'player.isAutoSkipOnError': true,
  }
  const inputArr = ['tv_preset_juhe']
  const res = mergeSettingValues(origin, { 'common.tvRemovedSources': inputArr })
  eq(res.updatedSettingKeys, ['common.tvRemovedSources'])
  eq(res.setting['common.tvRemovedSources'], ['tv_preset_juhe'])
  // 浅拷贝隔离：外部变更不得污染合并结果
  inputArr.push('mutated')
  eq(res.setting['common.tvRemovedSources'], ['tv_preset_juhe'])
})

test('配置合并：数组元素相同时跳过更新，启动恢复时正常还原已删除预置源', () => {
  const origin = {
    'common.tvRemovedSources': ['tv_preset_juhe'],
    'common.apiSource': 'tv_preset_grass',
  }
  const same = mergeSettingValues(origin, { 'common.tvRemovedSources': ['tv_preset_juhe'] })
  eq(same.updatedSettingKeys, [])
  eq(same.updatedSetting, {})

  const restored = mergeSettingValues(
    { 'common.tvRemovedSources': [] as string[], 'common.apiSource': 'tv_preset_juhe' },
    { 'common.tvRemovedSources': ['tv_preset_juhe', 'tv_preset_grass'] },
  )
  eq(restored.updatedSettingKeys, ['common.tvRemovedSources'])
  eq(restored.setting['common.tvRemovedSources'], ['tv_preset_juhe', 'tv_preset_grass'])
})

test('配置合并：拒绝非法类型（非原始数组、数组与原始值错配）', () => {
  const origin = {
    'common.tvRemovedSources': [] as unknown[],
    'common.apiSource': 'tv_preset_juhe',
  }
  const bad1 = mergeSettingValues(origin, { 'common.tvRemovedSources': [{ id: 'bad' }] })
  eq(bad1.updatedSettingKeys, [])

  const bad2 = mergeSettingValues(origin, {
    'common.tvRemovedSources': 'not-an-array' as unknown as unknown[],
    'common.apiSource': ['wrong'] as unknown as string,
  })
  eq(bad2.updatedSettingKeys, [])
  eq(bad2.setting['common.apiSource'], 'tv_preset_juhe')
})

test('弹窗初始焦点：autoFocus > tone=primary > 索引 0', () => {
  // 二次删除确认弹窗：[取消(dark), 删除(danger, autoFocus: true)] → 默认焦在删除
  eq(resolveInitialDialogButtonIndex([
    { tone: 'dark' },
    { tone: 'danger', autoFocus: true },
  ]), 1)

  // 普通确认弹窗：[取消(dark), 确定(primary)] → 默认焦在确定
  eq(resolveInitialDialogButtonIndex([
    { tone: 'dark' },
    { tone: 'primary' },
  ]), 1)

  // 一级操作菜单：无 autoFocus 且无 primary → 安全落焦第 0 项（取消）
  eq(resolveInitialDialogButtonIndex([
    { tone: 'dark' },
    { tone: 'ghost' },
    { tone: 'danger' },
  ]), 0)

  // autoFocus 优先级高于 tone=primary
  eq(resolveInitialDialogButtonIndex([
    { tone: 'primary' },
    { tone: 'danger', autoFocus: true },
  ]), 1)

  eq(resolveInitialDialogButtonIndex([]), 0)
})

test('二级弹窗统一分布与四向导航：1单钮 / 2等宽横排 / 3-5纵向操作表 / 6+两列对称网格', () => {
  eq(resolveDialogButtonLayout(1), { mode: 'single', columns: 1 })
  eq(resolveDialogButtonLayout(2), { mode: 'row', columns: 2 })
  eq(resolveDialogButtonLayout(3), { mode: 'stack', columns: 1 })
  eq(resolveDialogButtonLayout(5), { mode: 'stack', columns: 1 })
  eq(resolveDialogButtonLayout(6), { mode: 'grid', columns: 2 })
  eq(resolveDialogButtonLayout(7), { mode: 'grid', columns: 2 })

  // 2 按钮横排：仅左右切换，上下原地保持
  const rowLayout = resolveDialogButtonLayout(2)
  eq(resolveNextDialogButtonIndex(0, 'right', 2, rowLayout), 1)
  eq(resolveNextDialogButtonIndex(1, 'left', 2, rowLayout), 0)
  eq(resolveNextDialogButtonIndex(0, 'down', 2, rowLayout), 0)

  // 4 按钮纵向操作表：上下与左右均可平滑移动
  const stackLayout = resolveDialogButtonLayout(4)
  eq(resolveNextDialogButtonIndex(0, 'down', 4, stackLayout), 1)
  eq(resolveNextDialogButtonIndex(1, 'right', 4, stackLayout), 2)
  eq(resolveNextDialogButtonIndex(2, 'up', 4, stackLayout), 1)
  eq(resolveNextDialogButtonIndex(1, 'left', 4, stackLayout), 0)

  // 7 按钮两列网格（最后一项第 6 位独占收底整行）：任意方向可达且无死胡同
  const gridLayout = resolveDialogButtonLayout(7)
  eq(resolveNextDialogButtonIndex(0, 'right', 7, gridLayout), 1)
  eq(resolveNextDialogButtonIndex(1, 'down', 7, gridLayout), 3)
  eq(resolveNextDialogButtonIndex(4, 'down', 7, gridLayout), 6)
  eq(resolveNextDialogButtonIndex(5, 'down', 7, gridLayout), 6)
  eq(resolveNextDialogButtonIndex(6, 'up', 7, gridLayout), 4)
  eq(resolveNextDialogButtonIndex(6, 'left', 7, gridLayout), 6)
  eq(resolveNextDialogButtonIndex(6, 'right', 7, gridLayout), 6)

  // 带显式 fullWidth 收底「取消」的网格弹窗（无论选项为偶数还是奇数，取消按钮始终独立拉长置于最底行）
  const oddWithFooter = [
    { tone: 'primary' as const },
    { tone: 'dark' as const },
    { tone: 'dark' as const },
    { tone: 'dark' as const },
    { tone: 'dark' as const },
    { tone: 'dark' as const },
    { tone: 'dark' as const },
    { tone: 'dark' as const, fullWidth: true },
  ]
  eq(buildDialogGridRows(8, oddWithFooter), [
    { indices: [0, 1], fullWidth: false },
    { indices: [2, 3], fullWidth: false },
    { indices: [4, 5], fullWidth: false },
    { indices: [6], fullWidth: false },
    { indices: [7], fullWidth: true },
  ])
  eq(resolveNextDialogButtonIndex(6, 'down', 8, gridLayout, oddWithFooter), 7)
  eq(resolveNextDialogButtonIndex(6, 'right', 8, gridLayout, oddWithFooter), 6)
  eq(resolveNextDialogButtonIndex(7, 'up', 8, gridLayout, oddWithFooter), 6)

  const even10WithFooter = [
    ...Array.from({ length: 10 }, () => ({ tone: 'dark' as const })),
    { tone: 'dark' as const, fullWidth: true },
  ]
  eq(buildDialogGridRows(11, even10WithFooter).length, 6)
  eq(resolveNextDialogButtonIndex(8, 'down', 11, gridLayout, even10WithFooter), 10)
  eq(resolveNextDialogButtonIndex(9, 'down', 11, gridLayout, even10WithFooter), 10)
  eq(resolveNextDialogButtonIndex(10, 'up', 11, gridLayout, even10WithFooter), 8)
  eq(resolveNextDialogButtonIndex(10, 'left', 11, gridLayout, even10WithFooter), 10)
  eq(resolveNextDialogButtonIndex(10, 'right', 11, gridLayout, even10WithFooter), 10)
})

test('连环弹窗按钮触发：LegacyRoot 同步 flush 覆写 onDismissRef/resetKeyRef 时绝不误关新弹窗', () => {
  const req1 = { title: '缓存与存储' }
  const req2 = { title: '音频缓存上限' }
  let active: typeof req1 | null = req1
  let resetKeyRef: unknown = req1
  let onDismissRef: (() => void) | undefined
  const makeDismiss = (closing: typeof req1) => () => {
    active = resolveDismissedDialogRequest(active, closing)
  }
  onDismissRef = makeDismiss(req1)

  // 1. 模拟 RN 0.73 Paper LegacyRoot：onPress 内同步切换为 req2 并立刻覆写两个 ref
  runDialogButtonPress({
    onPress: () => {
      active = req2
      resetKeyRef = req2
      onDismissRef = makeDismiss(req2)
    },
    getDismiss: () => onDismissRef,
    getResetKey: () => resetKeyRef,
  })
  eq(active, req2)

  // 2. 模拟批处理模式：onPress 先切状态但 ref 尚未刷新，仍应只关 req2 而保留 req3
  const req3 = { title: '三级确认' }
  runDialogButtonPress({
    onPress: () => {
      active = req3
    },
    getDismiss: () => onDismissRef,
    getResetKey: () => resetKeyRef,
  })
  eq(active, req3)

  // 3. 普通按钮不打开新弹窗：正常关闭当前弹窗
  resetKeyRef = req3
  onDismissRef = makeDismiss(req3)
  runDialogButtonPress({
    onPress: () => {},
    getDismiss: () => onDismissRef,
    getResetKey: () => resetKeyRef,
  })
  eq(active, null)
})

test('车机后台防停播与顶部安全区避让、播放页显隐开关纯逻辑（#42/#43/#49）', () => {
  // #42：TV 开启后台继续播放时 stopWithApp=false，防 FlymeAuto removeTask 误杀；关闭时为 true；手机端恒为 false
  eq(shouldTrackPlayerStopWithApp(true, true), false)
  eq(shouldTrackPlayerStopWithApp(true, false), true)
  eq(shouldTrackPlayerStopWithApp(false, false), false)
  eq(shouldTrackPlayerStopWithApp(false, true), false)

  // #49：顶部安全区避让解析（auto 跟随系统真实可见高度，手动档位覆盖，off 归零）
  eq(resolveTVTopSafeInsetMode(undefined), 'auto')
  eq(resolveTVTopSafeInsetMode('invalid'), 'auto')
  eq(resolveTVTopSafeInsetMode('72'), '72')
  eq(resolveTVTopSafeInset('auto', 0), 0)
  eq(resolveTVTopSafeInset('auto', 64), 64)
  eq(resolveTVTopSafeInset('auto', 260), 160)
  eq(resolveTVTopSafeInset('48', 0), 48)
  eq(resolveTVTopSafeInset('72', 0), 72)
  eq(resolveTVTopSafeInset('96', 20), 96)
  eq(resolveTVTopSafeInset('off', 80), 0)

  // #43/#49：偏好分组包含音质、进度条与顶部安全区配置项
  const allPrefKeys = TV_PREFERENCE_GROUPS.flatMap(g => g.items.map(i => i.key))
  eq(allPrefKeys.includes('tv.showPlayerQuality'), true)
  eq(allPrefKeys.includes('tv.showPlayerProgress'), true)
  eq(allPrefKeys.includes('tv.topSafeInset'), true)
})

test('榜单封面解析：KW / KG / TX / WY / MG 五平台提取正确并容错异常数据', () => {
  eq(parseKwBoardCovers({
    child: [
      { sourceid: '93', pic: 'http://img3.kwcdn.kuwo.cn/a.png' },
      { sourceid: '16', pic: '', pic2: '//img2.kwcdn.kuwo.cn/b.png' },
      { sourceid: '17', pic: 'not-a-url' },
    ],
  }), {
    93: 'http://img3.kwcdn.kuwo.cn/a.png',
    16: 'https://img2.kwcdn.kuwo.cn/b.png',
  })

  eq(parseKgBoardCovers({
    data: {
      info: [
        { rankid: 8888, imgurl: 'http://imge.kugou.com/mcommon/{size}/cover.png' },
        { rankid: 6666, imgurl: '', banner7url: 'http://imge.kugou.com/{size}/b.png' },
      ],
    },
  }), {
    8888: 'http://imge.kugou.com/mcommon/400/cover.png',
    6666: 'http://imge.kugou.com/400/b.png',
  })

  eq(parseTxBoardCovers({
    data: {
      topList: [
        { id: 26, picUrl: 'http://y.gtimg.cn/music/photo_new/hot.jpg' },
      ],
    },
  }), {
    26: 'http://y.gtimg.cn/music/photo_new/hot.jpg',
  })

  eq(parseWyBoardCovers({
    list: [
      { id: 19723756, coverImgUrl: 'https://p2.music.126.net/up.jpg' },
    ],
  }), {
    19723756: 'https://p2.music.126.net/up.jpg',
  })

  eq(parseMgBoardCovers({
    data: {
      contents: [
        {
          contents: [
            { rankId: '76557745', imageUrl: 'https://d.musicapp.migu.cn/a.webp' },
            { rankId: '76557745', imageUrl: 'https://d.musicapp.migu.cn/dup.webp' },
          ],
        },
      ],
    },
  }), {
    76557745: 'https://d.musicapp.migu.cn/a.webp',
  })

  // 异常入参均安全返回空对象
  eq(parseKwBoardCovers(null), {})
  eq(parseKgBoardCovers({}), {})
  eq(parseTxBoardCovers(undefined), {})
  eq(parseWyBoardCovers({ list: 'bad' }), {})
  eq(parseMgBoardCovers({ data: {} }), {})
})
