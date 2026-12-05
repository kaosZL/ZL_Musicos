import { test, eq } from './harness'
import {
  GITHUB_RELEASES_URL,
  UPDATE_SUMMARY_FALLBACK,
  buildDownloadCandidates,
  buildTVUpdateDialogMessage,
  formatTVUpdateSummary,
  resolveTVUpdateQrUrl,
  shouldShowAutoUpdatePrompt,
  validateDownloadedApk,
} from '../src/screens/TV/updateUrlChain'

const GH = 'https://github.com/kaosZL/ZL_Musicos/releases/download/v1.9.23/ZL-Musicos-v1.9.23-arm64-v8a.apk'

test('GitHub 直链：补各镜像前缀', () => {
  eq(buildDownloadCandidates(GH), [GH, 'https://ghfast.top/' + GH, 'https://gh-proxy.com/' + GH])
})

test('已带镜像前缀的清单链接：补原链与其他镜像（ghfast 重复项被去重）', () => {
  const mirrored = 'https://ghfast.top/' + GH
  eq(buildDownloadCandidates(mirrored), [
    mirrored,
    GH,
    'https://gh-proxy.com/' + GH,
  ])
})

test('候选去重', () => {
  const mirrored = 'https://gh-proxy.com/' + GH
  const list = buildDownloadCandidates(mirrored)
  eq(new Set(list).size, list.length, '候选链不应有重复')
})

test('与 GitHub 无关的 URL：原样单候选', () => {
  const url = 'https://example.com/app.apk'
  eq(buildDownloadCandidates(url), [url])
})

test('下载校验：HTTP 200 且体积达标 → 通过', () => {
  eq(validateDownloadedApk(200, 18_500_000, 18_500_000), { ok: true })
  eq(validateDownloadedApk(200, 2_000_000, 0), { ok: true })
})

test('下载校验：镜像站返回 403/502 错误页或低于 1MB → 拒绝并触发换镜像', () => {
  eq(validateDownloadedApk(502, 2048, 18_500_000).ok, false)
  eq(validateDownloadedApk(403, 18_500_000, 18_500_000).ok, false)
  eq(validateDownloadedApk(200, 4096, 18_500_000).ok, false)
  eq(validateDownloadedApk(200, 5_000_000, 18_500_000).ok, false)
})

test('更新说明格式化：清洗 Markdown、截断安装包表格并兜底旧版单行标题', () => {
  const releaseNotes = [
    '## ZL-Music TV v1.9.31',
    '### 主要更新',
    '- **播放页右侧抽屉**：底栏一键打开当前队列（支持 `OK` 切歌）',
    '- **首页大卡片升级**：新增 [播放列表](https://example.com) 入口',
    '---',
    '### 安装包说明',
    '| 文件 | 架构 |',
    '| --- | --- |',
    '| arm64 | 64位电视 |',
  ].join('\n')

  eq(formatTVUpdateSummary(releaseNotes), [
    '• 播放页右侧抽屉：底栏一键打开当前队列（支持 OK 切歌）',
    '• 首页大卡片升级：新增 播放列表 入口',
  ].join('\n'))

  // 旧版清单 body 仅含版本号标题或为空时回退默认描述
  eq(formatTVUpdateSummary('ZL-Music TV v1.9.30'), UPDATE_SUMMARY_FALLBACK)
  eq(formatTVUpdateSummary(''), UPDATE_SUMMARY_FALLBACK)
  eq(formatTVUpdateSummary(null), UPDATE_SUMMARY_FALLBACK)

  // 长更新说明按条公平分配预算：第 1 条过长不得挤掉第 2 / 第 3 条
  const longNotes = [
    '## 主要更新',
    `- **功能一**：${'非常详细的第一条功能更新描述文字'.repeat(8)}`,
    `- **功能二**：${'非常详细的第二条功能更新描述文字'.repeat(8)}`,
    '- **功能三**：修复大屏显示问题',
    '## 详细说明',
    '- 这里是网页端展开细节，不应混入电视精简摘要',
  ].join('\n')
  const compressed = formatTVUpdateSummary(longNotes, { maxLines: 6, maxChars: 150 })
  const compressedLines = compressed.split('\n')
  eq(compressedLines.length, 3)
  eq(compressedLines[0].includes('功能一'), true)
  eq(compressedLines[1].includes('功能二'), true)
  eq(compressedLines[2].includes('功能三'), true)
  eq(compressed.includes('网页端展开细节'), false)
})

test('更新弹窗正文、GitHub 二维码链接解析与自动提醒忽略门控', () => {
  eq(
    resolveTVUpdateQrUrl('https://github.com/kaosZL/ZL_Musicos/releases/tag/v1.9.32'),
    'https://github.com/kaosZL/ZL_Musicos/releases/tag/v1.9.32',
  )
  eq(resolveTVUpdateQrUrl(''), GITHUB_RELEASES_URL)
  eq(resolveTVUpdateQrUrl(null), GITHUB_RELEASES_URL)

  const msgAuto = buildTVUpdateDialogMessage({
    currentVersion: '1.9.30',
    version: '1.9.31',
    sizeBytes: 14_471_085,
    body: '- 新增播放列表抽屉',
    fromSettings: false,
  })
  eq(msgAuto.includes('当前 v1.9.30 → 最新 v1.9.31 · 13.8 MB'), true)
  eq(msgAuto.includes('• 新增播放列表抽屉'), true)
  eq(msgAuto.includes('扫码可直达 GitHub Releases'), true)
  eq(msgAuto.includes('前往设置页并立即开始下载'), true)

  const msgManual = buildTVUpdateDialogMessage({
    currentVersion: '1.9.30',
    version: '1.9.31',
    body: '- 新增播放列表抽屉',
    fromSettings: true,
  })
  eq(msgManual.includes('立即开始下载安装包'), true)

  eq(shouldShowAutoUpdatePrompt('1.9.31', ''), true)
  eq(shouldShowAutoUpdatePrompt('1.9.31', '1.9.30'), true)
  eq(shouldShowAutoUpdatePrompt('1.9.31', '1.9.31'), false)
  eq(shouldShowAutoUpdatePrompt('1.9.32', '1.9.31'), true)
})
