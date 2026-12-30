# ZL_Musicos 开发文档

> 本文档是本仓库的**权威开发指南**。目标：任何人（或任何 AI 会话）只靠本文档 + 代码就能安全开发，不依赖某个人对代码的私人记忆。改了架构必须同步更新本文档——这是硬性纪律。

---

## 1. 项目是什么

安卓 **电视** 音乐播放器（TV 优先，手机界面代码保留但基本不维护），支持洛雪生态的 JS 用户音源（user API）。

谱系：`lyswhut/lx-music-mobile`（上游）→ `pdone/lx-music-mobile-lulu`（TV 魔改）→ **kaosZL/ZL_Musicos**（本仓库，深度 TV 化）。
**与上游已不可合并**（分叉过大），上游的安全修复需定向 cherry-pick，平时不追上游。

技术栈：React Native **0.73** + TypeScript + react-native-navigation（RNN，**非** react-navigation）+ MobX 式自研 store + NanoHTTPD（安卓原生局域网服务）。

## 2. 目录地图

```text
src/
  components/TV/           TV 组件体系（最重要的目录）
    tvFocusManager.ts        ★ 自研焦点引擎（见 §4）
    Focusable.tsx            焦点包装组件（Pressable + 引擎注册，见 §5）
    TVRemoteFocusController  每屏挂载的按键→引擎接线（方向键/select/menu；长按 OK=repeat 连发+550ms 兜底）
    tvBackManager.ts          ★ 返回键唯一分发器（z 级路由，见 §3）
    TVDialog.tsx             全局弹窗（打开时接管按键，setTVDialogActive；初始焦点见 tvDialogState.ts）
    tvDialogState.ts         弹窗连环关闭仲裁 + 初始按钮焦点解析（纯逻辑，有单测）
    TVToast.tsx              全局轻量 Toast 轻提示（不抢焦点 pointerEvents="none"，多宿主覆盖层）
    TVSkeleton.tsx           海报行/海报墙/列表行呼吸骨架屏（100% useNativeDriver: true）
    TVEqualizerBars.tsx      三柱微动音波动画组件（供顶栏迷你胶囊与推荐 Hero 卡复用）
    TVTouchBackButton.tsx    触屏辅助返回胶囊（平板/车机模式，不入 TV 焦点引擎）
    TVAppleScaffold          屏幕脚手架：模糊背景 + 渐变压暗 + TVDialogHost + TVToastHost（支持 dark/light 主题）
    TVKeepScreenOn           播放保活（跟随 isPlay 持有 FLAG_KEEP_SCREEN_ON）
  config/
    setting.ts               设置加载/写入（数组配置合并走 settingMerge.ts）
    settingMerge.ts          配置合并纯逻辑（放行原始类型数组，如 common.tvRemovedSources，有单测）
  screens/TV/               各 TV 屏幕
    Player.tsx               播放页（最复杂，见 §6；支持深色/浅色主题、音源标识显隐与触屏返回）
    Preferences.tsx          「偏好」功能开关页（数据驱动注册表，见 tvPreferences.ts）
    tvPreferences.ts         偏好开关清单 + 播放页音源名解析 + 冷启动音源恢复 + 后台播放 + 全屏歌词字号档位（有单测）
    fullscreenLyricScale.ts  全屏歌词 5 档字号度量与步进纯逻辑（紧凑/标准/大号/特大/巨幕，特大/巨幕切 3 行，有单测）
    tvSearchSonglistLogic.ts 搜索页歌单海报墙 3 列自适应布局/封面归一化/网格邻居纯逻辑（有单测）
    tvGridLayoutLogic.ts     跨分辨率（720p/1080p/4K/超宽/车机）响应网格列数与卡宽预算纯逻辑（有单测）
    tvPlaybackMetaLogic.ts   动态音质徽标（HR/SQ/HQ）与最近播放合并/清洗纯逻辑（有单测）
    components/              TV 页面拆分出的独立视图子组件（搜索歌手列表/歌单海报墙/扫码搜歌弹层）
    update.ts                应用内更新（检查/下载/安装，见 §9）
    updateUrlChain.ts        下载镜像候选链（纯逻辑，有单测）
    lyricFilter.ts           歌词行展示过滤（纯逻辑，有单测）
    Settings.tsx             设置页（音源管理/音质/更新）
  core/
    player/player.ts         播放核心（切歌/取链/换源）
    music/utils.ts           取链与音质降档（getPlayQuality 等，见 §7）
    userApi                  user API 脚本装载
    boardCovers.ts           五平台排行榜官方封面拉取与会话级缓存（KW/KG/TX/WY/MG）
    boardCoverParser.ts      各平台榜单封面 URL 解析器（纯逻辑，有单测）
    searchSuggest.ts         TV 搜索联网热搜与实时联想（KW 优先 + TX 降级 + 缓存）
    searchSuggestLogic.ts    热搜/联想解析与本地+联网融合纯逻辑（有单测）
    tvSearchHistory.ts       TV 搜索历史串行读写与双向事件同步
    tvSearchHistoryLogic.ts  搜索历史规范化/去重/截断纯逻辑（有单测）
    tvPlaybackMeta.ts        实际拉取音质状态追踪 + 最近播放记录串行持久化（最多 60 首）
    tvLan.ts                 手机互联会话全局单例（见 §8）
    tvPresetUserApi.ts       预置音源加载与失败兜底（见 §7）
    userApiWatchdog.ts       音源初始化 12s 超时看门狗与删源回退纯逻辑（见 §7）
  navigation/                RNN 屏幕注册（registerScreens）与跳转（navigation.ts）
  store/                     各状态域（setting/player/list/userApi）
android/
  .../MainActivity.java       ★ 遥控按键全量截获（见 §3）+ 原生 60fps 开机动画挂载
  .../TVSplashOverlayView.java  原生 60fps 矢量开机动画《声波折叠 · 光影归位》（暗/亮双主题纯视觉静音，4K 锐利）
  .../TVSplashPrefs.java        开机动画开关与深浅主题 SharedPreferences 0ms 同步桥
  .../utils/UtilsModule.java  原生桥（debugLog/取主色/安装 APK/开机动画同步与预览等）
  .../utils/LanImportServer.java  局域网手机导入服务（NanoHTTPD，见 §8）
  app/src/main/assets/
    lan_input.html             手机扫码打开的导入页
    script/                    预置音源脚本 + user-api-preload.js（脚本运行时）
publish/tv-version.json     ★ 应用内更新清单（CI 自动维护，旧版本 App 读它）
__tests__/                  零依赖单测（esbuild 打包 + node 跑，npm test）
.github/workflows/build-apk.yml  CI（类型零错误门禁 + 单测 + 出包 + 上传 Release + 维护更新清单）
```

## 3. 按键链路（全仓库最重要的一张图）

```text
遥控器按键（含返回键）
  → MainActivity.dispatchKeyEvent()   TV 构建下全部按键在此截获，不再交给安卓默认处理
      → UtilsEvent.sendTVRemoteEvent → JS onTVRemoteEvent 事件
        ├─ TVRemoteFocusController（每屏一个）: 方向键→moveTVFocus, select→按引擎聚焦目标
        ├─ tvBackManager（eventType='back'）: 返回键唯一分发器，按 z 级问询（见下表）
        ├─ 各屏 useTVRemoteActions（key UP 触发）：媒体键/呼出控制栏等
        └─ 播放页直控层（见 §6.3）
```

**返回键路由（v1.9.24 起，`tvBackManager.ts`）**：从高到低问询，谁先返回 `true` 谁消费；带 `componentId` 的条目只在该屏是活动屏时响应，被压栈的屏自动让路。只在按键**松开**且非长按连发时触发一次。

| z | 注册方 | 行为 |
|---|---|---|
| 400 | TVPactModal | 首次版权/许可协议弹窗强制拦截返回键（不可绕过） |
| 300 | TVDialog | 关闭弹窗 |
| 240 | TVSourceManagerModal | 关闭设置页音源选择/管理浮层 |
| 200 | 设置页二维码弹层 | 收起弹层 |
| 100 | 播放页 | 收起全屏歌词字号条 / 退出全屏歌词 / 收起控制栏 |
| 10 | `useTVNavigationBack(componentId)` | 导航返回 |

无人消费则 `exitApp()`（首页是根屏，不注册导航返回）。**每个可返回的 TV 屏幕都必须调用 `useTVNavigationBack(componentId)`**，否则在该屏按返回会直接退出应用。TV 端**不要**再直接用 RN BackHandler 处理返回键（原生已截获，BackHandler 收不到）；`useBackHandler` 只对非 TV 构建生效，`Home.tsx` 里那条调用是历史遗留。

**关键不变量**：Android 原生焦点系统（FocusFinder）完全不在链路里。所有焦点决策都在 JS 引擎。这是历史决策（09-06 原生优先重构翻车回滚的教训），**不要试图拆掉 JS 引擎**。

## 4. 自研焦点引擎（tvFocusManager.ts）

全局单例。注册表 `targets: Map<id, FocusTarget>`，每个 FocusTarget 带 rect（懒测量）。

**移动决策顺序**（moveTVFocus）：
1. 测量当前 scope 内全部目标（measureInWindow 异步回调）
2. 活动目标无 rect（未挂载）→ 回退 preferred 目标
3. **显式 nextFocus\*（上下左右）优先**：若显式目标句柄等于自身（`selfHandle`），直接返回 `false` 原地截停且不重发原生聚焦；否则按 `findNodeHandle` 精确跳转
4. 空间打分 `getCandidateScore`：主轴距离 ×1000 + 副轴距离 ×1（主轴 = 移动方向轴）
5. **同排严格截停 `getSameBandCandidates`（v1.9.29 升级）**：左右移动时严格只在「与活动目标有实质垂直重叠」的同排候选里选，到排头/排尾无同排候选时直接返回空并**停在原地不动**（对齐 Apple tvOS / Netflix / YouTube TV，不再退回全屏打分导致按第 8 下右键斜飞到下方按钮；双栏切换通过显式 `nextFocusLeft/Right` 声明）；上下移动优先同列重叠，无同列候选时保留全局兜底
6. **合并排队**：测量在途时新按键只记最新方向，当前移动完成后接着执行（长按连发不丢步，Issue #11 修复）

**焦点仲裁**：`setActiveTarget` 是唯一改 `activeTargetId` 的入口（显式移动/程序聚焦共用）；`focusPreferredTVTarget` 只兜底不抢活焦点（防 FlatList 滚动抢焦点，09-22 教训）；preferred 调度统一走 `scheduleTVInitialFocus`（260ms 去抖）。

**scope**：每屏一个 componentId 作为 scope（TVRemoteFocusController appear 时 setActiveTVFocusScope），弹窗目标注册在同 scope 靠「最后注册的 preferred 优先」压过页面目标。

## 5. Focusable 组件（引擎与 UI 的粘合）

三处焦点表示需要保持同步，这是全仓库 bug 密度最高的地方：

| 表示 | 谁写 | 谁读 |
|---|---|---|
| 引擎 activeTargetId | setActiveTarget | TVRemoteFocusController（按键分发） |
| React `focused` state | subscribeTVTargetFocusState（引擎路径）/ 原生 onFocus（Pressable） | 高亮样式 |
| 原生视图焦点 | requestNativeFocus（ref.focus()） | 安卓无障碍/滚动 |

**铁律（v1.9.23 双触发修复的教训）**：计数类副作用（如播放页 controlFocusCountRef）必须挂 `onTVFocusChange`——它双路触发（引擎/原生）且内部 focusedRef 去重；**不要**只挂原生 onFocus（部分电视引擎送焦点时原生事件不回调）。

Pressable 的 TV 焦点属性（hasTVPreferredFocus/nextFocus*）在 RN 0.73 类型里缺失但运行时有效，组件内整体断言（`tvFocusProps as unknown as PressableProps`）。

**大厂级焦点视觉与防裁字规范（v1.9.29）**：
- `Focusable` 支持 render-prop 子节点 `children?: ReactNode | ((focused: boolean) => ReactNode)`，统一按 Apple tvOS / Material 3 TV 规范在获焦时切换为高对比实心纯白表面（`tvColors.focusBg`）+ 深墨黑文字（`tvColors.focusText`）+ 主题蓝徽标（`tvColors.focusAccent`），按钮/顶栏/海报卡/圆钮配克制微弹（`1.03~1.08`），`FlatList` 全宽列表行严格锁高不缩放防错位。
- 设置页（`Settings.tsx`）取消左右分栏，收口为单区域 4 行水平整卡（音源管理 / 音乐音质 / 手机互联 / 应用更新）+ 居中独立 `TVSourceManagerModal`（z=240），杜绝「文上按钮下」的竖向堆叠与获焦滚屏文字裁切；所有页面补齐首尾边界锁与分组/首排滚屏回顶保护。
- **音乐馆 + 搜索三模（歌曲/歌手/歌单）+ 全局三态明暗主题（v1.9.29 / v1.9.32 持续升级）**：
  - 顶栏第 2 项更名为「音乐馆」（`History.tsx`），内置 `排行 | 歌手 | 分类歌单` 三子 Tab 与 5 平台切源；下划线常驻占高防切换跳动，歌手/分类歌单/专辑/我的歌单网格按容器实宽整行等分铺满；歌手列表支持首屏 60~80 位 + 底部「加载更多歌手」无限翻页与长按快捷关注。
  - 搜索页（`Search.tsx`）支持「歌曲 / 歌手 / 歌单」三模式切换，搜索关键词时并行检索并实时展示数量角标；歌手结果提供主卡详情与右侧一键关注联动；歌单结果（v1.9.32，Issue #26 方案 B1）以右侧面板自适应 **3 列海报墙** 展示（超宽 4 列 / 极窄 2 列），支持全网聚合与 5 平台分源翻页、按 OK 进歌单详情、长按 OK 弹出统一菜单（查看详情 / 立即播放全部 / 收藏到我的歌单并持久化封面）。
  - 二级沉浸页（歌单/榜单/专辑详情 `Detail.tsx`、歌手详情 `Singer.tsx`、改名页 `Rename.tsx`）统一使用 `TVSubPageHeader`，隐藏 7-Tab 主导航与右上角「正在播放」，左上角「← 返回」仅在偏好开启「触屏返回按钮（平板 / 车机模式）」时展示。
  - 详情页与歌手页单击单曲只追加并播放当前单曲（不把整张推荐歌单倒进播放列表），「播放全部」与长按「从此首起播全部」承载整单播放；收藏推荐歌单时同步通过 `tvListCovers.ts` 持久化封面，并在 `MyList.tsx` 支持多曲扫描与首曲封面异步回补。
  - 全局外观升级为三态切换（`tv.themeMode`：`深色 / 浅色 / 根据系统`，接入 `useColorScheme()` 并兼容旧键 `tv.playerLightTheme`）；参考 Apple tvOS / Apple Music / Material 3 重构双色板与分层焦点（浅色按钮/顶栏使用清澈苹果蓝 `#007AFF`+纯白字，列表行与大卡片采用悬浮纯白 `#FFFFFF`+亮蓝焦点环），并修复浅色模式 `TVAppleScaffold` 与 `TVHeroShelf` 封面沉浸氛围色。
  - 播放页与全屏歌词升级借鉴 Coda 的 **流光背景**（`TVAuroraBackdrop.tsx` + `playerAurora.ts` + 256×256 抖动径向柔光 `aurora_orb.png`，100% `useNativeDriver: true`）与 **逐字歌词**（`TVKaraokeLyricLine.tsx` + `playerWordLyrics.ts`，优先解析 WY/KG/KW 原生 `lxlrc` 毫秒时间戳，无逐字源时按自然语速合成平滑扫光）。

## 6. 播放页（Player.tsx + 模块群）

v1.9.25 收口重构后，Player.tsx 只做视图组合，交互逻辑分驻四个模块（都有单测）：

```text
usePlayerControlDeck.ts   控制舱 hook：控制栏显隐/焦点计数/按键路由/返回键拦截(z=100)/
                           切歌锁存/全屏歌词/内容再平衡——文件头有「按键语义总表」（唯一权威）
playerDirectControlGate.ts 直控门控纯函数（三个历史 bug 的守卫规则，回归测试覆盖）
playerLayout.ts           版式纯数学（跨屏幕恒定版式，metrics 注入）
playerLyrics.ts           歌词窗口纯逻辑（已唱2+当前+未唱2，杂行过滤）
```

### 6.1 控制栏显隐（v1.9.24 规则，老板拍板）
- **不自动隐藏**：呼出后常驻
- 呼出：上/下/菜单键（revealControls + focusPlayAfterReveal 轮询重试聚焦播放键，500ms 上限）
- 收起：**返回键**（`registerTVBack({ z: 100 })` 屏级拦截，状态经 ref 读取；优先级：全屏歌词 > 收起控制栏 > 交给导航返回。消费一次返回，再按才退页）
- 进播放页默认无控制栏

### 6.2 左右键语义（v1.9.21 规则）
- 控制栏**隐藏**（听歌模式）= 直控切歌（松键触发；长按 repeat 只记账防误触）
- 控制栏**呼出**（操作模式）= 焦点导航：歌词区按左/右跳焦上一首/下一首按钮，切歌必须 OK 确认
- 歌词区 Focusable 四向 nextFocus 动态化：隐藏态全自指（引擎让路），呼出态左右指按钮

### 6.3 直控层门控（防双触发与串键，全部条件都要过）
```ts
if (!isActiveScreen) return                       // 播放页压栈非活动屏不响应
if (dialogActive || fullscreenLyrics) return      // 弹窗/全屏歌词期间完全让路
if (controlFocusCountRef.current > 0) return      // 焦点在控制按钮上
if (isSeekKey && showControls) return             // 呼出态左右键不直控
if (Date.now() - controlFocusTimeRef.current < 500) return  // Issue #9 空窗守卫
```
- 全屏歌词期间持有一次 `setTVDialogActive(true)` 让焦点控制器让路；纯净态下按 `↓` / `菜单键` 呼出底部毛玻璃字号调节条（`A- 缩小 | 档位刻度 | A+ 放大 | 退出全屏`，4 秒无操作自动淡出，与偏好页 `tv.fullscreenLyricSize` 5 档双向持久同步；工具条打开时按 `←`/`→` 切换、OK 调节、`↑` 或第 1 次返回收起工具条）；纯净态退出需收到进入全屏后的新一次 OK 按下→松开（防长按进入松手秒退），且 `useTVRemoteActions` 仅放行专用媒体键（`allowMediaDuringOverlay`）

### 6.4 其他要点
- 切歌锁存 pendingPlay：取新歌链接期间 isPlay 闪断，播放键图标维持播放态（8s 兜底）
- 专辑主色背景：原生 getDominantColor（HSV 分桶压暗）→ 双层 View + opacity 动画（**必须 useNativeDriver: true**，false 会逐帧卡 JS 线程丢按键）
- 排障：返回/呼出链路有 debugLog 埋点，手机页「运行日志」实时可见

## 7. 音源与音质

- 音源 = 洛雪 user API JS 脚本（预置野草/聚合 + 手机扫码导入）。脚本经 user-api-preload.js 沙箱运行，通过 `global.lx` 协议通信；初始化时**申报**各平台支持的 actions 与 qualitys（`global.lx.qualityList`）
- 音质设置键 `player.playQuality`（128k/320k/flac/flac24bit），设置页「播放」面板写入
- 取链链路：`getMusicUrl` → `getPlayQuality`（按歌逐首降档：目标档起沿 flac24bit→flac→320k 找「歌有 && 源支持」，否则 128k）→ `handleGetOnlineMusicUrl`（**同源降档双保险**：取链失败先降档重试再换源）→ 失败换源 `getOnlineOtherSourceMusicUrl`
- URL 有按 (musicInfo, quality) 维度的本地缓存（getStoreMusicUrl）
- 电视端启动（`core/init/index.ts`）：v1.9.27 起受偏好开关 `tv.rememberLastSource`（**默认开启**）控制——若上次选用的音源（用户自定义源或未删除的预置/内置源）仍有效，冷启动直接通过 `setApiSource()` 恢复；仅当开关关闭或上次音源已失效/被删时才回退 `ensureTVPresetUserApi()` 加载第一个未删除预置源。预置脚本打包在 `assets/script/`，**没有更新机制**，要跟进上游需手动替换文件
- 预置源初始化失败或超时（`status=false` 且 id 为 `tv_preset_*`）时，`tryNextTVPresetUserApiCandidate(failedId)` 自动切到下一个未删除的预置源；只有全部候选耗尽后才将 `global.lx.apiInitPromise` 落定为 `false` 并弹窗提示
- **初始化超时看门狗（v1.9.26，修复 [Issue #17](https://github.com/kaosZL/ZL_Musicos/issues/17)）**：`userApiWatchdog.ts` 在 `loadScript` 时启动 12 秒计时器；脚本异步抛错或未回报 `inited` 事件时，自动销毁卡死 QuickJS 线程、记录 `debugLog` 并走统一失败/预置源兜底链路，不再永久卡「加载中」。设置页与手机页已移除无实际实现的 `id=''` 伪「聚合音源」占位项，删源自动回退到下一个真实可用源

## 8. 局域网手机互联（LanImportServer）

NanoHTTPD，随机端口 + token 鉴权，`/api/` 前缀即 API。手机扫码打开 iOS 风格毛玻璃 4 Tab 页（`lan_input.html`，内置亮/暗色一键切换；搜索页二维码附带 `#search` 直达搜歌 Tab）：远程搜歌（`/api/search`）与电视搜索历史双向同步/清空（`GET /api/search-history`、`POST /api/search-history-clear`）、导入音源脚本/链接、歌单链接/清单/洛雪文件、歌单新建（`/api/songlist-create`）/改名/删除/导出、**运行日志**（`/api/logs` 3s 按 Tab 节流轮询，环 200 条，logLock 同步）。JS 侧入口 `UtilsModule.debugLog(message)`。

**按键让路计数（v1.9.25）**：`setTVDialogActive` 为计数式获取/释放——TVDialog 与二维码弹层各持一份，任一关闭只释放自己的，焦点控制器在「还有遮挡层」期间持续让路。旧实现是布尔+二维码弹层逐按键重断言，弹窗关闭与重断言之间存在穿透窗口（实测「结果弹窗按 OK 后焦点卡住」）。

**手机互联会话全局单例（v1.9.25）**：`src/core/tvLan.ts`——服务启停、手机事件处理、四类快照（音源/歌单/同步/搜索历史）推送全部与组件生命周期解耦。二维码弹层只是「展示窗口」：收起弹层 / 退出设置页都**不断开**手机页；唯一断开方式 = 设置页长按「手机互联」按钮 → 确认 → `stopTvLanSession()`。设置页只负责生成/展示二维码与会话状态行。手机事件的结果反馈走全局 TVDialog + `app_event.songlistImportResult` 广播（不再依赖设置页局部 state）。

**数据同步（v1.9.25，老板拍板：全部操作集中在手机页）**：复用上游同步客户端（`src/plugins/sync/*`，启动自连见 `src/core/init/sync.ts`）。手机页「数据同步」区 = 唯一控制台：`/api/sync-config`（保存 host/连接码 + 连接或断开）、`/api/sync-status`（轮询状态快照，JS 侧 `pushLanSyncStatus` 推送）。**首次同步方式选择 TV 化**：`src/core/sync.ts` 的 `selectSyncMode` 在 TV 上不弹触屏版 SyncModeModal（遥控器不可操作），改为把 `pendingMode` 写进 sync store（`syncStatusUpdated` 广播）→ 手机页轮询看到后渲染选项 → `/api/sync-mode` 回传 → 走既有 `app_event.selectSyncMode` resolve；**60 秒未选自动 cancel**（防手机页已关、握手悬挂）。同步语义警示（lx 桌面版 issue #1543）：删除操作双向同步（含断开期间，按上次快照合并重连）；合并两选项仅排列顺序不同；覆盖会替换被覆盖方。

**歌单增删归属（v1.9.25 老板拍板）**：新建/删除歌单**只**在手机页做；电视端长按歌单卡片只跳「改名」（屏上键盘）。`lx_list.lxmc` 整包歌单备份（type=playList_v2，data 含试听列表/我的收藏条目）由 `songlistImport.ts` 对号入座：内置条目 `overwriteListMusics` 覆写对应列表、自建条目走 `createList` + **歌曲写入回读校验**（0 首补写一次，仍失败如实上报）——此前内置条目被当自建歌单导入造成数据污染（Issue #15）。

## 9. 应用内更新（零后端）

- 清单：`publish/tv-version.json`（**CI 在 master 发版后自动重写**，带 ghfast.top 镜像前缀，提交带 [skip ci] 防循环）
- 检查链：镜像前缀 ×2 → raw 直连 → jsDelivr → GitHub API releases/latest（`checkTVUpdate`）
- 下载链：`buildDownloadCandidates`（清单 URL → GitHub 原链 → 各镜像前缀，纯逻辑有单测）依次尝试；落盘后经 `validateDownloadedApk` 严格校验 `statusCode === 200` 与包体大小（≥1MB 且不低于清单体积的 90%），失败清理坏包继续换镜像
- Android < 7.0（SDK < 24，如 Android 5.1）：`UtilsModule.installApk` 将 APK 复制到应用外部缓存目录（API 19+ 免存储权限）再拉起 `file://` 安装，绕开私有 `CacheDir`（`0700`）外部安装器无权读取的问题
- 新版本（v1.9.28+ / v1.9.31 / v1.9.32 升级）：由偏好开关 `tv.autoCheckUpdate`（默认开启）控制，每次冷启动在确认 `tv.pactAccepted` 后延迟 10 秒自动静默检查更新；冷启动自动检查与设置页手动点击「检查更新」检出新版本后统一弹出宽版更新说明弹窗（`TVDialog` 支持右侧离线二维码卡片，手机一扫直达 GitHub Releases / 项目主页；`formatTVUpdateSummary` 支持按条均分 360 字 / 6 行预算，避免长条目挤掉后续更新点），提供「忽略」（写入 `tv.ignoredUpdateVersion` 跳过同版本自动提醒，手动检查不受限制）与「去更新」（自动跳转设置页并立即开始下载）双按钮；设置页「应用更新」卡支持长按 OK 随时弹出 GitHub 项目主页二维码
- 旧版本（v1.9.13+）：设置页手动检查读同一清单——**清单内容即对旧版本的控制面**

## 10. 构建与发版

### 10.1 分支与版本纪律
- `dev` 开发、`master` 发版；老板实测通过才合 master（--no-ff merge + tag vX.Y.Z + Release）
- 首页右下角的版本标记（`vX.Y.Z · N`）**自动跟随 package.json**（`Home.tsx` 运行时读取 version / versionCode），正式版同样显示，无需手动维护或移除。每轮测试包 bump `versionCode`；开新版本周期时同时 bump `version`
- commit message 必须与 diff --stat 逐文件对账；**message 里任何位置出现 `[skip ci]` 字样都会静默跳过 CI**
- APK 全靠 GitHub Actions（本机无 SDK 别试本地构建）；artifact zip ≥15MB 在服务器上下载必截断，分发走 Release

### 10.2 CI 流水线（build-apk.yml）
1. Typecheck（**零错误门禁**，2026-11-14 类型债清零后升级）
2. 单测（npm test，纯逻辑）
3. Metro bundle + gradle assembleRelease（R8 混淆 debug 签名）
4. dev/master：artifact 上传；master：5 架构 APK 传 Release + 自动重写更新清单
- 遗留：lulu 分支触发与 apk-lulu 渠道已废弃删除，勿复活

### 10.3 发版 checklist
1. 确认 dev 上该版本的改动老板已实测通过（版本标记自动，无需额外提交）
2. 先 `git fetch` 并把本地 master 对齐 `origin/master`（上一次发版后 CI 机器人会直接向 master 提交更新清单），再 merge dev --no-ff（message 带「老板实测通过」）→ tag → push（推送断连用 代理 7897/直连 交替重试）；推完比对远端 sha，确认真的推上去了
3. API 建 Release（notes 中文，make_latest=true）→ 等 CI 绿 → 确认 5 APK + 清单已自动更新
4. **永久保留全部历史 Release 与 Tag（老板明确铁律）**：每次发版认真写好 Git Tag 与 GitHub Release 更新说明，且**永久保留所有历史 Tags 与 Releases，绝对不可删除任何旧版本**，方便随时查看升级记录
5. **严格清理 GitHub Actions 运行记录（老板明确铁律）**：发版完成后，**删除 Actions 中除正式发版（`master` 正式 release）之外的全部记录**——新旧历史均只保留正式发版对应的 `master` 构建记录，所有 `dev` 测试构建及非发版/取消/失败记录全部清空

注意：每次向 master 推送都会触发 CI 重新构建，并覆盖上传当前版本 Release 里的 APK（纯文档改动也会）。

## 11. 血泪墙（改代码前必读）

| 坑 | 教训 |
|---|---|
| v1.9.16 黑屏 | Metro 不查类型，漏 import 实机才炸 → CI 类型门禁 |
| `[skip ci]` 字样 | message 说明文字里出现也会跳过整个 push 的构建 |
| 切片模拟渐变 | 半透明切片堆叠在电视大屏显形为「条条」→ 必须 512 级渐变 PNG |
| 不透明染色层 | 会把压暗层的矩形边界显形为「方块墙」→ 染色层必须半透明 |
| useNativeDriver:false 颜色动画 | 逐帧卡 JS 线程，遥控按键全在 JS 线程 → 丢按键 |
| 原生 onFocus 不可靠 | 部分电视引擎送焦点时原生事件不回调 → 副作用挂 onTVFocusChange |
| 返回键监听顺序 | v1.9.24 前返回键走系统 BackHandler（全局监听栈，依赖看不见的注册顺序），播放页「返回收栏」因此反复失效 → 现由原生截获、tvBackManager 按 z 级路由 |
| NaN/同引用 setState | React Object.is 短路；活数组要先快照 |
| 图标缓存 | 换图标后启动器缓存顽固，需断电重启电视 |
| workflow 凭证守护 | 写 .yml 用编辑工具（不用 bash 拼接），防 `${{ }}` 被改写 |
| 弹窗确认键变成取消 / 连环弹窗被吞 | TVDialog 必须先执行 `btn.onPress` 后通知 `onDismiss`（遥控与 Pressable 鼠标路径同步），且宿主 `onDismiss` 需通过 `resolveDismissedDialogRequest(prev, closing)` 判等，避免 `btn.onPress` 同步弹出的二级弹窗被旧 `onDismiss` 清成 null |
| 弹窗按 OK 后松键穿透底屏重开弹窗（v1.9.33） | `TVDialog` 在 `KEY_ACTION_DOWN` 立即执行按钮并关闭弹窗，60ms 后松手 `KEY_ACTION_UP` 若回到 `TVRemoteFocusController`，底层带 `onLongPress` 的按钮会在 `UP` 补发短按把刚关的弹窗立刻重新弹开 → `TVRemoteFocusController` 必须维护 `selectDownOwnedRef` 归属守卫（仅消费同一次自己接管过 DOWN 的 UP，弹窗激活时同步清零） |
| Sony 电视按「退出应用」反而重启无法退出（Issue #29） | 旧版 `Home.tsx` 走 `BackHandler.exitApp()` 仅结束 Activity 却不销毁 `MusicService`（且 `stopWithApp` 默认 `false`），或 `finishAndRemoveTask()` 后过早硬杀进程被 AMS 误判崩溃拉起 → 必须先销毁播放器 + 开启 `stopWithApp: true` + 原生硬兜底 `stopService(MusicService)` & `NotificationManager.cancelAll()` + 停局域网服务，再 `finishAndRemoveTask()`，并等 `MainActivity.onDestroy()` 完成后延时 150ms 再结束空进程（1200ms 安全阀兜底） |
| 真机顶栏左右移动卡数秒才切页面（v1.9.34） | 五大叠加瓶颈：① `moveTVFocusInner` 每次移动无论有无显式 `nextFocus*` 都先对全屏 50+ 节点并发 `measureInWindow`，遇半挂载视图直接阻塞 `900ms~1600ms`；② 每次切 Tab 全量销毁/重建数百原生视图；③ `0ms` 瞬切在快按 `→→→` 时连续白挂载所有掠过的未访问重页；④ `Home.tsx` 根节点调用 `useProgress()` 导致播歌期间全主壳每秒整棵树重渲染；⑤ `TVAppleScaffold` / `TVHeroShelf` 每次重渲染传新 `source` 对象触发模糊背景重复对齐 → 全部根治：显式邻居 O(1) 快路径 + `TVFocusActiveContext` 6-Tab 懒挂载保活 + 未访问 Tab 110ms 掠过合并 + `TVHeroLiveProgressBar` 叶子隔离订阅 + `source` 对象记忆化 |
| 全屏弹层挡住按键 | 弹层打开期间焦点控制器让路，底下按钮的长按/OK 到不了 → 弹层内自带长按判定（repeat 连发立即触发 + 550ms 兜底计时器） |
| 音源脚本不上报初始化结果 | 异步抛错或不发 `inited` 会导致永久「加载中」→ v1.9.26 起 `loadScript` 自动挂载 12s 看门狗（超时销毁线程并走失败/预置源兜底） |
| `/api/logs` 手拼 JSON 遇换行崩盘 | `LanImportServer` 必须用 `JSONArray` 序列化运行日志，避免含 `\n` 的错误/堆栈弄坏整个手机日志控制台 |
| `TVMusicRow` 挂载清掉 `lazyMusicInfo` 封面 | 同步 `image` prop 的 `useEffect` 必须以 `pickInitialRowImage(image, lazyMusicInfo)` 为准，禁止直接 `setResolvedImage(image ?? null)` |
| 数组配置被 `setting.ts` 静默丢弃 | 上游 `mergeSetting` 只放行原始类型（string/boolean/number/null），`common.tvRemovedSources: string[]` 写入与重启恢复全部被跳过 → v1.9.26·250 抽离 `settingMerge.ts` 放行原始类型数组并做元素等值比较与浅拷贝 |
| 二次删除确认弹窗按 OK 变成取消 | `[取消(dark), 删除(danger)]` 无 `primary` 时 TVDialog 默认焦在索引 0 → 二次危险确认按钮显式标 `autoFocus: true`（优先级高于 `primary`，一级操作菜单不标仍安全落取消） |
| `FlatList` 点击「加载更多」焦点跳回首行 | 追加新页后 `ListFooterComponent` 被顶出视口或卸载，原生回退把焦点推到第 1 首并触发回顶滚动 → `Detail.tsx` / `Search.tsx` 补齐 `getItemLayout` + `pendingLoadMoreTargetRef` 屏蔽窗口 + 异步轮询 `focusTVTargetByRef` 将焦点精准落在新页首条（如第 31 首） |
| 电视输入法弹出时按键被 `MainActivity` 抢走 | `MainActivity.dispatchKeyEvent` 在 TV 构建下截获方向/OK/返回键 → 呼出系统 IME 期间通过 `UtilsModule.setImePassthrough(true)` 放行给系统，且在 `keyboardDidHide`、`onBlur`、`onSubmitEditing`、页面失焦/卸载及 `Activity.onStop()` 全部兜底复位 `false`，杜绝按键死锁 |
| 自定义音源在播放页显示 `USER_API_xxx` | `getSourceName(apiSource)` 找不到自定义源 ID 时会直接 `toUpperCase()` → 必须经 `resolvePlayerSourceLabel` 查 `userApiList` 真实名称，兜底平台缩写（KW/KG/TX/WY/MG），绝不裸露内部 ID |
| Android 弹层 `elevation` 倒挂把二级 `TVDialog` 压在底下 | RN Paper (`newArchEnabled=false`) 上硬件 `elevation` 优先级高于 `zIndex`，`TVAppleScaffold` 内容区必须标 `collapsable={false}`，且全端弹层 `elevation` 必须严格与 `zIndex` 单调一致：`TVSourceManagerModal(16)` < `qrOverlay(24/26)` < `coverWrap(28)` < `fsLyricsRoot(32)` < `touchBack(34)` < `TVPlayerQueueDrawer(36)` < `TVDialog(48)` < `TVToastHost(54)` < `TVPactModal(60)` |
| 静态 PNG `<Image>` 只写 `left: 0, right: 0` 在大屏左侧裂出 32dp 竖缝（Issue #25） | RN Android 会把 `require('*.png')` 的固有 `{ width, height }` 合并在 `props.style` 前方，Yoga 下显式固有 `width` 压过 `left: 0 + right: 0`，导致 `TVFadeOverlay` 上下压暗渐变被锁死在左侧 32dp 条带 → 必须显式写 `width: '100%'`、确保渐变 PNG 逐行水平绝对均匀（无横向抖动噪点），并为 `TVAppleScaffold` 根节点加 `overflow: 'hidden'` |
| KG 歌单搜索封面含 `{size}` 模板占位符 | `kg/songList.js` 的 `search` 返回 `item.imgurl` 含 `{size}` 导致 TV 端封面加载失败 → SDK 与 `tvSearchSonglistLogic.ts` 双重归一化替换为 `400` |
| React Native 0.73 未实现 `URL.hostname` | `Libraries/Blob/URL.js` 里访问 `new URL(u).hostname` 直接抛 `URL.hostname is not implemented` → 运行时禁止使用 `URL.hostname`，统一走 `songlistImportLogic.ts` 纯正则解析 |
| 网易云 `linux/forward` 502 + `weapi` 随机 15 字节密钥崩盘 | `/api/linux/forward` 已失效返回 502（Issue #22），歌单详情改走 `weapi/v3/playlist/detail`；且 `wy/utils/crypto.js` 中 `String(Math.random()).substring(2, 18)` 在尾数为 0 时仅 15 字节导致 AES-128 约 10% 随机抛错，必须 `.padEnd(16, '0')` |
| 浏览器/电脑流畅但真实电视 CPU/GPU 卡顿（v1.9.36） | 低端安卓 TV（Cortex-A53/A55 + Mali-G31 + 1.5~2GB RAM）存在六大隐性瓶颈：① `ReactImageView` 默认 `resizeMethod="auto"` 对 `http/https` 封面永不降采样导致海量 2000px 原图占满内存；② 每颗叶子组件 `useTVTheme()` 注册 3 份全局监听叠加 `Event.ts` 数组 `O(N²)` 卸载卡顿；③ 播放页根组件订阅 `useProgress()` 每秒整树重绘 + 最多 19 层半透明叠加 + 逐字高频 rAF 与 22dp 文字阴影模糊；④ 5 个隐藏保活 Tab 订阅无用 `usePlayerMusicInfo()` 且同时驻留未虚拟化的 80 歌手/歌单网格；⑤ `findScopedTargetByHandle` 线性扫描 + `Focusable` 内联回调触发 `updateTVFocusTarget` 风暴 + `Queue.tsx` 每按键 `setSelectedIndex` 全表重渲染；⑥ 原生 `getDominantColor` 解全尺寸原图、`generateQRCodeBase64` 阻塞原生模块线程 → 全部根治并默认开启「流畅模式」（偏好可随时切「标准流光特效」）；随后 v1.9.36·280 进一步将顶栏改为「按 OK 键确认切页」（`←/→` 仅移高亮框，不触发隐藏 Tab 挂载/卸载），并补齐同步零定时器 `tryMoveTVFocusSync`、250ms 原生 `onFocus`/`onBlur` 旧回声拦截、流畅模式跳过整屏 `tabFadeOpacity` 离屏层与 `UtilsModule.requestTVFocus` 幂等守卫；随后二轮深度排查继续补齐：`MainApplication` 复用 `FrescoModule.getDefaultConfigBuilder` 开启 `.setDownsampleEnabled(true)`（解决 RN 0.73 默认忽略 PNG/WebP 降采样）、`core/init/common.ts` 跳过 TV 端遗留 `theme.dynamicBg` 原图预取、`Detail`/`Search`/`Queue`/`Singer` 改为 `computeTVListRevealOffset` 仅超出视口再滚屏并稳定 `FlatList` 行/脚部 `memo`、`navigation.ts` 流畅模式关闭二级页 `220ms/160ms` 整屏 Alpha 推栈动画、`TVPosterCard` 改 `opacity` 免增删原生视图、`Home` 压栈暂停进度条与音波动画、`Player` 隔离 `useLrcPlay`/`useLrcSet`/`useTVFetchedMusicList`/`useMyList`、`Search`/`Preferences`/`TVSearchKeyboard` 补齐 `bind*Ref` 缓存、`MyList` 首挂延后 `160ms` 读取并浅比较去重、弹窗 `scrollEventThrottle` 统一为 `80` |
| 移除 `TVGlassPanel` 圆角 `overflow:'hidden'` 后搜索页键盘溢出（v1.9.37） | 去掉 `TVGlassPanel` 的 `overflow:'hidden'` 可消灭 `canvas.clipPath`，但不可把 `TVSearchKeyboard` 根无条件改为 `flex: 1, minHeight: 0`——`Rename.tsx` 把键盘放在 `ScrollView` 内的自适应高度面板中，会导致高度塌陷 → 新增可选 `fitHeight`（仅 `Search.tsx` 开启），按 `onLayout` 实测宽高动态计算键宽/行距/键高/字号，底部 5 颗操作键按 `10*keyWidth + 9*KEY_GAP` 与首行对齐，外层 `keyboardWrap` 仅用无圆角 `overflow:'hidden'`（`clipRect`）兜底 |
| `MainActivity` 不可拦截 `up`/`down` 的 `ACTION_UP`（v1.9.37） | `useTVRemoteActions` 统一在 `KEY_ACTION_UP` 触发，播放页 `usePlayerControlDeck` 依赖 `up`/`down` 的 `ACTION_UP` 呼出控制栏；若原生过滤掉 `up`/`down` 松键，播放页上下键将无法呼出控制栏（且长按连发只产生 `ACTION_DOWN`，`ACTION_UP` 仅松手发一次） |
| RN 0.73 Paper `LegacyRoot` 连环二级弹窗被秒关 & 网格奇数行偏宽（v1.9.37） | ① `newArchEnabled=false` 运行在 `LegacyRoot`，`NativeEventEmitter` 回调不在 `batchedUpdates` 内；`btn.onPress` 同步调用 `showTVDialog(req2)` 会同步 flush 并覆写 `onDismissRef.current`，紧接着调 `onDismissRef.current?.()` 会把刚打开的 `req2` 当场关闭 → 经 `runDialogButtonPress` 在 `onPress` 前快照 `onDismissRef`/`resetKeyRef`，并在 `resetKey` 变化时跳过旧关闭、同步刷新 `visibleAtRef`/`focusedIdxRef`；② Yoga 下带 `paddingHorizontal`/`borderWidth` 的 `Pressable` 与裸空 `View` 同设 `flex: 1` 时前者会多占一半 `padding + border` → 两列槽位与占位统一包入无内边距/边框的 `gridCellHalf`，同时 `gridScroll` 补负外边距与横向出血内边距防获焦 `scale` 被裁切 |

## 12. 修改守则

1. **动焦点系统前先跑 `npm test`**（引擎行为有回归单测），改完再跑
2. 新设置键：`src/config/defaultSetting.ts` 加默认值 + `src/types/app_setting.d.ts` 加类型
3. 新屏幕：registerScreens 注册 + navigation.ts 加 push 函数 + createTVTabs 挂 tab
4. 新原生方法：UtilsModule + src/utils/nativeModules/utils.ts 双侧同步；耗时操作放线程 + runOnUiThread
5. 视觉类 bug 定位：不要相信截图目测，用 PIL 逐行/逐列测像素色阶找边界
6. 改完自检三连：esbuild 单文件语法 → `npx tsc --noEmit`（零错误）→ `npm test`
7. **改了本文档描述的任何机制，必须同步更新本文档**（本条是本文档存在的原因）

---

*最后更新：2026-12-30（v1.9.38·285 正式发版，已实测通过：完成 4 项修复与体验升级——① Issue #42 车机切后台约 20s 停播：`TrackPlayer.updateOptions` 的 `stopWithApp` 改为 `shouldTrackPlayerStopWithApp(isTV, backgroundPlay)`（开启「后台继续播放」时为 `false` 并在切换偏好时实时同步，防止 FlymeAuto 等车机 `removeTask` 触发 `MusicService.onTaskRemoved` 误停播；主动退出仍由 `UtilsModule.exitApp` 显式停服务，不回退 #29 Sony TV 退出修复），并新增 `scripts/patch-track-player.mjs`（`postinstall`）为 `MusicService` 初始前台通知补齐 `smallIcon` 消除 Android 9+ `broken notification` 告警；② Issue #49 车机顶栏叠加冲突：`UtilsModule.getTopSystemInset()` 读取真实可见 `statusBars | displayCutout` 高度（真电视为 `0dp`），配合 `useTVTopSafeInset()` 与偏好「顶部安全区避让（自动/+48/+72/+96/关闭）」让全站 `!bareBackdrop` `TVAppleScaffold`（含主壳与详情/歌手二级沉浸页）、`Player` 返回键/全屏顶栏与队列抽屉自动下移避让；③ Issue #43 播放页极简开关：新增 `tv.showPlayerQuality`（音质徽标）与 `tv.showPlayerProgress`（播放页底部与控制栏进度条）偏好开关；④ 浅色主题二级弹窗背景分割线：新增 `TVOverlayPortal`（`useLayoutEffect` 同步挂载）将 `TVSourceManagerModal`、扫码浮层与二级页 `localDialog` 统一提升到 `TVAppleScaffold` 根节点全屏铺满（彻底消除嵌套在 `Home.tabStage` 导致的顶栏下方与边距硬切线），浅色色板 `modalCardBg` 改纯白 `#FFFFFF`、`modalBackdrop` 提至 `rgba(15,23,42,0.52)`，全站半透明遮罩补 `shadowColor: 'transparent'` 消除 Android `elevation` 阴影缝；单测扩充至 124 项。上版 v1.9.37·284 正式发版，已实测通过；同步在 `README.md` / `README.en.md` 补充最低运行与推荐流畅配置参考并更新单测数为 123 项、在血泪墙沉淀 3 条防回归铁律。含修复 3 项：`MainActivity` 恢复 `up`/`down` 的 `ACTION_UP` 跨桥（`useTVRemoteActions` 统一消费 `KEY_ACTION_UP`，否则播放页 `usePlayerControlDeck` 按上/下键无法呼出控制栏）；`TVDialog` 2 列网格改由无内边距/边框的等宽 `gridCellHalf` 包裹按钮与占位槽以消除 Yoga `flex: 1` 下奇数行按钮偏宽，`gridScroll` 补负外边距与 `paddingHorizontal: tvSize(12)` 防止获焦 `scale` 左/右边被 `ScrollView` 裁切，并接入 `useTVSmoothMode()` 在流畅模式跳过缩放；`TVDialog` 新增 `runDialogButtonPress` 在执行 `onPress` 前快照 `onDismissRef`/`resetKeyRef` 并同步刷新防抖时间戳与焦点索引，根治 RN 0.73 Paper `LegacyRoot` 下 `NativeEventEmitter` 回调同步 flush 导致连环二级弹窗——如「缓存与存储 → 调整音频缓存上限」——刚打开就被当场关闭的问题。基于 v1.9.37·283：在 282 流畅度优化基础上，修复搜索页左侧面板移除圆角 `clipPath` 后在 960×540dp（1080p xhdpi）与有搜索历史时字母键及底部操作键溢出 `leftPanel` 背景框的问题——收紧 `Search.tsx` `leftPanel` 留白与标签/热词行高并关闭 `allowFontScaling`，`TVSearchKeyboard` 改为基于容器 `onLayout` 实测宽度动态计算键宽/字号、新增 `fitHeight`（搜索页开启，动态压紧行距与键高；`Rename` 等 `ScrollView` 自适应高度页保持自然高度不塌陷）、底部 5 颗操作键按 `10*keyWidth + 9*KEY_GAP` 与首行字母对齐并用 `flex: 1` 均分、流畅模式跳过 `scale` 缩放，外层 `keyboardWrap` 仅用无圆角矩形 `overflow: 'hidden'`（`clipRect`，不触发 `clipPath`）兜底。含 282 全部改动：针对低端 4K/A55 电视持续卡顿反馈（Issue #39/#31），在 `v1.9.36·281` 基础上完成第三轮深度流畅度优化——① 消灭圆角 `canvas.clipPath` 与高频 GC：`TVGlassPanel` 去外层 `overflow: 'hidden'`，封面圆角下沉至 `Image`；`TVSkeleton`/`TVPlaybackStatusPill` 接入 `useTVSmoothMode()` 关闭流畅模式呼吸动画；流畅模式关闭卡片/按钮/顶栏 `scale` 缩放、`Player` 封面 `elevation` 与超大双光球，新增 `playerAurora.smoothBg` 纯色主色氛围底；全站焦点态移除 `fontWeight` 跳变（含 `History` 头像 `borderWidth`）；3 处进度条改用 `scaleX/translateX` 跳过 Yoga 布局；`Focusable` 加 `memo` 并缓存 `style` 数组；② 止住隐藏屏与列表重渲染：`usePlayerMusicInfo`/`useIsPlay`/`useMyList` 增加 `autoUpdate` 门控并新增 `useNavigationScreenVisible`，`Home` 与 `Detail`/`Singer`/`Queue` 隐藏/压栈期间暂停订阅并攒脏回补；抽出 `memo` 化 `TVHomeSonglistCard`/`TVHomeBoardCard`/`HistorySingerCard`/`HistorySonglistCard`/`TabButton`，关注歌手改为 `Set` + `normalizeSingerNameKey` O(1) 匹配；`MyList` 按变更 `ids` 增量刷新；`TVMusicRow` 懒加载封面加 160ms 防抖；`useTVFocusRefresh` 卸载取消 `rAF`；③ 焦点引擎与滚动：`tvFocusManager` 新增 `scopeTargetIndex` 按作用域索引与 `skipNativeFocus`，已由 JS 控滚屏的 `FlatList` 项跳过原生 `requestFocus` 并在相邻行未就绪时回落 `selfHandle`（避免 260ms `measureTargets` 回退），补齐 `Home` 重试按钮与 `Search` 音源栏/搜索钮邻居；7 个列表/滚动页 `scrollTo*` 后立即回写 `scrollYRef`；`MainActivity` 跳过 `up`/`down` 的无用 `ACTION_UP` 跨桥（保留 `left`/`right` `ACTION_UP` 以兼容播放页短按切歌）；④ 内存/开屏/桥接：TV 端 `TrackPlayer` `maxBuffer` 从 `1000s` 收紧至 `180s`、通知栏封面缩图 `300px`；`utils.ts` 复用单个 `NativeEventEmitter` 并为 `getDominantColor` 加 128 条 LRU 缓存与去重；歌词与流光 `.interpolate()` 全量 `useMemo`；关闭桌面/蓝牙歌词时跳过运行时 `LyricModule` IPC；`syncBootSplashPrefs` 改读 `tv.bootAnimation`，`TVSplashOverlayView` 补充 `Handler` 退场兜底及 `animator_duration_scale=0` 直退；`LanImportServer` 锁内复用 `SimpleDateFormat`/`Date`，`UtilsModule.setImePassthrough` 幂等去重）*
