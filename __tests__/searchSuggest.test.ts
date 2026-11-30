import { test, eq, ok } from './harness'
import { HOT_SONGS } from '../src/config/hotSongs'
import {
  appendSearchHistory,
  normalizeSearchHistory,
  removeSearchHistoryItem,
} from '../src/core/tvSearchHistoryLogic'
import {
  mergeHotWords,
  mergeSearchSuggestions,
  parseKwHotSearch,
  parseKwTipSearch,
  parseTxHotSearch,
  parseTxTipSearch,
} from '../src/core/searchSuggestLogic'

test('联网联想解析：KW / TX 提取关键词、HTML 实体解码、去重并容错异常载荷', () => {
  eq(parseKwTipSearch({
    WORDITEMS: [
      { RELWORD: ' 周杰伦 ' },
      { RELWORD: '周杰伦' },
      { RELWORD: 'S.H.E &amp; 周杰伦' },
      { RELWORD: 'It&#39;s OK' },
      { RELWORD: '晴天 周杰伦' },
      { RELWORD: '' },
    ],
  }), ['周杰伦', 'S.H.E & 周杰伦', "It's OK", '晴天 周杰伦'])

  eq(parseTxTipSearch({
    code: 0,
    data: {
      singer: { itemlist: [{ name: '周杰伦' }] },
      song: { itemlist: [{ name: '晴天', singer: '周杰伦' }, { name: '夜曲', singer: '周杰伦' }] },
    },
  }), ['周杰伦', '晴天 周杰伦', '夜曲 周杰伦'])

  eq(parseKwTipSearch(null), [])
  eq(parseTxTipSearch({ code: -1 }), [])
})

test('联网热搜解析：KW / TX 提取热词并过滤超长无效条目', () => {
  eq(parseKwHotSearch({
    status: 'ok',
    tagvalue: [
      { key: '慌啥子嘛' },
      { key: '慌啥子嘛' },
      { key: '这是一个特别特别特别特别特别长的广告营销标题不应该显示在热搜胶囊里' },
      { key: '白日梦醒' },
    ],
  }), ['慌啥子嘛', '白日梦醒'])

  eq(parseTxHotSearch({
    code: 0,
    hotkey: {
      data: {
        vec_hotkey: [{ query: '发如雪' }, { query: '传奇' }],
      },
    },
  }), ['发如雪', '传奇'])

  eq(parseKwHotSearch({ status: 'fail' }), [])
  eq(parseTxHotSearch({}), [])
})

test('混合搜索联想融合：本地精准优先 + 联网补齐新歌并按 keyword 去重', () => {
  const local = [
    { keyword: '晴天', label: '晴天 · 周杰伦', pinyin: 'qingtian', abbr: 'qt' },
    { keyword: '秋天不回来', label: '秋天不回来 · 王强', pinyin: 'qiutianbuhuilai', abbr: 'qtbhl' },
  ]
  const merged = mergeSearchSuggestions(local, ['晴天', '晴天 伴奏', '清甜山野谣'], 5)
  eq(merged.map(x => x.label), ['晴天 · 周杰伦', '秋天不回来 · 王强', '晴天 伴奏', '清甜山野谣'])

  // 本地无命中（如中文或最新网络热歌）→ 纯联网词直接填满
  const onlineOnly = mergeSearchSuggestions([], ['慌啥子嘛', '白日梦醒'], 5)
  eq(onlineOnly.map(x => x.keyword), ['慌啥子嘛', '白日梦醒'])
})

test('热门搜索融合：在线热搜优先，离线或为空时回退默认热词', () => {
  eq(mergeHotWords(['慌啥子嘛', '白日梦醒'], ['周杰伦', '林俊杰']).map(x => x.keyword), ['慌啥子嘛', '白日梦醒'])
  eq(mergeHotWords([], ['周杰伦', '林俊杰', '陈奕迅']).map(x => x.keyword), ['周杰伦', '林俊杰', '陈奕迅'])
})

test('本地热门歌曲词库完整性：无残缺 skip/空格条目', () => {
  ok(HOT_SONGS.length >= 240, `expected >= 240 songs, got ${HOT_SONGS.length}`)
  for (const song of HOT_SONGS) {
    ok(!!song.name && !!song.artist, `empty name/artist: ${JSON.stringify(song)}`)
    ok(/^[a-z]+$/.test(song.pinyin), `invalid pinyin for ${song.name}: ${song.pinyin}`)
    ok(/^[a-z]+$/.test(song.abbr) && song.abbr !== 'skip', `invalid abbr for ${song.name}: ${song.abbr}`)
  }
})

test('TV 搜索历史纯逻辑：规范化去重、追加置顶、上限截断与单条删除', () => {
  eq(normalizeSearchHistory([' 周杰伦 ', '周杰伦', '', 123, 'Jay', 'jay', '晴天']), ['周杰伦', 'Jay', '晴天'])
  eq(normalizeSearchHistory(['晴天'], 0), [])
  eq(appendSearchHistory(['林俊杰', '周杰伦'], '周杰伦'), ['周杰伦', '林俊杰'])
  eq(appendSearchHistory(['1', '2', '3', '4', '5', '6', '7', '8'], '9'), ['9', '1', '2', '3', '4', '5', '6', '7'])
  eq(removeSearchHistoryItem(['晴天', '稻香', '夜曲'], '稻香'), ['晴天', '夜曲'])
  eq(removeSearchHistoryItem(['晴天'], '晴天'), [])
})
