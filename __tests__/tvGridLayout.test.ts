import { test, eq, ok } from './harness'
import {
  computeResponsiveGridMetrics,
  estimateGridContainerWidth,
} from '../src/screens/TV/tvGridLayoutLogic'

test('跨分辨率响应网格布局：覆盖 720p / 1080p / 1440p / 4K / 超宽屏 / 窄平板车机，零越界且整行铺满', () => {
  // 1080p (960dp 宽，页面左右边距 122dp + 面板内边距 50dp + 2dp 边框 = 786dp 容器)
  const w1080 = estimateGridContainerWidth(960, 174)
  const m1080 = computeResponsiveGridMetrics({ containerWidth: w1080, minCardWidth: 169, gap: 16 })
  eq(m1080.cols, 4)
  eq(m1080.cardWidth, 184)
  ok(m1080.cols * m1080.cardWidth + (m1080.cols - 1) * 16 <= w1080 - 2)

  // 720p (853dp 宽，同比例扣边距)
  const w720 = estimateGridContainerWidth(853, 158)
  const m720 = computeResponsiveGridMetrics({ containerWidth: w720, minCardWidth: 169, gap: 16 })
  eq(m720.cols, 3)
  ok(m720.cols * m720.cardWidth + (m720.cols - 1) * 16 <= w720 - 2)

  // 21:9 超宽屏 / 4K 宽屏（1440dp 容器宽）
  const mWide = computeResponsiveGridMetrics({ containerWidth: 1440, minCardWidth: 188, gap: 18 })
  ok(mWide.cols >= 6, `超宽屏应自动扩列，实际 ${mWide.cols}`)
  ok(mWide.cols * mWide.cardWidth + (mWide.cols - 1) * 18 <= 1438)

  // 窄车机 / 分屏（420dp 容器宽）
  const mNarrow = computeResponsiveGridMetrics({ containerWidth: 420, minCardWidth: 188, gap: 16 })
  eq(mNarrow.cols, 2)
  eq(mNarrow.cardWidth, 201)
  ok(mNarrow.cols * mNarrow.cardWidth + 16 <= 418)

  // 异常输入容错（0 / NaN / 负宽）
  const mInvalid = computeResponsiveGridMetrics({ containerWidth: NaN, minCardWidth: 188, gap: 18 })
  eq(mInvalid.cols, 2)
  eq(mInvalid.cardWidth, 120)
  eq(estimateGridContainerWidth(-100, 50), 0)
})
