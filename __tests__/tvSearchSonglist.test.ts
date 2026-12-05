import { test, eq, ok } from './harness'
import {
  chunkSonglistRows,
  computeSonglistGridLayout,
  computeSonglistHasMore,
  dedupeSonglistItems,
  formatSonglistCardMeta,
  getSonglistGridNeighbors,
  normalizeSonglistCoverUrl,
} from '../src/screens/TV/tvSearchSonglistLogic'
import type { ListInfoItem } from '../src/store/songlist/state'

const makeItem = (overrides: Partial<ListInfoItem>): ListInfoItem => ({
  id: '100',
  source: 'kw',
  name: '周杰伦精选歌单',
  author: '音乐达人',
  img: 'https://example.com/a.jpg',
  total: '48',
  play_count: '12.3万',
  ...overrides,
})

test('歌单封面 URL 归一化：自动修复 KG {size} 占位符并清洗空串', () => {
  eq(
    normalizeSonglistCoverUrl('http://imge.kugou.com/soft/collection/{size}/20230101.jpg'),
    'http://imge.kugou.com/soft/collection/400/20230101.jpg',
  )
  eq(normalizeSonglistCoverUrl('  https://cdn.example.com/1.png  '), 'https://cdn.example.com/1.png')
  eq(normalizeSonglistCoverUrl('   '), undefined)
  eq(normalizeSonglistCoverUrl(undefined), undefined)
})

test('歌单去重与清洗：按 source__id 去重、过滤无效条目并保留顺序', () => {
  const page1 = dedupeSonglistItems([
    makeItem({ source: 'kg', id: 'id_1', img: 'http://imge.kugou.com/{size}/a.jpg' }),
    makeItem({ source: 'kg', id: 'id_1', name: '重复项' }),
    makeItem({ source: 'tx', id: 'id_1', name: '同 ID 不同平台应保留' }),
    makeItem({ source: 'wy', id: '2', name: '   ' }),
  ])
  eq(page1.length, 2)
  eq(page1[0].img, 'http://imge.kugou.com/400/a.jpg')
  eq(page1[1].source, 'tx')

  const existing = new Set(['kg__id_1'])
  const page2 = dedupeSonglistItems([
    makeItem({ source: 'kg', id: 'id_1' }),
    makeItem({ source: 'wy', id: '999', name: '新歌单' }),
  ], existing)
  eq(page2.map(i => `${i.source}__${i.id}`), ['wy__999'])
})

test('歌单卡片副标题格式化：优先曲目数+播放量，缺失时回退作者与平台', () => {
  eq(formatSonglistCardMeta(makeItem({ total: '48', play_count: '12.3万' }), 'KW'), '48首 · 12.3万')
  eq(formatSonglistCardMeta(makeItem({ total: '0', play_count: '', author: '杰迷小站' }), 'TX'), '杰迷小站')
  eq(formatSonglistCardMeta(makeItem({ total: '', play_count: '', author: '' }), 'WY'), 'WY')
})

test('歌单海报墙自适应网格（优化 B1）：标准右侧面板 3 列、超宽 4 列、极窄 2 列', () => {
  const std = computeSonglistGridLayout(640)
  eq(std.columns, 3)
  ok(std.cardWidth >= 195 && std.cardWidth <= 210, `标准 3 列单卡宽度应约 200dp，实际 ${std.cardWidth}`)
  ok(std.coverHeight > 0 && std.cardHeight > std.coverHeight)
  ok(std.rowStride * 2 <= 470, `2 整行总高应适配右侧视口，实际 ${std.rowStride * 2}`)

  eq(computeSonglistGridLayout(960).columns, 4)
  eq(computeSonglistGridLayout(420).columns, 2)
})

test('歌单网格分块与四向焦点邻居：末行不满列时向下自动落末卡防死角', () => {
  const rows = chunkSonglistRows([0, 1, 2, 3, 4, 5, 6], 3)
  eq(rows.length, 3)
  eq(rows[2], [6])

  // 第 0 行第 0 列：上/左越界交由外层指回模式 Tab 与搜索键
  const topLeft = getSonglistGridNeighbors(0, 0, 7, 3)
  eq(topLeft.isFirstRow, true)
  eq(topLeft.isFirstCol, true)
  eq(topLeft.prevColIndex, null)
  eq(topLeft.nextColIndex, 1)
  eq(topLeft.upIndex, null)
  eq(topLeft.downIndex, 3)

  // 第 1 行第 2 列（index=5）：下一行只有 index=6，按下应钳位落到 index=6
  const midRight = getSonglistGridNeighbors(1, 2, 7, 3)
  eq(midRight.isLastRow, false)
  eq(midRight.nextColIndex, null)
  eq(midRight.downIndex, 6)

  // 末行第 0 列（index=6）
  const last = getSonglistGridNeighbors(2, 0, 7, 3)
  eq(last.isLastRow, true)
  eq(last.downIndex, null)
  eq(last.upIndex, 3)
})

test('歌单分页 hasMore 判定：区分聚合/单源，无新增时立即终止翻页', () => {
  eq(computeSonglistHasMore({ source: 'all', page: 1, total: 100, limit: 15, maxPages: { kw: 2, tx: 5 }, lastAddedCount: 15 }), true)
  eq(computeSonglistHasMore({ source: 'all', page: 5, total: 100, limit: 15, maxPages: { kw: 2, tx: 5 }, lastAddedCount: 10 }), false)
  eq(computeSonglistHasMore({ source: 'kw', page: 1, total: 40, limit: 18, lastAddedCount: 18 }), true)
  eq(computeSonglistHasMore({ source: 'kw', page: 3, total: 40, limit: 18, lastAddedCount: 4 }), false)
  eq(computeSonglistHasMore({ source: 'tx', page: 2, total: 999, limit: 18, lastAddedCount: 0 }), false)
})
