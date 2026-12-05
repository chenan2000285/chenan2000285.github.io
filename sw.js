/* =============================================================
   sw.js —— 点点星球的 Service Worker（PWA 可安装 / 断网可玩）

   设计原则：
   1. 只在同源、GET、游戏本体路径上工作；站内其它子项目（hub / mc /
      it-tools / excalidraw / games …）一律不拦截，免得把它们缓存搞坏。
   2. 页面导航和 JS/CSS 走 network-first：在线永远拿最新版（发版立刻生效），
      断网才回退缓存。这一点很重要——不能让人卡在旧版本上。
   3. 图片/字体走 cache-first：这类文件内容不常变，省流量。
   4. 音频不缓存（每首 2.5–5MB），只在播放时走网络。
   5. 任何异常都吞掉、回退到网络，绝不让游戏因为 SW 打不开。
   ============================================================= */
'use strict';

// 缓存名带版本号：发版时跟着 index.html 的 v= 一起改，激活时会清掉上一版残留
const CACHE = 'ddx-static-1.34.10';
const PRECACHE = [
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon.svg',
];

// 站内其它子项目：不拦截
const SKIP_PREFIX = ['/hub/', '/mc/', '/opusmc/', '/it-tools/', '/excalidraw/', '/games/', '/statement/'];

// 音频：不缓存
const AUDIO_RE = /\.(mp3|m4a|ogg|wav|aac|flac)$/i;
// 需要「永远要最新」的文件：页面本身、脚本、样式
const FRESH_RE = /\.(html|js|css)$/i;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        PRECACHE.map((u) =>
          cache.add(new Request(u, { cache: 'reload' })).catch(() => null)
        )
      )
    )
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => null)
  );
});

// network-first：在线拿最新，失败回退缓存
function freshFirst(req, fallbackKey) {
  return fetch(req)
    .then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(fallbackKey || req, copy)).catch(() => null);
      }
      return res;
    })
    .catch(() => caches.match(fallbackKey || req).then((hit) => hit || Response.error()));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // 跨域（Supabase / 音频 CDN 等）直接放行
  if (url.origin !== self.location.origin) return;
  // 其它子项目放行
  if (SKIP_PREFIX.some((p) => url.pathname.startsWith(p))) return;

  // 页面导航：network-first（回退用固定 key，避免 ?t= 之类的随机参数）
  if (req.mode === 'navigate') {
    e.respondWith(freshFirst(req, './index.html'));
    return;
  }

  // 脚本 / 样式：network-first，保证发版立刻生效
  if (FRESH_RE.test(url.pathname)) {
    e.respondWith(freshFirst(req));
    return;
  }

  // 音频：只用网络
  if (AUDIO_RE.test(url.pathname)) return;

  // 其它静态资源：cache-first，后台补新
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => null);
          }
          return res;
        })
        .catch(() => Response.error());
    })
  );
});
