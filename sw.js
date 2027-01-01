// 한 번 연 화면은 인터넷 없이도 열리게 저장하고, 여러 CPU 코어를 쓸 수 있게 보안 머리글을 붙임. 새 판이 있으면 새 판을 먼저 씀
const SHELL = 'ibeobom-shell-v1', LIB = 'ibeobom-lib-v1', KEEP = [SHELL, LIB, 'ibeobom-models-v1', 'ibeobom-cut-v1']
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('ibeobom-') && !KEEP.includes(k)) await caches.delete(k); await self.clients.claim() })()))
const isolate = (r) => { if (!r || r.type === 'opaque' || r.status === 0) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }) }
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL(self.registration.scope).pathname)) return
  if (u.pathname.includes('/models/')) return e.respondWith((async () => isolate(await caches.match(e.request.url) ?? await fetch(e.request)))()) // 저장은 작업 스레드가 함
  const lib = /\/vendor\//.test(u.pathname), key = e.request.mode === 'navigate' ? self.registration.scope : e.request.url
  e.respondWith((async () => { const c = await caches.open(lib ? LIB : SHELL), had = await c.match(key); if (lib && had) return isolate(had); try { const r = await fetch(e.request.mode === 'navigate' ? e.request.url : e.request, lib ? {} : { cache: 'no-cache' }); if (r.ok) c.put(key, r.clone()).catch(() => {}); return isolate(r) } catch (x) { if (had) return isolate(had); throw x } })())
})
