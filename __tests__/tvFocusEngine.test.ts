import { test, eq, ok } from './harness'
import {
  clearActiveTVFocusScope,
  focusPreferredTVTarget,
  focusTVTargetByRef,
  moveTVFocus,
  notifyTVTargetBlurred,
  notifyTVTargetFocused,
  registerTVFocusTarget,
  setActiveTVFocusScope,
  subscribeTVTargetFocusState,
  unregisterTVFocusTarget,
  updateTVFocusTarget,
} from '../src/components/TV/tvFocusManager'

let nextTag = 100

/** 造假焦点目标：独立句柄 + 同步 measure 回调（引擎的 measureInWindow 是异步回调，测试桩同步给值） */
const makeTarget = (scope: string, x: number, y: number, w = 100, h = 50, preferred = false) => {
  const ref = {
    __tag: nextTag++,
    measureInWindow(cb: (a: number, b: number, c: number, d: number) => void) { cb(x, y, w, h) },
    focus() { },
  } as any
  const id = registerTVFocusTarget(scope, ref, preferred)
  const states: boolean[] = []
  subscribeTVTargetFocusState(id, focused => { states.push(focused) })
  return { id, ref, states, focused: () => states[states.length - 1] === true }
}

const cleanup = (scope: string, ids: number[]) => {
  for (const id of ids) unregisterTVFocusTarget(id)
  clearActiveTVFocusScope(scope)
}

test('方向移动：纵向逐个下移', async() => {
  const scope = 'engine-t1'
  setActiveTVFocusScope(scope)
  const a = makeTarget(scope, 0, 0)
  const b = makeTarget(scope, 0, 100)
  const c = makeTarget(scope, 0, 200)
  await focusTVTargetByRef(a.ref)
  ok(await moveTVFocus('down'), '应有下移候选')
  ok(b.focused() && !a.focused(), '焦点应移到 b')
  ok(await moveTVFocus('down'), 'b 下还应能到 c')
  ok(c.focused(), '焦点应到 c')
  cleanup(scope, [a.id, b.id, c.id])
})

test('同排优先：副轴远离的候选不抢焦点（顶部导航条抢焦点类 bug 的回归测试）', async() => {
  const scope = 'engine-t2'
  setActiveTVFocusScope(scope)
  // active 在 (0,100)；A 在右侧但另一排（更近的主轴距离）；B 在右侧同排（更远的主轴距离）
  const active = makeTarget(scope, 0, 100)
  const farRow = makeTarget(scope, 300, 0)     // y∈[0,50]，与 active 无垂直重叠
  const sameRow = makeTarget(scope, 400, 100)  // y∈[100,150]，同排
  await focusTVTargetByRef(active.ref)
  ok(await moveTVFocus('right'))
  ok(sameRow.focused(), '同排候选应胜出')
  ok(!farRow.focused(), '另一排候选不应抢焦点')
  cleanup(scope, [active.id, farRow.id, sameRow.id])
})

test('显式 nextFocus 优先于空间打分', async() => {
  const scope = 'engine-t3'
  setActiveTVFocusScope(scope)
  const active = makeTarget(scope, 0, 0)
  const explicit = makeTarget(scope, 900, 500) // 空间上很远
  const nearer = makeTarget(scope, 150, 0)     // 空间上更近
  await focusTVTargetByRef(active.ref)
  updateTVFocusTarget(active.id, { nextFocusRight: explicit.ref.__tag })
  ok(await moveTVFocus('right'))
  ok(explicit.focused() && !nearer.focused(), '显式目标应优先')
  cleanup(scope, [active.id, explicit.id, nearer.id])
})

test('无候选时移动失败且焦点保持', async() => {
  const scope = 'engine-t4'
  setActiveTVFocusScope(scope)
  const alone = makeTarget(scope, 0, 0)
  await focusTVTargetByRef(alone.ref)
  eq(await moveTVFocus('right'), false, '右侧无候选应返回 false')
  ok(alone.focused(), '焦点保持不变')
  cleanup(scope, [alone.id])
})

test('preferred 兜底：无活动焦点时聚焦 preferred 目标', async() => {
  const scope = 'engine-t5'
  setActiveTVFocusScope(scope)
  const normal = makeTarget(scope, 0, 0)
  const preferred = makeTarget(scope, 0, 200, 100, 50, true)
  ok(await focusPreferredTVTarget())
  ok(preferred.focused() && !normal.focused())
  cleanup(scope, [normal.id, preferred.id])
})

test('活动目标卸载后回退到 preferred', async() => {
  const scope = 'engine-t6'
  setActiveTVFocusScope(scope)
  const preferred = makeTarget(scope, 0, 200, 100, 50, true)
  const temp = makeTarget(scope, 0, 0)
  await focusTVTargetByRef(temp.ref)
  ok(temp.focused())
  unregisterTVFocusTarget(temp.id) // 模拟聚焦目标随控制栏卸载
  ok(await focusPreferredTVTarget())
  ok(preferred.focused(), '应回退到 preferred')
  cleanup(scope, [preferred.id])
})

test('合并排队：测量在途时连发按键只记最新方向（长按连发不丢步）', async() => {
  const scope = 'engine-t7'
  setActiveTVFocusScope(scope)
  const a = makeTarget(scope, 0, 0)
  const b = makeTarget(scope, 0, 100)
  const c = makeTarget(scope, 0, 200)
  const d = makeTarget(scope, 0, 300)
  await focusTVTargetByRef(a.ref)
  // 不 await 连发三次下：第一次在途，后两次只保留最新方向 → 净效果前进两步
  void moveTVFocus('down')
  void moveTVFocus('down')
  void moveTVFocus('down')
  await new Promise(resolve => setTimeout(resolve, 100))
  ok(c.focused(), `合并排队后焦点应在 c（实际 ${a.focused() ? 'a' : b.focused() ? 'b' : c.focused() ? 'c' : d.focused() ? 'd' : '无'}）`)
  ok(!d.focused(), '第三次连发应被合并掉，不应到 d')
  cleanup(scope, [a.id, b.id, c.id, d.id])
})

test('横向严格同带截停：7 项顶栏按右到第 7 项后再按右，原地停住不斜飞到下方按钮', async() => {
  const scope = 'engine-t8'
  setActiveTVFocusScope(scope)
  const tabs = Array.from({ length: 7 }, (_, i) => makeTarget(scope, 100 + i * 110, 20, 96, 46))
  // 下方更靠右的按钮（旧逻辑回退全局打分时会把第 7 个 Tab 的右键吸过去）
  const lowerRight = makeTarget(scope, 950, 260, 140, 54)
  await focusTVTargetByRef(tabs[0].ref)
  for (let i = 1; i < tabs.length; i++) {
    ok(await moveTVFocus('right'), `第 ${i} 次按右应移到 tab[${i}]`)
    ok(tabs[i].focused(), `焦点应在 tab[${i}]`)
  }
  eq(await moveTVFocus('right'), false, '第 7 项再按右应截停返回 false')
  ok(tabs[6].focused(), '焦点必须停在第 7 项')
  ok(!lowerRight.focused(), '绝不能斜飞到下方更靠右的按钮')
  // 反方向回到第 0 项再按左同样停在原地
  for (let i = tabs.length - 2; i >= 0; i--) {
    ok(await moveTVFocus('left'))
    ok(tabs[i].focused())
  }
  eq(await moveTVFocus('left'), false, '第 0 项再按左应截停返回 false')
  ok(tabs[0].focused(), '焦点必须停在第 0 项')
  cleanup(scope, [...tabs.map(t => t.id), lowerRight.id])
})

test('显式自锁：nextFocus* 指回自己时原地截停（即便是纵向或同带存在其他候选）', async() => {
  const scope = 'engine-t9'
  setActiveTVFocusScope(scope)
  const locked = makeTarget(scope, 100, 100, 120, 50)
  const rightNeighbor = makeTarget(scope, 260, 100, 120, 50)
  const lowerNeighbor = makeTarget(scope, 100, 220, 120, 50)
  updateTVFocusTarget(locked.id, {
    nextFocusRight: locked.ref.__tag,
    nextFocusDown: locked.ref.__tag,
  })
  await focusTVTargetByRef(locked.ref)
  eq(await moveTVFocus('right'), false, '右自锁应原地截停')
  ok(locked.focused() && !rightNeighbor.focused(), '焦点应保持在 locked')
  eq(await moveTVFocus('down'), false, '下自锁应原地截停')
  ok(locked.focused() && !lowerNeighbor.focused(), '焦点应保持在 locked')
  cleanup(scope, [locked.id, rightNeighbor.id, lowerNeighbor.id])
})

test('纵向移动保留跨列兜底：靠右顶栏按「下」仍可进入靠左内容按钮', async() => {
  const scope = 'engine-t10'
  setActiveTVFocusScope(scope)
  const rightTopTab = makeTarget(scope, 900, 20, 96, 46)
  const leftHeroBtn = makeTarget(scope, 80, 220, 160, 52)
  await focusTVTargetByRef(rightTopTab.ref)
  ok(await moveTVFocus('down'), '纵向应允许回退到全局下方目标')
  ok(leftHeroBtn.focused(), '焦点应落到下方靠左按钮')
  cleanup(scope, [rightTopTab.id, leftHeroBtn.id])
})

test('O(1) 显式邻居快路径：即使同屏存在永不回调 measureInWindow 的半挂载视图，顶栏切换仍零延迟直达', async() => {
  const scope = 'engine-t11'
  setActiveTVFocusScope(scope)
  let measureCalls = 0
  const makeTrackedTab = () => {
    const ref = {
      __tag: nextTag++,
      measureInWindow(cb: (a: number, b: number, c: number, d: number) => void) {
        measureCalls++
        cb(0, 0, 100, 46)
      },
      focus() { },
    } as any
    const id = registerTVFocusTarget(scope, ref, false)
    const states: boolean[] = []
    subscribeTVTargetFocusState(id, focused => { states.push(focused) })
    return { id, ref, focused: () => states[states.length - 1] === true }
  }
  const tabA = makeTrackedTab()
  const tabB = makeTrackedTab()
  // 模拟一个正在挂载/卸载、measureInWindow 永远不回调的脏节点
  const hangingRef = { __tag: nextTag++, measureInWindow() { /* never resolves */ }, focus() { } } as any
  const hangingId = registerTVFocusTarget(scope, hangingRef, false)

  updateTVFocusTarget(tabA.id, { nextFocusRight: tabB.ref.__tag })
  updateTVFocusTarget(tabB.id, { nextFocusLeft: tabA.ref.__tag, nextFocusRight: tabB.ref.__tag })

  const t0 = Date.now()
  ok(await focusTVTargetByRef(tabA.ref))
  ok(await moveTVFocus('right'))
  ok(tabB.focused(), '应通过显式句柄零延迟直达 tabB')
  eq(await moveTVFocus('right'), false, '边缘自锁应零延迟截停')
  ok(await moveTVFocus('left'))
  ok(tabA.focused(), '应通过显式句柄零延迟返回 tabA')
  const elapsed = Date.now() - t0
  eq(measureCalls, 0, '显式快路径不应触发任何 measureInWindow 跨桥测量')
  ok(elapsed < 100, `显式切换不应被脏节点拖慢（耗时 ${elapsed}ms）`)
  cleanup(scope, [tabA.id, tabB.id, hangingId])
})

test('保活隐藏子树（active=false）：不参与焦点移动与兜底，重新激活后立即恢复可聚焦', async() => {
  const scope = 'engine-t12'
  setActiveTVFocusScope(scope)
  const topTab = makeTarget(scope, 100, 20, 96, 46)
  const hiddenCard = makeTarget(scope, 100, 160, 180, 120)
  const visibleCard = makeTarget(scope, 100, 220, 180, 120)

  updateTVFocusTarget(hiddenCard.id, { active: false })
  await focusTVTargetByRef(topTab.ref)
  ok(await moveTVFocus('down'))
  ok(visibleCard.focused() && !hiddenCard.focused(), '隐藏保活 Tab 内的卡片不得抢焦点')

  // 切回隐藏 Tab、隐藏旧 Tab
  updateTVFocusTarget(visibleCard.id, { active: false })
  updateTVFocusTarget(hiddenCard.id, { active: true })
  await focusTVTargetByRef(topTab.ref)
  ok(await moveTVFocus('down'))
  ok(hiddenCard.focused() && !visibleCard.focused(), '重新激活后的保活 Tab 卡片应立刻恢复可聚焦')
  cleanup(scope, [topTab.id, hiddenCard.id, visibleCard.id])
})

test('O(1) 倒排句柄索引：卸载目标后清理索引且同名 ref 更新后可即时命中', async() => {
  const scope = 'engine-t13'
  setActiveTVFocusScope(scope)
  const a = makeTarget(scope, 0, 0)
  const b = makeTarget(scope, 200, 0)
  updateTVFocusTarget(a.id, { nextFocusRight: b.ref.__tag })
  ok(await focusTVTargetByRef(a.ref))
  ok(await moveTVFocus('right'))
  ok(b.focused())

  // 卸载 b 后重新注册一个带新 tag 的目标并更新 a 的显式右邻居
  unregisterTVFocusTarget(b.id)
  const c = makeTarget(scope, 400, 0)
  updateTVFocusTarget(a.id, { nextFocusRight: c.ref.__tag })
  ok(await focusTVTargetByRef(a.ref))
  ok(await moveTVFocus('right'))
  ok(c.focused(), '更新索引后应零延迟命中新目标 c')
  cleanup(scope, [a.id, c.id])
})

test('同步零定时器显式快路径与 250ms 原生焦点回声拦截', async() => {
  const scope = 'engine-t14'
  setActiveTVFocusScope(scope)
  let measureCalls = 0
  const makeTracked = () => {
    const ref = {
      __tag: nextTag++,
      measureInWindow(cb: (a: number, b: number, c: number, d: number) => void) {
        measureCalls++
        cb(0, 0, 100, 46)
      },
      focus() { },
    } as any
    const id = registerTVFocusTarget(scope, ref, false)
    const states: boolean[] = []
    subscribeTVTargetFocusState(id, focused => { states.push(focused) })
    return { id, ref, focused: () => states[states.length - 1] === true }
  }
  const prev = makeTracked()
  const next = makeTracked()
  updateTVFocusTarget(prev.id, { nextFocusRight: next.ref.__tag })
  updateTVFocusTarget(next.id, { nextFocusLeft: prev.ref.__tag })
  ok(await focusTVTargetByRef(prev.ref))

  // 不 await：同步快路径必须在调用返回 Promise 前即刻更新焦点，且零 measureInWindow
  const movePromise = moveTVFocus('right')
  ok(next.focused() && !prev.focused(), '显式快路径应在同步阶段立刻切换焦点')
  eq(measureCalls, 0, '显式快路径不应触发任何 measureInWindow')

  // 模拟慢速 TV 在 250ms 内延迟回传旧目标的 onFocus 与当前目标的旧 onBlur
  eq(notifyTVTargetFocused(prev.id), false, '旧目标延迟 onFocus 回声应被拦截')
  eq(notifyTVTargetBlurred(next.id), false, '当前目标延迟 onBlur 回声应被拦截')
  eq(notifyTVTargetFocused(next.id), true, '当前目标自身 onFocus 应放行')
  eq(notifyTVTargetBlurred(prev.id), true, '非当前目标 onBlur 应正常放行')
  ok(next.focused() && !prev.focused(), '被拦截的旧回声不得把焦点倒拽回 prev')

  ok(await movePromise)
  cleanup(scope, [prev.id, next.id])
})
