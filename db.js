// 이 기기 안에만 저장(IndexedDB). 저장할 수 없는 환경이면 조용히 메모리로만 동작
const mem = new Map(); let D = null
const open = () => (D ??= new Promise((ok) => { try { const r = indexedDB.open('ibeobom', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null) } catch { ok(null) } }))
const run = async (mode, f) => { const d = await open(); if (!d) return undefined; return new Promise((ok) => { try { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ok(undefined) } catch { ok(undefined) } }) }
export const get = async (k) => (await run('readonly', (s) => s.get(k))) ?? mem.get(k)
export const set = async (k, v) => { mem.set(k, v); await run('readwrite', (s) => s.put(v, k)) }
export const del = async (k) => { mem.delete(k); await run('readwrite', (s) => s.delete(k)) }
