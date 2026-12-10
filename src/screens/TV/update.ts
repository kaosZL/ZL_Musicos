import { version as currentVersion } from '../../../package.json'
import { APP_PROVIDER_NAME } from '@/config/constant'
import { compareVer } from '@/utils'
import { downloadFile, stopDownload, temporaryDirectoryPath, unlink } from '@/utils/fs'
import { getSupportedAbis, installApk } from '@/utils/nativeModules/utils'
import { httpFetch } from '@/utils/request'
import { buildDownloadCandidates, validateDownloadedApk } from './updateUrlChain'

const TV_UPDATE_MANIFEST_URLS = [
  // 国内可达优先：公共 gh 镜像前缀 → 直连 → jsDelivr 兜底（v1.9.23）
  'https://ghfast.top/https://raw.githubusercontent.com/kaosZL/ZL_Musicos/master/publish/tv-version.json',
  'https://gh-proxy.com/https://raw.githubusercontent.com/kaosZL/ZL_Musicos/master/publish/tv-version.json',
  'https://raw.githubusercontent.com/kaosZL/ZL_Musicos/master/publish/tv-version.json',
  'https://cdn.jsdelivr.net/gh/kaosZL/ZL_Musicos@master/publish/tv-version.json',
]
const GITHUB_RELEASE_LATEST_URL = 'https://api.github.com/repos/kaosZL/ZL_Musicos/releases/latest'
const GITHUB_RELEASE_URL_PREFIX = 'https://github.com/kaosZL/ZL_Musicos/releases/tag/'
const APK_ABIS = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86', 'universal'] as const
export const TV_CURRENT_VERSION = currentVersion

type TVUpdateAbi = typeof APK_ABIS[number]

interface RemoteAsset {
  abi: TVUpdateAbi
  name: string
  url: string
  size: number
}

interface RemoteVersionInfo {
  version: string
  tagName: string
  releaseUrl: string
  body: string
  assets: RemoteAsset[]
}

interface TVUpdateManifestAsset {
  abi?: string
  name: string
  url?: string
  browser_download_url?: string
  size?: number
}

interface TVUpdateManifest {
  version?: string
  tagName?: string
  tag_name?: string
  releaseUrl?: string
  html_url?: string
  body?: string
  assets?: TVUpdateManifestAsset[]
}

interface GitHubReleaseAsset {
  name: string
  browser_download_url: string
  size?: number
}

interface GitHubRelease {
  tag_name: string
  name?: string
  body?: string
  html_url?: string
  assets?: GitHubReleaseAsset[]
}

export interface TVUpdateInfo {
  currentVersion: string
  version: string
  tagName: string
  releaseUrl: string
  body: string
  asset: RemoteAsset
  supportedAbis: string[]
}

export interface TVUpdateCheckResult {
  hasUpdate: boolean
  info: TVUpdateInfo | null
}

export interface PendingTVUpdateAction {
  info: TVUpdateInfo
  autoDownload: boolean
}

let downloadJobId: number | null = null
let downloadSeq = 0
let downloadedApkPath: string | null = null
let pendingUpdateAction: PendingTVUpdateAction | null = null

export const isTVUpdateDownloading = () => downloadJobId !== null

export const clearDownloadedTVUpdatePath = () => {
  downloadedApkPath = null
}

export const setPendingTVUpdateAction = (action: PendingTVUpdateAction | null) => {
  pendingUpdateAction = action
}

export const hasPendingTVUpdateAction = () => pendingUpdateAction !== null

export const consumePendingTVUpdateAction = (): PendingTVUpdateAction | null => {
  const action = pendingUpdateAction
  pendingUpdateAction = null
  return action
}

const normalizeVersion = (source: string) => {
  const match = /(\d+(?:\.\d+){1,3})/.exec(source)
  if (!match) throw new Error('INVALID_VERSION')
  return match[1]
}

const normalizeAbi = (asset: Pick<TVUpdateManifestAsset, 'abi' | 'name'>): TVUpdateAbi | null => {
  const abi = asset.abi?.toLowerCase()
  if (abi && APK_ABIS.includes(abi as TVUpdateAbi)) return abi as TVUpdateAbi

  const lowerName = asset.name.toLowerCase()
  for (const item of APK_ABIS) {
    if (lowerName.endsWith(`-${item}.apk`)) return item
  }
  return null
}

const requestJson = async(url: string, accept = 'application/json') => {
  const resp = await httpFetch(url, {
    method: 'get',
    timeout: 15000,
    headers: { Accept: accept },
  }).promise

  if (!resp.ok || resp.statusCode !== 200) throw new Error(`REQUEST_FAILED_${resp.statusCode}`)
  // httpFetch（request.js）对 JSON 响应已自动 JSON.parse——运行时 body 是对象，
  // 其 TS 标注（string | Blob）是上游的宽泛错标；这里按实际形态返回 unknown，调用侧按需断言
  return resp.body as unknown
}

const normalizeAssets = (assets: TVUpdateManifestAsset[] = []) => {
  return assets
    .map(asset => {
      const abi = normalizeAbi(asset)
      const url = asset.url ?? asset.browser_download_url
      if (!abi || !url) return null
      return {
        abi,
        name: asset.name,
        url,
        size: asset.size ?? 0,
      }
    })
    .filter((asset): asset is RemoteAsset => !!asset)
}

const normalizeManifest = (manifest: TVUpdateManifest): RemoteVersionInfo => {
  const tagName = manifest.tagName ?? manifest.tag_name ?? ''
  const version = manifest.version ?? normalizeVersion(tagName)
  const assets = normalizeAssets(manifest.assets)
  if (!assets.length) throw new Error('NO_APK_ASSET')

  return {
    version,
    tagName,
    releaseUrl: manifest.releaseUrl ?? manifest.html_url ?? `${GITHUB_RELEASE_URL_PREFIX}${tagName}`,
    body: manifest.body ?? '',
    assets,
  }
}

const normalizeGitHubRelease = (release: GitHubRelease): RemoteVersionInfo => {
  const version = normalizeVersion(release.tag_name ?? release.name ?? '')
  const assets = normalizeAssets(release.assets)
  if (!assets.length) throw new Error('NO_APK_ASSET')

  return {
    version,
    tagName: release.tag_name,
    releaseUrl: release.html_url ?? `${GITHUB_RELEASE_URL_PREFIX}${release.tag_name}`,
    body: release.body ?? '',
    assets,
  }
}

const getRemoteVersionInfo = async() => {
  let lastError: unknown
  for (const url of TV_UPDATE_MANIFEST_URLS) {
    try {
      return normalizeManifest(await requestJson(url) as TVUpdateManifest)
    } catch (err: unknown) {
      lastError = err
    }
  }

  try {
    return normalizeGitHubRelease(await requestJson(GITHUB_RELEASE_LATEST_URL, 'application/vnd.github+json') as GitHubRelease)
  } catch (err: unknown) {
    throw err ?? lastError
  }
}

const pickAsset = (assets: RemoteAsset[], supportedAbis: string[]) => {
  for (const abi of supportedAbis) {
    const matched = assets.find(asset => asset.abi === abi)
    if (matched) return matched
  }

  return assets.find(asset => asset.abi === 'universal') ?? assets[0] ?? null
}

const getDeviceAbis = async() => {
  const supportedAbis = await getSupportedAbis() as string[]
  const normalized = supportedAbis.filter(abi => APK_ABIS.includes(abi as TVUpdateAbi))
  return normalized.length ? normalized : ['universal']
}

export const checkTVUpdate = async(): Promise<TVUpdateCheckResult> => {
  const remoteInfo = await getRemoteVersionInfo()
  if (compareVer(currentVersion, remoteInfo.version) >= 0) {
    return {
      hasUpdate: false,
      info: null,
    }
  }

  const supportedAbis = await getDeviceAbis()
  const selectedAsset = pickAsset(remoteInfo.assets, supportedAbis)
  if (!selectedAsset) throw new Error('NO_APK_ASSET')

  return {
    hasUpdate: true,
    info: {
      currentVersion,
      version: remoteInfo.version,
      tagName: remoteInfo.tagName,
      releaseUrl: remoteInfo.releaseUrl,
      body: remoteInfo.body,
      asset: selectedAsset,
      supportedAbis,
    },
  }
}

export const getDownloadedTVUpdatePath = () => downloadedApkPath

export const downloadTVUpdate = async(info: TVUpdateInfo, onProgress: (total: number, current: number) => void) => {
  const mySeq = ++downloadSeq
  if (downloadJobId) {
    stopDownload(downloadJobId)
    downloadJobId = null
  }

  const safeVersion = info.version.replace(/[^0-9a-z.-]/gi, '_')
  const savePath = `${temporaryDirectoryPath}/zl-music-tv-v${safeVersion}-${info.asset.abi}.apk`

  let lastError: unknown = null
  for (const url of buildDownloadCandidates(info.asset.url)) {
    if (mySeq !== downloadSeq) throw new Error('DOWNLOAD_SUPERSEDED')
    let localJobId: number | null = null
    try {
      const { jobId, promise } = downloadFile(url, savePath, {
        progressInterval: 500,
        connectionTimeout: 20000,
        readTimeout: 45000,
        begin({ contentLength }) {
          if (mySeq === downloadSeq) onProgress(contentLength, 0)
        },
        progress({ contentLength, bytesWritten }) {
          if (mySeq === downloadSeq) onProgress(contentLength, bytesWritten)
        },
      })

      localJobId = jobId
      downloadJobId = jobId
      const result = await promise
      if (downloadJobId === localJobId) downloadJobId = null
      if (mySeq !== downloadSeq) throw new Error('DOWNLOAD_SUPERSEDED')
      const check = validateDownloadedApk(result.statusCode, result.bytesWritten, info.asset.size)
      if (!check.ok) throw new Error(check.reason)
      downloadedApkPath = savePath
      return savePath
    } catch (err: unknown) {
      lastError = err
      if (localJobId !== null && downloadJobId === localJobId) {
        stopDownload(localJobId)
        downloadJobId = null
      }
      // 已被更新的下载任务取代时立即退出，绝不删掉新任务正在写入的 savePath
      if (mySeq !== downloadSeq) throw new Error('DOWNLOAD_SUPERSEDED')
      // 清理镜像报错页或截断坏包，继续尝试下一条候选镜像
      void unlink(savePath).catch(() => { })
    }
  }
  throw lastError instanceof Error ? lastError : new Error('DOWNLOAD_FAILED')
}

export const installTVUpdate = async(filePath = downloadedApkPath) => {
  if (!filePath) throw new Error('APK_NOT_DOWNLOADED')
  await installApk(filePath, APP_PROVIDER_NAME)
}
