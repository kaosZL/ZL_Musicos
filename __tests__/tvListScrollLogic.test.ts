import { test, eq } from './harness'
import { computeTVListRevealOffset, shallowEqualRecord } from '../src/screens/TV/tvListScrollLogic'

test('TV 列表按需滚屏：首行归零、可视区内返回 null 不滚屏、越出上下边界才滚动', () => {
  // 首行已在顶部 → 不滚
  eq(computeTVListRevealOffset({ index: 0, itemSize: 68, scrollY: 0, viewportHeight: 400 }), null)
  eq(computeTVListRevealOffset({ index: 0, itemSize: 68, scrollY: 0.5, viewportHeight: 400 }), null)
  // 首行但列表已下滚 → 回顶 0
  eq(computeTVListRevealOffset({ index: 0, itemSize: 68, scrollY: 120, viewportHeight: 400 }), 0)

  // viewport=400, itemSize=68, pad=Math.round(68*0.35)=24 → 安全可视区 [24, 376]
  // 第 1~4 行（bottom=136..340）均在安全区内 → 返回 null，杜绝每按必滚
  eq(computeTVListRevealOffset({ index: 1, itemSize: 68, scrollY: 0, viewportHeight: 400 }), null)
  eq(computeTVListRevealOffset({ index: 2, itemSize: 68, scrollY: 0, viewportHeight: 400 }), null)
  eq(computeTVListRevealOffset({ index: 4, itemSize: 68, scrollY: 0, viewportHeight: 400 }), null)

  // 第 5 行：top=340, bottom=408 > 376 → 滚到 408 - 400 + 24 = 32
  eq(computeTVListRevealOffset({ index: 5, itemSize: 68, scrollY: 0, viewportHeight: 400 }), 32)

  // 向上回滚：当前 scrollY=300，第 4 行 top=272 < 324 → 滚到 272 - 24 = 248
  eq(computeTVListRevealOffset({ index: 4, itemSize: 68, scrollY: 300, viewportHeight: 400 }), 248)

  // 带 headerOffset=6：第 5 行 bottom=414 → 414 - 400 + 24 = 38
  eq(computeTVListRevealOffset({ index: 5, itemSize: 68, headerOffset: 6, scrollY: 0, viewportHeight: 400 }), 38)

  // 视口尚未测量（0）→ 保守回退为保留 1 行上文
  eq(computeTVListRevealOffset({ index: 3, itemSize: 68, scrollY: 0, viewportHeight: 0 }), 136)
  eq(computeTVListRevealOffset({ index: 3, itemSize: 68, scrollY: 136, viewportHeight: 0 }), null)
})

test('shallowEqualRecord：键值完全一致返回 true，增删改返回 false', () => {
  eq(shallowEqualRecord({ a: 1, b: 2 }, { b: 2, a: 1 }), true)
  eq(shallowEqualRecord({ a: 'x' }, { a: 'x' }), true)
  eq(shallowEqualRecord({ a: 1 }, { a: 2 }), false)
  eq(shallowEqualRecord({ a: 1 }, { a: 1, b: 2 }), false)
})
