// ============================================================
// Service Worker - スマートスケジュール
// 戦略: Cache First（オフライン対応）+ Network Fallback
// ============================================================

const CACHE_NAME  = 'smart-schedule-v1';

// キャッシュ対象（アプリシェル）
const SHELL_ASSETS = [
    './',
    './index.html',
    './manifest.json',
];

// ── Install：アプリシェルを事前キャッシュ ──────────────────
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL_ASSETS))
    );
    // 旧バージョンを待たず即座にアクティブ化
    self.skipWaiting();
});

// ── Message：更新バナーからのSKIP_WAITINGを受信 ───────────
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// ── Activate：古いキャッシュを削除 ────────────────────────
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys
                    .filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            )
        )
    );
    // 開いている全タブを即座に制御下に置く
    self.clients.claim();
});

// ── Fetch：Cache First → Network Fallback ─────────────────
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Gemini APIへのリクエストはキャッシュしない（常にネットワーク）
    if (url.hostname.includes('googleapis.com')) {
        event.respondWith(fetch(event.request));
        return;
    }

    event.respondWith(
        caches.match(event.request).then(cached => {
            if (cached) return cached;

            // キャッシュになければネットワーク取得してキャッシュに追加
            return fetch(event.request).then(response => {
                // 正常レスポンスのみキャッシュ（opaque/エラーは除外）
                if (
                    !response ||
                    response.status !== 200 ||
                    response.type === 'opaque'
                ) {
                    return response;
                }

                const cloned = response.clone();
                caches.open(CACHE_NAME).then(cache => {
                    cache.put(event.request, cloned);
                });
                return response;
            }).catch(() => {
                // ネットワーク不可 & キャッシュなし → index.htmlで代替
                return caches.match('./index.html');
            });
        })
    );
});
