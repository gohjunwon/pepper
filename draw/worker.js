// 새로 담은 옷도 실제 사진처럼 그리는 작업 스레드. 공개 모델을 이 컴퓨터에 한 번 내려받아, 이 컴퓨터의 그래픽카드로 그림
// 밖으로 나가는 접속은 모델 파일을 받는 것(Hugging Face)뿐이고, 사진은 어디에도 보내지 않음
const real = self.fetch.bind(self), here = (u) => new URL(u, import.meta.url).href
self.fetch = (u, o) => (new URL(String(u?.url ?? u), location.href).origin === location.origin ? real(u, o) : Promise.reject(new TypeError('blocked')))
import { able, arrange, Klein } from './klein.js'
import { Vae } from './vae.js'
import { check } from './check.js'

const say = (m, t = []) => self.postMessage(m, t), D = 3072, GH = 54, GW = 22, wait = (ms) => new Promise((r) => setTimeout(r, ms))
const own = async (p, f = 'json') => { const r = await fetch(here(p)); if (!r.ok) throw new Error('그리기 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'); return r[f]() }
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16), sha = async (b) => hex(await crypto.subtle.digest('SHA-256', b))
const files = () => (files.p ??= own('files.json').catch((e) => { files.p = null; throw e }))

// ── 모델 보관 ── 브라우저가 이 사이트에만 내주는 자리(OPFS)에 조각마다 따로 적음. 받다가 끊겨도 받은 조각은 남음
const NAME = 'ibeobom-draw', root = async (make = true) => (await navigator.storage.getDirectory()).getDirectoryHandle(NAME, { create: make })
async function size(dir, n) { try { return (await (await dir.getFileHandle(n)).getFile()).size } catch { return 0 } }
async function put(dir, n, parts) { const f = await dir.getFileHandle(n + '.part', { create: true }), a = await f.createSyncAccessHandle(); try { a.truncate(0); let o = 0; for (const p of parts) o += a.write(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), { at: o }); a.flush() } finally { a.close() } await f.move(n) }
const load = async (dir, n) => (await (await dir.getFileHandle(n)).getFile()).arrayBuffer()
const bytes = ([, O, I]) => (O * I / 32) * 18
/** 이미 받은 만큼과 전체 */
async function have() { const F = await files(), all = F.t.reduce((s, t) => s + bytes(t), 0) + F.vae.size; let dir; try { dir = await root(false) } catch { return { got: 0, all } } let got = 0; for (const t of F.t) if ((await size(dir, t[0])) === bytes(t)) got += bytes(t); if (await size(dir, 'vae.bin')) got += F.vae.size; return { got, all, ready: got === all } }
/** 시험하며 먼저 받아 둔 조각이 있으면 다시 받지 않고 옮겨 씀 */
async function adopt() { const r = await navigator.storage.getDirectory(); let old; try { old = await r.getDirectoryHandle('klein') } catch { return } try { const F = await files(), d = await root(); for (const t of F.t) if ((await size(old, t[0])) === bytes(t) && (await size(d, t[0])) !== bytes(t) && (await sha(await load(old, t[0]))) === t[4]) await (await old.getFileHandle(t[0])).move(d, t[0]) } catch (e) { console.warn(e) } await r.removeEntry('klein', { recursive: true }).catch(() => {}) }
async function pull(url, range, n, tell, stop) {
  for (let k = 0; ; k++) { let got = 0; try {
    const r = await real(url, { headers: range ? { Range: range } : {}, signal: stop, referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!(range ? r.status === 206 : r.ok)) throw new Error('HTTP ' + r.status)
    const o = new Uint8Array(n), rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; if (got + value.length > n) throw new Error('size'); o.set(value, got); got += value.length; tell(value.length) } if (got !== n) throw new Error('size'); return o.buffer
  } catch (e) { tell(-got); if (stop.aborted) throw new DOMException('', 'AbortError'); if (k > 5) throw new Error('모델을 내려받다가 끊겼습니다. 다시 누르면 이어서 받습니다.'); await wait(1500 * 2 ** k) } }
}
async function fetchAll(stop) {
  const F = await files(), h = await have(); if (h.ready) return; await navigator.storage.persist?.().catch(() => {}); const e = await navigator.storage.estimate(); if (e.quota - e.usage < h.all - h.got + 3e8) throw new Error('이 컴퓨터에 남은 저장 공간이 모자랍니다. 3GB 이상 비워 주세요.')
  const dir = await root(); let got = h.got, t0 = 0; const tell = (n) => { got += n; const t = performance.now(); if (t - t0 > 250) { t0 = t; say({ get: [got, h.all] }) } }, L = [...F.t, 'vae'], work = async () => { for (let t; (t = L.shift());) { if (stop.aborted) throw new DOMException('', 'AbortError')
    if (t === 'vae') { if (!(await size(dir, 'vae.bin'))) await half(dir, await pull(F.vae.url, null, F.vae.size, tell, stop), F.vae) ; continue }
    const [n, O, I, at, mark] = t; if ((await size(dir, n)) === bytes(t)) continue
    for (let k = 0; ; k++) { const b = await pull(F.url, `bytes=${at}-${at + bytes(t) - 1}`, bytes(t), tell, stop), { E, W } = arrange(b, 0, O, I), j = new Uint8Array(E.byteLength + W.byteLength); j.set(new Uint8Array(E.buffer)); j.set(new Uint8Array(W.buffer), E.byteLength); if ((await sha(j)) === mark) { await put(dir, n, [j]); break } tell(-bytes(t)); if (k > 1) throw new Error('받은 모델 파일이 올바르지 않습니다. 잠시 뒤 다시 해 주세요.') } } }
  await Promise.all([work(), work(), work()]); say({ get: [h.all, h.all] })
}
/** 압축기는 16비트로 줄여 보관 */
async function half(dir, b, F) { if ((await sha(b)) !== F.sha) throw new Error('받은 모델 파일이 올바르지 않습니다. 잠시 뒤 다시 해 주세요.'); const n = Number(new DataView(b).getBigUint64(0, true)), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), ix = {}, P = []; let o = 0; for (const [k, t] of Object.entries(h)) { if (!/^(encoder|decoder|quant|post_quant)/.test(k)) continue; const [s, e] = t.data_offsets, a = new Float16Array(new Float32Array(b.slice(8 + n + s, 8 + n + e))); ix[k] = [t.shape, o, a.length]; o += a.length; P.push(a) } await put(dir, 'vae.json', [new TextEncoder().encode(JSON.stringify(ix))]); await put(dir, 'vae.bin', P) }

// ── 그리기 ──
let net = null, vae = null, base = null, idle = 0
function close() { clearTimeout(idle); net?.close(); net = vae = null }
async function open(tell, stop) {
  if (net && !net.dead && !net.bad) return; close(); const a = await able(); if (!a.ok) throw new Error(a.why); const dir = await root(), F = await files()
  if (!base) { const [ix, b] = await Promise.all([own('base.json'), own('base.bin', 'arrayBuffer')]); base = { sigmas: ix.sigmas }; for (const [k, [o, n]] of Object.entries(ix.t)) base[k] = new Float32Array(b, o, n) }
  const k = await Klein.open(a); try { k.fixed(Object.fromEntries(Object.entries(base).filter(([n]) => /^(xe|fl|[ds]\d+\.)/.test(n)))); let i = 0, at = 0
    for (const [n, O, I] of F.t) { if (stop.aborted) throw new DOMException('', 'AbortError'); const b = await load(dir, n), e = (O * I / 32) * 2; k.weight(n, O, I, new Uint8Array(b, 0, e), new Uint8Array(b, e)); if (k.bytes - at > 2e8) { at = k.bytes; await k.dev.queue.onSubmittedWorkDone(); if (k.bad || k.dead) throw new Error(k.bad ?? k.dead) } tell(++i / F.t.length) }
    const ix = JSON.parse(new TextDecoder().decode(await load(dir, 'vae.json'))), b = await load(dir, 'vae.bin'); vae = await Vae.open(k, Object.keys(ix), (n) => ({ s: ix[n][0], d: new Float16Array(b, ix[n][1] * 2, ix[n][2]) })); await k.dev.queue.onSubmittedWorkDone(); net = k } catch (e) { k.close(); vae = null; throw e }
}
/** 옷 사진을 넓이 384×384쯤, 가로·세로 16의 배수로. 비치는 곳은 흰색 */
async function tile(blob) { const b = await createImageBitmap(blob), k = Math.sqrt((384 * 384) / (b.width * b.height)), w = Math.min(640, Math.max(160, Math.round(b.width * k / 16) * 16)), h = Math.min(640, Math.max(160, Math.round(b.height * k / 16) * 16)), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, w, h); b.close(); return x.getImageData(0, 0, w, h) }
/** 미리 계산해 둔 글 조건을 이어 붙임 */
async function words(key) { const [T, pre] = await Promise.all([(words.ix ??= own('text.json')), (words.pre ??= own('text/pre.bin', 'arrayBuffer'))]), f = key.split('_').slice(0, 2).join('_'), b = await own(`text/${f}.bin`, 'arrayBuffer'), [o, n] = T.k[key], P = new Float16Array(pre), O = new Float32Array(P.length + n * D); O.set(P); const s = new Float32Array(b.slice(o, o + n * 96)), q = new Int8Array(b, o + n * 96, n * D); for (let i = 0, p = P.length; i < n * 24; i++) for (let j = 0; j < 128; j++) O[p++] = q[i * 128 + j] * s[i]; return O }
function noise(n, seed) { let a = seed >>> 0; const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32 }, o = new Float32Array(n); for (let i = 0; i < n; i += 2) { const m = Math.sqrt(-2 * Math.log(r() || 1e-9)), t = 2 * Math.PI * r(); o[i] = m * Math.cos(t); o[i + 1] = m * Math.sin(t) } return o }
async function draw({ who, key, blobs, seed = 7 }, stop) {
  const t0 = performance.now(), cost = [net ? 0 : 14, blobs.length * 4, 38 + blobs.length * 5, 14, 14, 14, 10], sum = cost.reduce((a, b) => a + b), marks = []; let k = 0
  const at = (f) => { const d = cost.slice(0, k).reduce((a, b) => a + b, 0) + cost[k] * f, t = (performance.now() - t0) / 1000, p = d / sum; say({ at: p, left: Math.max(1, Math.round(p > 0.12 ? t / p - t : sum - d)), part: k }) }, next = () => { marks.push(Math.round(performance.now() - t0)); k++; at(0) }
  at(0); const text = words(key), body = own(`body/${who}.bin`, 'arrayBuffer'); await open(at, stop); next()
  const un = (z, f) => z.map((v, i) => f(v, base.mean[i & 127], base.std[i & 127])), R = [Float32Array.from(new Float16Array(await body))], S = [{ h: GH, w: GW }]; vae.stop = stop
  for (let i = 0; i < blobs.length; i++) { const im = await tile(blobs[i]); R.push(un(await vae.encode(im), (v, m, s) => (v - m) / s)); S.push({ h: im.height / 16, w: im.width / 16 }); at((i + 1) / blobs.length) } vae.trim(); next()
  const refs = new Float32Array(R.reduce((s, r) => s + r.length, 0)); let p = 0; for (const r of R) { refs.set(r, p); p += r.length } const txt = await text
  await net.plan({ gh: GH, gw: GW, txt: txt.length / D, refs: S, causal: false, refMod: [false, false] }); let x = noise(GH * GW * 128, seed)
  for (let i = 0; i < 4; i++) { const mod = new Float32Array(34 * D); mod.set(base['mod' + i]); const d = await net.step({ x, mod, refs, txt, first: i === 0, tell: at, stop }), w = base.sigmas[i + 1] - base.sigmas[i]; for (let j = 0; j < x.length; j++) x[j] += w * d[j]; next() }
  net.rest(); const im = await vae.decode(un(x, (v, m, s) => v * s + m), GW, GH); vae.trim(); if (net.bad) throw new Error(net.bad); marks.push(Math.round(performance.now() - t0)); const c = new OffscreenCanvas(im.width, im.height); c.getContext('2d').putImageData(im, 0, 0); return { blob: await c.convertToBlob({ type: 'image/png' }), marks }
}

let tested = null
/** 작은 문제로 계산을 확인. 이 그래픽카드에서 한 번만 함 */
async function tryOut(a) { if (net) return { ok: true }; let k; try { k = await Klein.open(a); const r = await check(k, await Vae.open(k, [], null)); if (k.bad) throw new Error(k.bad); console.info('[입어봄] 그래픽카드 확인', a.SG, JSON.stringify(r)); return r } catch (e) { console.error(e); return { ok: false } } finally { k?.close() } }
let job = null
const ops = {
  able: async () => { const a = await able(); if (!a.ok) return { ok: false, why: a.why }; tested ??= await tryOut(a); if (tested.ok) await adopt(); return tested.ok ? { ok: true, ...(await have()) } : { ok: false, why: '이 그래픽카드에서는 그리기 계산이 바르게 되지 않습니다.' } },
  get: (_, s) => fetchAll(s), draw: (a, s) => draw(a, s), wipe: async () => { close(); await (await navigator.storage.getDirectory()).removeEntry(NAME, { recursive: true }).catch(() => {}) }, free: async () => close(),
}
let q = Promise.resolve()
self.onmessage = ({ data: { id, op, args } }) => { if (op === 'stop') return job?.abort(); clearTimeout(idle)
  q = q.then(async () => { job = new AbortController(); try { say({ id, ok: await ops[op](args ?? {}, job.signal) }) } catch (e) { const gone = e?.name === 'AbortError'; if (gone) vae?.trim(); else { console.error(e); close() } say({ id, err: gone ? 'stop' : /memory|메모리|lost|device/i.test(String(e?.message)) ? '그래픽 메모리가 모자라 그리지 못했습니다. 다른 프로그램을 닫고 다시 해 주세요.' : String(e?.message ?? e) }) } finally { job = null; idle = setTimeout(close, 150000) } }) } // 2분 30초 쉬면 메모리를 비움
