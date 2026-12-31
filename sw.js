// 오프라인 캐시: 새 버전을 배포하면 VERSION을 올린다.
const VERSION = 'ct-20261229085707';
const ASSETS = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'assets/pieces.svg',
  'js/main.js', 'js/board.js', 'js/engine.js', 'js/lichess.js', 'js/hub.js', 'js/lichess-endpoints.js', 'js/art.js', 'js/lessons.js', 'js/lessons-more.js', 'js/home.js', 'js/puzzle-bank.js', 'js/puzzles-data.js', 'js/openings-data.js', 'js/lessons-more2.js', 'js/lessons-more3.js', 'js/lessons-practice.js', 'js/lessons-encyclopedia.js', 'js/lessons-structures.js', 'js/lessons-practice2.js', 'js/lessons-strategy3.js', 'js/lessons-openings.js', 'js/lessons-patterns.js', 'js/report.js', 'js/info.js', 'js/facts.js', 'js/coach.js', 'js/opponent.js',
  'js/speech.js', 'js/store.js', 'js/i18n.js', 'js/i18n/ko.js', 'js/i18n/en.js', 'js/korean.js', 'js/lib/chess.js',
  'engine/stockfish-19-lite-single.js', 'engine/stockfish-19-lite-single.wasm',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'engine-v19').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 네트워크 우선(최신 버전), 실패하면 캐시(오프라인)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 엔진 파일(특히 약 100MB 강한 스톡피시)은 파일 이름이 버전이라 캐시 우선
  if (/\/engine\/.*\.(wasm|js)$/.test(new URL(e.request.url).pathname)) {
    e.respondWith(caches.open('engine-v19').then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
