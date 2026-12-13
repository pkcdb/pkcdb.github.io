// 프레로마 초등부 감싸는 페이지 — 작은 서비스워커
// 껍데기 파일(이 폴더의 index.html·manifest·아이콘·교회 그림)만 캐시한다.
// 앱 자체(script.google.com·googleusercontent.com)와 다른 출처 요청은 손대지 않고 그대로 통과시킨다.
// 껍데기를 고치면 아래 판 이름의 숫자를 올린다 → 옛 캐시는 지워진다.

const PREFIX = 'pleroma-shell-';
const VERSION = PREFIX + 'v8';   // v8: 녹음 창에 폰 녹음 파일 올리기 안내(12-13 밤) · v7: 회의 녹음 떠 있는 창·끊김 알림(12-13) · v6: 카톡 미리보기 og(12-12) · v5: 홈 화면에 놓아 두기 home.js(12-12) · v4: 카카오 로그인 kakao.js(12-10)
const SHELL = [
  './',
  './index.html',
  './kakao.js',
  './home.js',
  './manifest.webmanifest',
  './church-360.webp',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png'
];
const SHELL_URLS = new Set(SHELL.map((p) => new URL(p, self.registration.scope).href));
const PASS_HOSTS = /(^|\.)(google\.com|googleusercontent\.com|gstatic\.com|googleapis\.com)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 구글 쪽·다른 출처는 절대 캐시하지 않고 그냥 통과
  if (PASS_HOSTS.test(url.hostname)) return;
  if (url.origin !== self.location.origin) return;

  const key = url.origin + url.pathname;

  // 첫 화면(index.html): 인터넷 먼저, 끊겼을 때만 캐시
  if (req.mode === 'navigate') {
    if (!SHELL_URLS.has(key)) return;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 나머지 껍데기 파일: 캐시 먼저, 없으면 인터넷
  if (!SHELL_URLS.has(key)) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req))
  );
});
