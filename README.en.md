<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:111113,100:1F1F23&height=100&section=header" />

<h1 align="center">ZL-Music TV</h1>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center"><em>Turn your living room TV into a music hall — fluid lyrics, QR mobile web remote, playlist import, and LX Music ecosystem sync</em></p>

<div align="center">

![Platform](https://img.shields.io/badge/platform-Android_TV_%7C_Tablet_%7C_Car-111113?style=flat-square)
![Built with](https://img.shields.io/badge/React_Native_%2B_TypeScript-111113?style=flat-square)
![License](https://img.shields.io/badge/license-Apache--2.0-111113?style=flat-square)
[![Release](https://img.shields.io/github/v/release/kaosZL/ZL_Musicos?style=flat-square&color=1F6FEB)](https://github.com/kaosZL/ZL_Musicos/releases)
[![Stars](https://img.shields.io/github/stars/kaosZL/ZL_Musicos?style=flat-square&color=F59E0B)](https://github.com/kaosZL/ZL_Musicos/stargazers)

[![Website](https://img.shields.io/badge/🌐_Website_%26_Download-0A84FF?style=for-the-badge)](https://kaoszl.github.io/ZL_Musicos/)
[![Releases](https://img.shields.io/badge/⬇️_GitHub_Releases-1F6FEB?style=for-the-badge)](https://github.com/kaosZL/ZL_Musicos/releases)
[![Demo](https://img.shields.io/badge/🎬_Watch_Demo-8B5CF6?style=for-the-badge)](#demo)
[![Star](https://img.shields.io/badge/⭐_Star_on_GitHub-F59E0B?style=for-the-badge)](https://github.com/kaosZL/ZL_Musicos)

</div>

<img width="100%" src="docs/screenshots/播放页.png" alt="ZL-Music TV now playing screen with ambient background and word-by-word lyrics"/>

> **Language & ecosystem note:** The app UI is currently in **Simplified Chinese** and targets the **LX Music (`lx-music`)** ecosystem and major Chinese music platforms (QQ Music, NetEase Cloud Music, KuGou, KuWo, and Migu).
>
> **Disclaimer:** This project is for personal learning, research, and private device use only. It does not bundle copyrighted audio files or offer paid distribution.

---

<a id="demo"></a>

## 28-Second Demo

https://github.com/user-attachments/assets/80a72b49-6ac1-4494-9845-627ff66719b4

<p align="center"><sub>Sound optional (synthesized UI sound effects only, no copyrighted music).</sub></p>

---

## What Is ZL-Music TV?

**The TV handles visuals and audio; your phone handles all typing.**

ZL-Music TV is an open-source (Apache-2.0), ad-free music player built for **Android TV and TV boxes** (with optional touch-back navigation for landscape tablets and Android car head units). It is a deeply TV-focused fork descended from [lx-music-mobile](https://github.com/lyswhut/lx-music-mobile), rebuilt with React Native 0.73 and TypeScript.

### Key Features

- **Now Playing & Lyrics:** Apple Music TV-inspired layout with album-art ambient glow, millisecond word-by-word karaoke lyrics, and a full-screen lyrics mode with 5 adjustable font sizes (long-press `OK` on lyrics).
- **Smooth Mode by Default (v1.9.36+):** Runs in lightweight **Smooth Mode** out of the box for older/low-RAM TV boxes (no rounded `clipPath` clipping on glass panels, Fresco `setDownsampleEnabled(true)`, on-demand list scrolling, `OK`-to-confirm top tabs). Switch to **Standard Aurora Effects** anytime in Preferences if your hardware has headroom.
- **Custom D-Pad Focus & Back-Key Engine:** Replaces Android TV's default focus traversal with a spatial focus engine (strict horizontal band stop, `O(1)` explicit neighbor fast path, `250ms` stale focus echo guard) and z-ordered back-key router, backed by **123 pure-logic unit tests**.
- **QR Mobile Web Console (No Companion App Needed):** Powered by an embedded `NanoHTTPD` local server. Scan a QR code from your TV to search in Chinese, import public playlists from 5 platforms (or `.json` / `.lxmc` backups), manage LX user API scripts (with a 12-second init watchdog), configure sync, and inspect live runtime logs.
- **Dark / Light / System Themes:** Global 3-state theme support with adaptive 4K scaling (1080p visual baseline).
- **Multi-Device Sync & Audio Quality:** Connects to `lx-music` desktop/mobile sync or a self-hosted [lx-music-sync-server](https://github.com/lyswhut/lx-music-sync-server). Supports `128K` / `320K` / `FLAC` / `Hi-Res 24bit` auto-matching with automatic downgrade and fallback.
- **Tablet & Car Head Unit Friendly:** Toggle on-screen touch-back buttons and battery-optimization whitelist guidance directly in Preferences.
- **In-App Updates & Split APKs:** Silent update check on cold start (can be disabled), verifying HTTP status and file size before installing. Supports **Android 5.0+ (API 21, 5.1+ recommended)**.

---

## System Requirements

| Tier | OS | SoC / CPU (Reference) | RAM | Free Storage | Recommended Mode |
| --- | --- | --- | --- | --- | --- |
| **Minimum** (Usable) | Android 5.0+ (API 21, 5.1+ recommended) | Quad-core Cortex-A53 / entry-level A55 | **1.5 – 2 GB** (≥ 400 MB free recommended) | **≥ 150 MB** | Keep default **Smooth Mode**; lower audio cache limit to `256 MB` or disable it in *Settings → Cache & Storage* if storage is tight |
| **Recommended** (Smooth experience) | Android 8.0+ / Android TV / Google TV | Mid/high-clock quad-core Cortex-A55 or **Cortex-A73+** (e.g., MT9652/MT9653, S905X4) | **3 GB+** (**4 GB** ideal) | **≥ 1 GB** | Default **Smooth Mode** is ultra-responsive; `A73 + 4 GB+` devices can enable **Standard Aurora Effects** in Preferences |

> **Network:** Online playback and playlist import require internet access. The **QR Mobile Web Console** requires your TV and phone to be on the **same LAN** (with router AP isolation disabled).

---

## Screenshots

<table>
  <tr>
    <td width="33%" align="center"><sub><b>Home · Recommendations</b></sub><br/><img src="docs/screenshots/首页.png" alt="Home"/></td>
    <td width="33%" align="center"><sub><b>Full-Screen Lyrics</b></sub><br/><img src="docs/screenshots/全屏歌词.png" alt="Full-screen lyrics"/></td>
    <td width="33%" align="center"><sub><b>Playlist Detail</b></sub><br/><img src="docs/screenshots/歌单详情.png" alt="Playlist detail"/></td>
  </tr>
  <tr>
    <td width="33%" align="center"><sub><b>Phone Remote · Search</b></sub><br/><img src="docs/screenshots/手机-远程搜歌.png" alt="Mobile remote search"/></td>
    <td width="33%" align="center"><sub><b>Phone Remote · Playlist Import</b></sub><br/><img src="docs/screenshots/手机-歌单导入.png" alt="Mobile playlist import"/></td>
    <td width="33%" align="center"><sub><b>Phone Remote · Sync & Logs</b></sub><br/><img src="docs/screenshots/手机-数据同步.png" alt="Mobile sync and logs"/></td>
  </tr>
</table>

---

## Installation & Quick Start

1. **Download an APK** from the [Download Page](https://kaoszl.github.io/ZL_Musicos/#download) or [GitHub Releases](https://github.com/kaosZL/ZL_Musicos/releases/latest):
   - `arm64-v8a` (~16 MB) — most modern 64-bit Android TVs, boxes, tablets, and car units.
   - `armeabi-v7a` (~15 MB) — 32-bit Android TVs and older boxes (some 64-bit TVs such as TCL Q10K ship with a 32-bit OS; pick this if `arm64-v8a` fails to install).
   - `universal` (~30.5 MB) — all-in-one build if you are unsure.
   - `x86_64` / `x86` — emulators and x86 devices.
   - **Obtainium users:** Track `https://github.com/kaosZL/ZL_Musicos` directly in [Obtainium](https://github.com/ImranR98/Obtainium).
2. **Sideload** onto your device via USB drive, ADB, or local network transfer.
3. **Configure audio sources (optional/custom):** Open **Settings → Mobile Connect (设置 → 手机互联)**, scan the QR code on your phone (same Wi-Fi), and paste/upload your LX Music user API `.js` script.
4. **Import playlists & play:** Paste public share links or `.json` / `.lxmc` backups from the phone web console, or configure `lx-music-sync-server`.

---

## Remote Control Semantics

| Key | Action |
| --- | --- |
| D-Pad | Move focus (top tabs require `OK` to switch pages; horizontal band stops at edges) |
| `OK` | Open / play / confirm; on the Now Playing lyrics area, toggle play/pause |
| **Long-press `OK`** | Context menu (favorite, add to playlist, view artist, delete) or enter full-screen lyrics |
| `Menu` / `Up` / `Down` (Now Playing) | Show playback control bar (stays open until `Back`) |
| `Left` / `Right` (Now Playing, bar hidden) | Previous / next track |
| `Back` | Close overlay / hide controls / navigate back |
| Media keys | Global play/pause and previous/next track |

---

## Build from Source

Requires Node.js 20+, JDK 17, and Android SDK:

```bash
npm install
npx tsc --noEmit
npm run tv:lint
npm test
npm run tv:assemble
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (Chinese) for architecture notes, focus engine invariants, CI pipeline, and troubleshooting history.

---

## Credits & License

- [lx-music-mobile](https://github.com/lyswhut/lx-music-mobile) — original upstream mobile project
- [lx-music-mobile-lulu](https://github.com/pdone/lx-music-mobile-lulu) — early TV adaptation
- [Coda](https://github.com/Wow-CaiCai/Coda) — ambient backdrop & lyrics visual inspiration

Licensed under the [Apache-2.0 License](LICENSE). For FAQ and troubleshooting, see [Issue #28](https://github.com/kaosZL/ZL_Musicos/issues/28) or open a new [Issue](https://github.com/kaosZL/ZL_Musicos/issues).
