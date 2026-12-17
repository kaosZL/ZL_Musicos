<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:111113,100:1F1F23&height=100&section=header" />

<h1 align="center">ZL-Music TV</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center"><em>把客厅变成音乐厅 —— 大屏沉浸播放 · 手机扫码掌控 · 五大平台歌单直导 · 洛雪生态互通</em></p>

<div align="center">

![Platform](https://img.shields.io/badge/platform-Android_TV_%7C_平板_%7C_车机-111113?style=flat-square)
![Built with](https://img.shields.io/badge/React_Native_%2B_TypeScript-111113?style=flat-square)
![License](https://img.shields.io/badge/license-Apache--2.0-111113?style=flat-square)
[![Release](https://img.shields.io/github/v/release/kaosZL/ZL_Musicos?style=flat-square&color=1F6FEB)](https://github.com/kaosZL/ZL_Musicos/releases)
[![Stars](https://img.shields.io/github/stars/kaosZL/ZL_Musicos?style=flat-square&color=F59E0B)](https://github.com/kaosZL/ZL_Musicos/stargazers)

[![🌐 官网与选包](https://img.shields.io/badge/🌐_官网与选包-0A84FF?style=for-the-badge)](https://kaoszl.github.io/ZL_Musicos/)
[![⬇️ Releases 下载](https://img.shields.io/badge/⬇️_Releases_下载-1F6FEB?style=for-the-badge)](https://github.com/kaosZL/ZL_Musicos/releases)
[![🎬 观看演示](https://img.shields.io/badge/🎬_观看演示-8B5CF6?style=for-the-badge)](#demo)
[![⭐ 点个 Star 支持一下](https://img.shields.io/badge/⭐_点个_Star_支持一下-F59E0B?style=for-the-badge)](https://github.com/kaosZL/ZL_Musicos)
[![📖 开发文档](https://img.shields.io/badge/📖_开发文档-6E7681?style=for-the-badge)](docs/DEVELOPMENT.md)

</div>

<img width="100%" src="docs/screenshots/播放页.png" alt="ZL-Music TV 播放页 · 流光背景与逐字歌词"/>

> ⭐ **如果 ZL-Music TV 让你的客厅大屏听歌更舒服，欢迎顺手点亮右上角的 Star！**  
> 你的每一颗 ⭐ Star 都是项目持续迭代、修 Bug 与适配更多大屏设备的最大动力，也欢迎随时在 [Issues](https://github.com/kaosZL/ZL_Musicos/issues) 提建议或分享使用体验。

---

<a id="demo"></a>

## 🎬 28 秒功能演示

https://github.com/user-attachments/assets/80a72b49-6ac1-4494-9845-627ff66719b4

<p align="center"><sub>🔊 建议开启声音观看（仅含合成 UI 交互音效，无版权歌曲）· 痛点对比 / 流光播放页 / 手机扫码互联 / 核心特性一览</sub></p>

---

## 这是什么

一台电视、一个遥控器、一部手机——**电视负责好看好听，手机负责一切输入**。

ZL-Music TV 是面向 Android TV / 电视盒子（并兼容横屏平板与车机触控）的洛雪生态大屏音乐播放器：支持**深色 / 浅色 / 根据系统**全局三态外观，播放页搭载 GPU 驱动**动态流光背景与逐字扫光歌词**，内置**音乐馆（排行 / 歌手 / 分类歌单）**与**搜歌手关注联动**；**QQ 音乐 / 网易云 / 酷狗 / 酷我 / 咪咕** 歌单链接直接复制粘贴一键导入，音源脚本、远程搜歌、数据同步与运行日志全部在手机浏览器一扫即达。

> ⚠️ 本项目仅用于学习、研究与个人设备体验，不内置任何版权音乐资源，不提供付费分发服务；如有权利问题请联系处理或删除相关内容。

---

## ✨ 功能全景

| | |
| --- | --- |
| 🎨 **流光逐字播放** | Apple Music TV 版式，GPU 驱动动态流光背景 + 毫秒级逐字扫光歌词；长按歌词进入全屏逐字大字模式 |
| 🌓 **全局三态主题** | 偏好页支持**深色 / 浅色 / 根据系统**一键切换，全端分层焦点视觉与深/浅双色封面沉浸氛围 |
| 🎵 **音乐馆与歌手** | 排行（官方榜 / 特色榜）、歌手（多地区筛选 + 无限分页 + 关注联动 + 歌曲/专辑/详情三 Tab）、分类歌单与全宽详情页 |
| 📥 **五平台歌单直导** | **QQ 音乐 / 网易云 / 酷狗 / 酷我 / 咪咕** 歌单链接与短链一键直导（App 带文案分享直接粘贴，无需手动删字）；另支持清单匹配与洛雪原生备份恢复 |
| 🔍 **搜歌与搜歌手** | 拼音首字母联想 + 联网热搜 + 电视输入法直输，支持「歌曲 / 歌手」双模式搜索，快捷关注与音乐馆实时同步 |
| 🔄 **多端数据同步** | 对接洛雪桌面版 / 移动版同步服务，或自部署 [lx-music-sync-server](https://github.com/lyswhut/lx-music-sync-server) 作私人多端同步；覆盖操作二次确认 |
| 📱 **手机互联控制台** | 手机扫码即达的网页控制台：远程搜歌、音源、歌单、同步、日志——会话全局常驻，收码不断连 |
| 🎚 **四档无损音质** | 128K / 320K / FLAC / Hi-Res 24bit；逐首自动匹配，取链失败自动降档并回退换源，设一次不用管 |
| ⬆️ **应用内在线更新** | 冷启动 10 秒静默检查新版本（偏好页可开关），国内镜像直连下载、包体校验后一键安装，告别 U 盘侧载 |
| 🎮 **遥控与触控双栖** | 自研空间焦点导航引擎（横向边界截停、长按菜单、全键位语义化，**123 项单测护航**）；偏好页支持**平板 / 车机触控返回模式** |
| 🖥 **4K 恒定版式** | 1080p 观感基准，任意密度 4K 比例完全一致，只更清晰；默认**流畅模式**（偏好可切标准流光特效），`arm64-v8a` 仅约 **16 MB** |

---

## 🖥 大屏界面

<table>
  <tr>
    <td width="33%" align="center"><sub><b>首页 · 今日推荐</b></sub><br/><img src="docs/screenshots/首页.png" alt="首页"/></td>
    <td width="33%" align="center"><sub><b>全屏逐字歌词 · 流光背景</b></sub><br/><img src="docs/screenshots/全屏歌词.png" alt="全屏逐字歌词"/></td>
    <td width="33%" align="center"><sub><b>歌单详情 · 全宽表格</b></sub><br/><img src="docs/screenshots/歌单详情.png" alt="歌单详情"/></td>
  </tr>
  <tr>
    <td width="33%" align="center"><sub><b>音乐馆 · 官方榜</b></sub><br/><img src="docs/screenshots/排行榜.png" alt="音乐馆排行"/></td>
    <td width="33%" align="center"><sub><b>音乐馆 · 热门歌手与关注</b></sub><br/><img src="docs/screenshots/音乐馆-歌手.png" alt="音乐馆歌手"/></td>
    <td width="33%" align="center"><sub><b>音乐馆 · 分类歌单</b></sub><br/><img src="docs/screenshots/音乐馆-分类歌单.png" alt="音乐馆分类歌单"/></td>
  </tr>
  <tr>
    <td width="33%" align="center"><sub><b>搜索 · 歌曲与歌手</b></sub><br/><img src="docs/screenshots/搜索.png" alt="搜索"/></td>
    <td width="33%" align="center"><sub><b>我的歌单</b></sub><br/><img src="docs/screenshots/我的歌单.png" alt="我的歌单"/></td>
    <td width="33%" align="center"><sub><b>播放列表</b></sub><br/><img src="docs/screenshots/播放列表.png" alt="播放列表"/></td>
  </tr>
  <tr>
    <td width="33%" align="center"><sub><b>偏好 · 全局三态主题</b></sub><br/><img src="docs/screenshots/偏好-外观.png" alt="偏好外观"/></td>
    <td width="33%" align="center"><sub><b>偏好 · 操控与启动</b></sub><br/><img src="docs/screenshots/偏好-操控.png" alt="偏好操控"/></td>
    <td width="33%" align="center"><sub><b>设置 · 单栏主页</b></sub><br/><img src="docs/screenshots/设置.png" alt="设置"/></td>
  </tr>
</table>

---

## 📱 手机互联控制台

电视上所有需要打字的操作，都在手机浏览器完成。搜索页点击「扫码输歌」直达搜歌页，设置页按 OK 出示二维码即可管理全局——  
采用 iOS 风格毛玻璃 **4 Tab 分栏**（搜歌 / 歌单 / 音源 / 更多），内置**亮色 / 暗色**一键切换；会话全局常驻，收起二维码、退出页面都不断连，**长按确认才真正关闭**。

<table>
  <tr>
    <td width="33%" align="center"><sub><b>远程搜歌 · 暗夜毛玻璃</b></sub><br/><img src="docs/screenshots/手机-远程搜歌.png" alt="远程搜歌（暗色）"/></td>
    <td width="33%" align="center"><sub><b>远程搜歌 · 浅色模式</b></sub><br/><img src="docs/screenshots/手机-远程搜歌-浅色.png" alt="远程搜歌（浅色）"/></td>
    <td width="33%" align="center"><sub><b>音源管理与导入</b></sub><br/><img src="docs/screenshots/手机-音源导入.png" alt="音源管理与导入"/></td>
  </tr>
  <tr>
    <td width="33%" align="center"><sub><b>歌单导入</b></sub><br/><img src="docs/screenshots/手机-歌单导入.png" alt="歌单导入"/></td>
    <td width="33%" align="center"><sub><b>歌单管理</b></sub><br/><img src="docs/screenshots/手机-歌单管理.png" alt="歌单管理"/></td>
    <td width="33%" align="center"><sub><b>数据同步 · 运行日志</b></sub><br/><img src="docs/screenshots/手机-数据同步.png" alt="数据同步与运行日志"/></td>
  </tr>
</table>

- **远程搜歌**：手机输入中文歌名 / 歌手一键推送到电视搜索，实时同步电视「最近搜索」胶囊（点即重搜），支持一键清空历史
- **音源导入**：粘贴脚本链接或 JS 内容一键导入，已装音源可切换、可删除（自定义源初始化异常 12 秒看门狗自动回退）
- **歌单导入**：**QQ 音乐 / 网易云 / 酷狗 / 酷我 / 咪咕** 公开歌单分享链接直接粘贴即导（带分享文案也能自动提取）、支持「歌名 - 歌手」清单与洛雪原生备份文件（`.json` / `.lxmc` / 压缩包）
- **歌单管理**：新建、中文改名、删除、导出洛雪格式备份
- **数据同步与运行日志**：填入洛雪同步服务地址与连接码即连（覆盖操作二次确认）；运行日志 3 秒实时滚动、可暂停、一键复制——排障不用连电脑

> 💡 **私人多端同步**：洛雪官方提供独立的数据同步服务 [lx-music-sync-server](https://github.com/lyswhut/lx-music-sync-server)——有自己的服务器即可部署为私人同步服务，电视端在手机互联页填入其地址接入，多台设备（含洛雪桌面版 / 移动版）共享同一歌单与收藏。

---

## 🚀 快速上手

1. **安装**：前往 [官网智能选包页](https://kaoszl.github.io/ZL_Musicos/#download)（内置国内加速镜像切换）或 [Releases](https://github.com/kaosZL/ZL_Musicos/releases) 下载最新 APK（主流 64 位电视选 `arm64-v8a`，约 16 MB；若 TCL Q10K 等 64 位芯片电视运行 32 位系统导致装不上，改选 `armeabi-v7a` 约 15 MB；不确定直接选 `universal` 约 30.5 MB），U 盘或局域网传输安装。也支持在 [Obtainium](https://github.com/ImranR98/Obtainium) 中添加本仓库地址自动追踪更新
2. **导音源**：进入 **设置 → 手机扫码导入** → 手机浏览器打开控制台，粘贴洛雪音源脚本链接一键导入
3. **导歌单（可选）**：在手机音乐 App（QQ / 网易云 / 酷狗 / 酷我 / 咪咕）复制公开歌单链接 → 粘贴到手机页「导入歌单」提交，整张歌单瞬间同步到电视
4. **开始听**：首页听推荐、去**音乐馆**逛排行 / 歌手 / 分类歌单、或在搜索页输 `zjl` 试试——之后 App 会自动提示新版本，直接在线升级

---

## 🎮 遥控器语义

| 按键 | 行为 |
| --- | --- |
| 方向键 | 移动焦点（自研空间导航引擎，横向边界截停不乱飞） |
| OK | 打开 / 播放 / 触发；播放页歌词区 = 暂停 · 继续 |
| **长按 OK** | 上下文菜单：列表项加歌单 / 收藏 / 查看歌手 / 删除、歌手卡片快捷关注、歌单卡片改名、搜索历史删单条、歌词区进全屏歌词 |
| Menu / 上 / 下（播放页） | 呼出控制栏并聚焦播放键（常驻，Back 收起） |
| 左 / 右（播放页 · 栏隐藏） | 直控上一首 / 下一首 |
| 左 / 右（播放页 · 栏呼出） | 焦点导航，切歌聚焦按钮后按 OK |
| Back | 关弹窗 / 收控制栏 / 返回上页（平板/车机模式可点左上角返回胶囊） |
| 媒体键 | 播放暂停 / 上下曲，全局响应 |

---

## 📋 歌单能力速览

| 场景 | 操作 |
| --- | --- |
| 五平台链接导入 | 手机页直接粘贴 **QQ / 网易云 / 酷狗 / 酷我 / 咪咕** 公开歌单分享链接（整段带文案直接粘，自动保留封面） |
| 清单 / 备份导入 | 手机页支持「歌名 - 歌手」逐行清单（高置信度搜索匹配，未匹配点名告知）与洛雪 `.json` / `.lxmc` / 压缩包 |
| 收藏与加歌 | 任意歌曲行长按 OK → ❤ 收藏 / 加入歌单（带曲目数、防重复提示） |
| 新建 / 改名 / 删除 | 手机页集中管理；电视端长按歌单卡片也可屏上改名 |
| 导出备份 & 同步 | 手机页一键导出洛雪格式 `.json`；配置同步服务即可与桌面版 / 移动版自动一致 |

---

<details>
<summary><b>🌟 全部特性明细（点击展开）</b></summary>

**播放与视觉体验**
- **流光背景与逐字扫光歌词**：借鉴 Coda 视觉设计，GPU 驱动多光球柔和流光 + 毫秒级逐字扫光歌词渲染（兼容网易云 / 酷狗 / QQ / 酷我逐字时间戳，无逐字数据时自然语速合成），歌词区长按 OK 进入全屏大字逐字歌词模式。
- **全局三态主题**：偏好设置一键切换 **深色 / 浅色 / 根据系统**，采用大厂级分层焦点视觉；深浅模式均支持封面主色提取与沉浸氛围渐变，无色带无方块。
- **播放键状态锁存 & 播放保活**：切歌取链间隙不闪「已暂停」；播放中持有屏幕常亮防止系统屏保打断；可在偏好页自由开关「切后台继续播放」。

**音乐馆、歌手与搜索**
- **音乐馆（排行 / 歌手 / 分类歌单）**：精选官方榜与特色榜带 Top3 预览；热门歌手支持多地区筛选、无限翻页与本地「关注歌手」管理；分类歌单与排行榜点击进入全宽详情页。
- **歌手详情页**：支持「歌曲 / 专辑 / 详情」三 Tab 浏览，支持从任意歌曲长按「查看歌手」直达。
- **双模式搜索**：支持「歌曲 / 歌手」切换搜索（歌手结果快捷关注并与音乐馆实时同步）；支持拼音首字母联想、联网热搜、电视系统输入法直输以及手机扫码远程输歌。

**五大平台外部歌单与手机互联**
- **五大平台链接全链路打通**：支持 QQ 音乐（`i2.y.qq.com` / `y.qq.com` / `c6.y.qq.com`）、网易云（`weapi/v3` 含千首以上大歌单分页与 `163cn.tv` / `163cn.link` 短链）、酷狗（网页 / H5 `plist/list` / `gcid_` 重定向短链）、酷我（含 `?pid=` 与波点）、咪咕（`v3` / `v5` / H5 分享链接）；自动剥离分享文案与尾部标点。
- **手机互联控制台**：iOS 毛玻璃 4 Tab 网页控制台（搜歌 / 歌单 / 音源 / 更多），内置亮/暗切换，会话全局常驻；运行日志 3 秒实时轮询、支持暂停与一键复制。

**音质、音源与偏好中心**
- **四档音质（128K / 320K / FLAC / Hi-Res 24bit）**：逐首自动匹配，不支持自动降档；取链失败先同源降档重试、全败自动回退换源。
- **完整音源治理**：自定义 / 预置源统一管理与删除，内置 12 秒脚本初始化看门狗，删源或失效自动回退；播放页显示可读音源名，绝不暴露内部 ID。
- **偏好功能开关中心**：集中管理外观主题、平板/车机触控返回胶囊、启动记住上次音源、播放页音源标识显隐、切后台继续播放、冷启动自动检查更新等开关。

**系统与工程质量**
- **在线更新闭环**：冷启动 10 秒静默检查新版，国内镜像链自动重试下载并严格校验 HTTP 状态与包体体积，支持 Android 5.1+ 至最新系统一键安装。
- **自研焦点与返回键引擎**：空间方向打分 + 同排优先 + 横向边界截停 + 显式导航链 + 按键合并排队 + z 级返回键路由；**123 项纯逻辑单元测试 + CI TypeScript 零错误门禁**护航。
- **轻量构建**：R8 混淆 + 分 ABI 打包，`arm64-v8a` 安装包仅约 **16 MB**，`armeabi-v7a` 约 **15 MB**，`universal` 约 **30.5 MB**。

</details>

---

## 🛠 构建与开发

📖 **完整开发文档：[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**——按键链路、自研焦点引擎、音源/音质、更新分发、发版流程、历史血泪墙与修改守则，参与开发前必读。

<details>
<summary><b>点击展开本地开发与构建说明</b></summary>

**环境要求**：Node.js 20+ / npm 8.5+ / JDK 17 / Android SDK / Gradle / Android TV、盒子或模拟器

**本地构建**：

```bash
npm install
npm run tv:assemble
```

构建产物位于（五种架构）：

```text
android/app/build/outputs/apk/release/zl-music-<版本>-lulu-arm64-v8a.apk
android/app/build/outputs/apk/release/zl-music-<版本>-lulu-armeabi-v7a.apk
android/app/build/outputs/apk/release/zl-music-<版本>-lulu-x86_64.apk
android/app/build/outputs/apk/release/zl-music-<版本>-lulu-x86.apk
android/app/build/outputs/apk/release/zl-music-<版本>-lulu-universal.apk
```

应用包名：`cn.toside.music.mobile`

**类型检查、代码检查与单测**：

```bash
npx tsc --noEmit  # TypeScript 零错误门禁
npm run tv:lint   # ESLint 检查
npm test          # 123 项单元测试（焦点引擎 / 歌词与逐字 / 音乐馆与歌手 / 主题色板 / 外部歌单导入 / 更新镜像链等）
```

**ADB 模拟遥控器**：

```bash
npm run tv:remote -- up
npm run tv:remote -- right right ok
adb shell input keyevent 82   # 模拟 Menu 键
```

**CI 云构建**：push 到 `master` / `dev` 自动跑类型门禁、单测并构建 release APK（R8 混淆）；`master` 发版自动上传五架构 APK 至 Release 并维护应用内更新清单 `publish/tv-version.json`。

</details>

---

## 📦 适配设备与配置要求

- **安卓电视 / 电视盒子**：全分辨率等比适配，已在 75 寸 4K Android TV 与多品牌电视 / 盒子实测
- **横屏平板 / 车机设备**：在「偏好设置」开启 **平板 / 车机触控模式**，各页面左上角常驻返回按钮，无遥控器也能顺手操作
- **架构选择**：`arm64-v8a`（推荐，约 16 MB，适配绝大多数 64 位设备） · `armeabi-v7a`（约 15 MB，32 位系统电视/老盒子） · `universal`（约 30.5 MB，拿不准选它） · `x86_64` / `x86`（模拟器） · 常见问题见 [FAQ 置顶指南 #28](https://github.com/kaosZL/ZL_Musicos/issues/28)

### 硬件与系统配置参考

| 档位 | 系统版本 | 处理器（参考） | 内存（RAM） | 可用存储 | 建议模式与体验说明 |
| --- | --- | --- | --- | --- | --- |
| **最低运行配置**（可正常使用） | Android 5.0+（API 21，建议 5.1+） | 四核 Cortex-A53 / 入门级 A55（如老旧电视盒子 / 入门 TV） | **1.5 GB – 2 GB**（建议保留 ≥ 400 MB 空闲） | **≥ 150 MB**（建议调低或关闭音频缓存） | 保持默认 **流畅模式**，并在「设置 → 缓存与存储」将音频缓存上限调至 `256 MB` 或 `关闭缓存`；快速翻页偶有轻微掉帧，建议清理后台多余应用 |
| **推荐流畅配置**（体验良好） | Android 8.0+ / 主流 Android TV 系统 | 四核中高主频 Cortex-A55 或 **Cortex-A73** 及以上（如 MT9652 / MT9653、S905X4 等） | **3 GB 及以上**（**4 GB** 更佳） | **≥ 1 GB**（匹配默认 1 GB 音频缓存与在线更新） | 默认 **流畅模式** 切页与大歌单滚动丝滑跟手；`A73 + 4 GB` 及以上性能充裕机型可在「偏好」按需开启 **标准流光特效** |

> 💡 **网络说明**：在线播歌与歌单导入需稳定 Wi-Fi 或有线网络；**手机扫码互联**要求电视与手机处于**同一局域网**，且路由器未开启 AP 隔离。

---

## 🙌 致谢

- [lx-music-mobile](https://github.com/lyswhut/lx-music-mobile)：原始移动端洛雪音乐开源项目
- [lx-music-mobile-lulu](https://github.com/pdone/lx-music-mobile-lulu)：TV 化早期基础分支
- [Coda](https://github.com/Wow-CaiCai/Coda)：流光背景与逐字歌词等大屏视觉设计灵感参考
- Apple Music TV / tvOS：沉浸式大屏播放页与焦点层次交互参考
- 每一位提交 Issue、实测反馈与点亮 Star 的朋友

沿用原项目协议，详见 [LICENSE](LICENSE)。

---

## ⭐ 支持项目 & Star History

如果这个项目帮到了你，或者你喜欢它在客厅电视上的播放体验，欢迎用以下方式支持我们：

- 👉 点击页面右上角的 **⭐ Star**，让更多喜欢大屏听歌的朋友发现它
- 💬 遇到问题或有好点子？欢迎提 [Issue](https://github.com/kaosZL/ZL_Musicos/issues)，每一条真实反馈我们都会认真看
- 📢 分享给身边有安卓电视 / 投影仪 / 电视盒子 / 车机的朋友

<div align="center">

[![⭐ 给 ZL-Music TV 点颗 Star](https://img.shields.io/badge/⭐_喜欢就点颗_Star_支持一下-F59E0B?style=for-the-badge)](https://github.com/kaosZL/ZL_Musicos)

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=kaosZL/ZL_Musicos&type=Date&theme=dark" />
  <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=kaosZL/ZL_Musicos&type=Date" />
  <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=kaosZL/ZL_Musicos&type=Date" />
</picture>

<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:111113,100:1F1F23&height=60&section=footer" />
