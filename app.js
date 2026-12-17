(() => {
  'use strict';

  const FALLBACK_MANIFEST = {
    version: '1.9.37',
    tagName: 'v1.9.37',
    releaseUrl: 'https://github.com/kaosZL/ZL_Musicos/releases/tag/v1.9.37',
    body: [
      'ZL-Musicos v1.9.37 (build 284)',
      '',
      '流畅度与渲染深度优化：',
      '- 消除圆角 canvas.clipPath 与高频重绘，流畅模式下关闭缩放、封面 elevation 与双光球叠加，改为纯色主色氛围底。',
      '- 移除全站焦点态 fontWeight 跳变，进度条改用 scaleX / translateX 跳过布局，Focusable 补齐 memo 与稳定样式数组。',
      '- 阻断隐藏屏与列表级联重渲染，首页/详情/歌手/队列页隐藏期间暂停订阅并攒脏回补。',
      '- 焦点引擎新增按作用域索引与 skipNativeFocus，避免 260ms measureTargets 回退；收紧 maxBuffer 至 180s 并为取主色增加 128 条 LRU 缓存。',
      '',
      '问题修复：',
      '- 修复搜索页虚拟键盘字母键与操作键溢出左侧面板问题。',
      '- 修复播放页按上/下键无法呼出底部控制栏的问题。',
      '- 修复二级网格弹窗奇数行按钮偏宽与获焦裁切，以及连环二级弹窗秒关问题（单测扩充至 123 项）。',
      '- 在 README 与英文 README 中补充最低运行配置与推荐流畅配置参考表。'
    ].join('\n'),
    assets: [
      {
        abi: 'arm64-v8a',
        name: 'ZL-Musicos-v1.9.37-arm64-v8a.apk',
        url: 'https://ghfast.top/https://github.com/kaosZL/ZL_Musicos/releases/download/v1.9.37/ZL-Musicos-v1.9.37-arm64-v8a.apk',
        size: 17020590
      },
      {
        abi: 'armeabi-v7a',
        name: 'ZL-Musicos-v1.9.37-armeabi-v7a.apk',
        url: 'https://ghfast.top/https://github.com/kaosZL/ZL_Musicos/releases/download/v1.9.37/ZL-Musicos-v1.9.37-armeabi-v7a.apk',
        size: 16013691
      },
      {
        abi: 'universal',
        name: 'ZL-Musicos-v1.9.37-universal.apk',
        url: 'https://ghfast.top/https://github.com/kaosZL/ZL_Musicos/releases/download/v1.9.37/ZL-Musicos-v1.9.37-universal.apk',
        size: 31998936
      },
      {
        abi: 'x86_64',
        name: 'ZL-Musicos-v1.9.37-x86_64.apk',
        url: 'https://ghfast.top/https://github.com/kaosZL/ZL_Musicos/releases/download/v1.9.37/ZL-Musicos-v1.9.37-x86_64.apk',
        size: 17344788
      },
      {
        abi: 'x86',
        name: 'ZL-Musicos-v1.9.37-x86.apk',
        url: 'https://ghfast.top/https://github.com/kaosZL/ZL_Musicos/releases/download/v1.9.37/ZL-Musicos-v1.9.37-x86.apk',
        size: 17344788
      }
    ]
  };

  const MANIFEST_URLS = [
    'https://cdn.jsdelivr.net/gh/kaosZL/ZL_Musicos@master/publish/tv-version.json',
    'https://ghfast.top/https://raw.githubusercontent.com/kaosZL/ZL_Musicos/master/publish/tv-version.json',
    'https://raw.githubusercontent.com/kaosZL/ZL_Musicos/master/publish/tv-version.json'
  ];

  const STAGE_VIEWS = {
    player: {
      src: 'assets/tv-player.webp',
      alt: 'ZL-Music TV 播放页，展示封面主色流光背景与逐字扫光歌词',
      showPhone: true,
      caption: '默认开启轻量流畅模式以兼顾老旧电视，可在偏好页随时切换标准流光特效与深浅三态主题。'
    },
    home: {
      src: 'assets/tv-home.webp',
      alt: 'ZL-Music TV 首页今日推荐与推荐歌单界面',
      showPhone: false,
      caption: '1080p 观感基准的 4K 等比自适应布局，首页聚焦今日推荐与精选歌单，顶栏按 OK 键确认切页。'
    },
    lyrics: {
      src: 'assets/tv-lyrics.webp',
      alt: 'ZL-Music TV 全屏大字逐字歌词模式',
      showPhone: false,
      caption: '播放页长按 OK 进入全屏逐字歌词，按方向下键或菜单键可呼出 5 档字号调节条。'
    },
    discover: {
      src: 'assets/tv-discover.webp',
      alt: 'ZL-Music TV 音乐馆热门歌手与关注界面',
      showPhone: false,
      caption: '内置排行、歌手与分类歌单音乐馆，支持多地区筛选、无限翻页与本地关注联动。'
    }
  };

  const PHONE_VIEWS = {
    search: { src: 'assets/phone-search-dark.webp', alt: '手机远程搜歌控制台暗色模式' },
    playlist: { src: 'assets/phone-playlist.webp', alt: '手机端五平台歌单链接导入界面' },
    sync: { src: 'assets/phone-sync.webp', alt: '手机端多端数据同步与实时运行日志界面' },
    light: { src: 'assets/phone-search-light.webp', alt: '手机远程搜歌控制台浅色模式' }
  };

  const FEATURE_TV_VIEWS = {
    playlist: { src: 'assets/tv-playlist.webp', alt: '歌单详情全宽表格界面' },
    discover: { src: 'assets/tv-discover.webp', alt: '音乐馆热门歌手与关注联动界面' },
    appearance: { src: 'assets/tv-appearance.webp', alt: '偏好页全局深浅三态主题设置界面' }
  };

  const DEVICE_PRESETS = {
    tv64: {
      abi: 'arm64-v8a',
      heading: '推荐：arm64-v8a（64 位精简包）',
      desc: '适配绝大多数主流 64 位 Android TV 与电视盒子。如果安装时提示解析包错误或不兼容，请切换上方「老电视 / 装不上」。'
    },
    tv32: {
      abi: 'armeabi-v7a',
      heading: '推荐：armeabi-v7a（32 位专用包）',
      desc: '适配 32 位系统电视与老旧机顶盒（例如 TCL Q10K 等硬件为 64 位但运行 32 位系统的机型）。'
    },
    universal: {
      abi: 'universal',
      heading: '推荐：universal（全架构通用包）',
      desc: '内置全部常见架构，不确定设备芯片与系统位数时直接下载此包即可。'
    },
    car: {
      abi: 'arm64-v8a',
      heading: '推荐：arm64-v8a（平板与车机）',
      desc: '主流横屏平板与安卓车机优先选此包；若车机为 32 位系统请改选「老电视 / 装不上」。装好后建议在偏好页开启触屏返回按钮。'
    },
    x86_64: {
      abi: 'x86_64',
      heading: '推荐：x86_64（电脑模拟器）',
      desc: '适配 64 位 Windows / macOS 安卓模拟器与 x86_64 架构设备。'
    }
  };

  const ABI_LABELS = {
    'arm64-v8a': '主流 64 位安卓电视 / 盒子 / 平板 / 车机',
    'armeabi-v7a': '32 位系统电视与老旧机顶盒（如 TCL Q10K）',
    'universal': '全架构通用包（不确定时选它）',
    'x86_64': '64 位电脑模拟器 / x86_64 设备',
    'x86': '32 位 x86 模拟器 / 旧设备'
  };

  const ABI_ORDER = ['arm64-v8a', 'armeabi-v7a', 'universal', 'x86_64', 'x86'];

  let manifest = FALLBACK_MANIFEST;
  let selectedDevice = 'tv64';
  let selectedRoute = 'mirror';

  function formatMb(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '未知';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function toDirectGithubUrl(url) {
    if (!url) return 'https://github.com/kaosZL/ZL_Musicos/releases/latest';
    const marker = 'https://github.com/';
    const idx = url.indexOf(marker);
    return idx >= 0 ? url.slice(idx) : url;
  }

  function toMirrorUrl(url) {
    const direct = toDirectGithubUrl(url);
    return 'https://ghfast.top/' + direct;
  }

  function resolveAssetUrl(asset) {
    return selectedRoute === 'github' ? toDirectGithubUrl(asset.url) : toMirrorUrl(asset.url);
  }

  function swapImage(imgEl, src, alt) {
    if (!imgEl || imgEl.getAttribute('src') === src) return;
    imgEl.style.opacity = '0.35';
    const next = new Image();
    next.onload = () => {
      imgEl.src = src;
      imgEl.alt = alt;
      imgEl.style.opacity = '1';
    };
    next.onerror = () => {
      imgEl.src = src;
      imgEl.alt = alt;
      imgEl.style.opacity = '1';
    };
    next.src = src;
  }

  function bindTabs(selector, attr, onSelect) {
    const tabs = Array.from(document.querySelectorAll(selector));
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const value = tab.getAttribute(attr);
        if (!value) return;
        tabs.forEach((item) => {
          const active = item === tab;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-selected', String(active));
        });
        onSelect(value);
      });
    });
  }

  function renderDownload() {
    const preset = DEVICE_PRESETS[selectedDevice] || DEVICE_PRESETS.tv64;
    const assets = Array.isArray(manifest.assets) ? manifest.assets : FALLBACK_MANIFEST.assets;
    const asset = assets.find((a) => a.abi === preset.abi) || assets[0];
    if (!asset) return;

    const tag = manifest.tagName || ('v' + manifest.version);
    document.getElementById('dlHeading').textContent = preset.heading;
    document.getElementById('dlDesc').textContent = preset.desc;
    document.getElementById('dlVersion').textContent = tag;
    document.getElementById('dlSize').textContent = formatMb(asset.size);
    document.getElementById('dlFilename').textContent = asset.name;

    const dlBtn = document.getElementById('dlButton');
    dlBtn.href = resolveAssetUrl(asset);

    const routeHint = document.getElementById('dlRouteHint');
    routeHint.textContent = selectedRoute === 'github'
      ? '当前走 GitHub 官方直连；若国内下载较慢，可切换为国内加速镜像。'
      : '当前走 ghfast.top 镜像；如下载慢或失效，可切换为 GitHub 官方直连。';

    document.getElementById('changelogVersion').textContent = tag;
    document.getElementById('changelogBody').textContent = (manifest.body || '').trim();
    const relLink = document.getElementById('releasePageLink');
    if (manifest.releaseUrl) relLink.href = manifest.releaseUrl;

    const tbody = document.getElementById('assetTableBody');
    tbody.innerHTML = '';
    const ordered = ABI_ORDER
      .map((abi) => assets.find((a) => a.abi === abi))
      .filter(Boolean);
    assets.forEach((a) => {
      if (!ordered.includes(a)) ordered.push(a);
    });

    ordered.forEach((item) => {
      const tr = document.createElement('tr');

      const tdAbi = document.createElement('td');
      const code = document.createElement('code');
      code.textContent = item.abi;
      tdAbi.appendChild(code);

      const tdDesc = document.createElement('td');
      tdDesc.textContent = ABI_LABELS[item.abi] || item.name;

      const tdSize = document.createElement('td');
      tdSize.textContent = formatMb(item.size);

      const tdLink = document.createElement('td');
      const link = document.createElement('a');
      link.href = resolveAssetUrl(item);
      link.rel = 'noopener noreferrer';
      link.textContent = '下载';
      tdLink.appendChild(link);

      tr.append(tdAbi, tdDesc, tdSize, tdLink);
      tbody.appendChild(tr);
    });
  }

  function compareVersions(a, b) {
    const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
    return 0;
  }

  async function refreshManifest() {
    for (const url of MANIFEST_URLS) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 4500) : null;
      try {
        const res = await fetch(url, {
          cache: 'no-cache',
          signal: controller ? controller.signal : undefined
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (data && data.version && Array.isArray(data.assets) && data.assets.length > 0) {
          if (compareVersions(data.version, manifest.version) >= 0) {
            manifest = data;
            renderDownload();
            if (compareVersions(data.version, FALLBACK_MANIFEST.version) > 0) return;
          }
        }
      } catch (_err) {
        // Fallback to next source or embedded manifest
      } finally {
        if (timer !== null) window.clearTimeout(timer);
      }
    }
  }

  function initHeaderScroll() {
    const header = document.getElementById('siteHeader');
    if (!header) return;
    const sync = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 18);
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
  }

  function initCopyRepo() {
    const btn = document.getElementById('copyRepoBtn');
    const feedback = document.getElementById('copyFeedback');
    if (!btn || !feedback) return;
    btn.addEventListener('click', async () => {
      const repoUrl = 'https://github.com/kaosZL/ZL_Musicos';
      try {
        await navigator.clipboard.writeText(repoUrl);
        feedback.textContent = '已复制仓库地址';
      } catch (_err) {
        feedback.textContent = '请手动复制：' + repoUrl;
      }
      window.setTimeout(() => {
        feedback.textContent = '';
      }, 2600);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initHeaderScroll();
    initCopyRepo();

    const heroImg = document.getElementById('heroTvImage');
    const heroPhone = document.getElementById('heroPhoneFrame');
    const heroCaption = document.getElementById('heroCaption');
    bindTabs('[data-stage]', 'data-stage', (key) => {
      const view = STAGE_VIEWS[key];
      if (!view) return;
      swapImage(heroImg, view.src, view.alt);
      if (heroPhone) heroPhone.classList.toggle('is-hidden', !view.showPhone);
      if (heroCaption) heroCaption.textContent = view.caption;
    });

    const phoneImg = document.getElementById('phoneShowcaseImage');
    bindTabs('[data-phone]', 'data-phone', (key) => {
      const view = PHONE_VIEWS[key];
      if (view) swapImage(phoneImg, view.src, view.alt);
    });

    const featureTvImg = document.getElementById('featureTvImage');
    bindTabs('[data-tv]', 'data-tv', (key) => {
      const view = FEATURE_TV_VIEWS[key];
      if (view) swapImage(featureTvImg, view.src, view.alt);
    });

    bindTabs('[data-device]', 'data-device', (key) => {
      selectedDevice = key;
      renderDownload();
    });

    bindTabs('[data-route]', 'data-route', (key) => {
      selectedRoute = key;
      renderDownload();
    });

    renderDownload();
    refreshManifest();
  });
})();
