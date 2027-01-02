// 인식과 합성을 맡는 작업 스레드. 사진은 이 안에서만 처리되고, 이 스레드에서는 다른 서버로 나가는 접속을 모두 막음
const inside = (u) => { const x = new URL(String(u), location.href); return x.origin === location.origin || x.protocol === 'data:' || x.protocol === 'blob:' }
const realFetch = self.fetch.bind(self), realOpen = XMLHttpRequest.prototype.open
self.fetch = (u, o) => (inside(u instanceof Request ? u.url : u) ? realFetch(u, o) : Promise.reject(new TypeError('blocked')))
XMLHttpRequest.prototype.open = function (m, u, ...r) { if (!inside(u)) throw new TypeError('blocked'); return realOpen.call(this, m, u, ...r) }

import { FilesetResolver, PoseLandmarker } from '../vendor/mp/vision_bundle.mjs'
import * as ort from '../vendor/ort/ort.wasm.min.mjs'
import { readPerson, readyPerson } from './person.js'
import { readGarment } from './garment.js'
import { compose, studio } from './wear.js'
import { limbs } from './limb.js'
import { rig } from './rig.js'
import { behind } from './behind.js'
import { box, clamp, fill, guided, keepBig, lerp, lum, resizePlane, smooth } from './px.js'

const say = (m, t = []) => self.postMessage(m, t)
/** 내려받은 만큼을 화면에 알림 */
const loads = new Map(); let told = 0
function tell(name, a, b) { loads.set(name, [a, b]); const now = Date.now(); if (a < b && now - told < 120) return; told = now; let x = 0, y = 0; for (const [p, q] of loads.values()) { x += p; y += q } say({ load: { name, got: x, all: y } }); if (x >= y) loads.clear() }
async function read(r, name, size) {
  const all = +r.headers.get('content-length') || size; if (!r.body) return new Uint8Array(await r.arrayBuffer())
  const rd = r.body.getReader(), L = []; let n = 0; tell(name, 0, Math.max(all, 1)); for (;;) { const { done, value } = await rd.read(); if (done) break; L.push(value); n += value.length; tell(name, Math.min(n, all - 1), all) }
  const o = new Uint8Array(n); let k = 0; for (const c of L) { o.set(c, k); k += c.length } tell(name, all, all); return o
}
const SIZE = { 'pose.task': 9398198, 'clothes.onnx': 4384537, 'cutout.onnx': 44173029, 'cutout-f.onnx': 93023 }
async function model(name) {
  const url = new URL('../models/' + name, import.meta.url).href; let c = null, r
  try { c = await caches.open('ibeobom-models-v1'); r = await c.match(url) } catch { /* 저장 불가 */ }
  if (!r) { r = await realFetch(url); if (!r.ok) throw new Error('인식 도구를 내려받지 못했습니다.'); const b = await read(r, name, SIZE[name]); try { await c?.put(url, new Response(b, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(b.length) } })) } catch { /* 공간 부족 */ } return b }
  return new Uint8Array(await r.arrayBuffer())
}
let lm, sess, person = null, pv = 0 // pv: 몇 번째로 읽은 사람인지
const store = new Map() // 분석을 마친 옷
const CORES = navigator.hardwareConcurrency || 1, LIB = new URL('../vendor/', import.meta.url).href, wasm = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
let go; const begin = new Promise((k) => (go = k)) // 화면에서 시작하라고 할 때까지 기다림
const ready = begin.then(async () => {
  ort.env.wasm.wasmPaths = LIB + 'ort/'; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, CORES) : 1; ort.env.logLevel = 'error'
  const [fs, a, b] = await Promise.all([FilesetResolver.forVisionTasks(LIB + 'mp', true), model('pose.task'), model('clothes.onnx')])
  const one = async () => { self.ModuleFactory = (await import(fs.wasmLoaderPath)).default; lm = await PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetBuffer: a, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 }) }
  await Promise.all([one(), ort.InferenceSession.create(b, wasm).then((v) => (sess = v))])
  say({ ready: true })
}).catch((e) => { console.error(e); say({ error: '인식 도구를 준비하지 못했습니다. 인터넷 연결을 확인하고 새로 고침해 주세요.' }); throw e })
ready.catch(() => {})

// ── 짝 작업 스레드 ── 코어가 넉넉한 기기에서는 사진·입히기와 옷 오려내기·입체를 둘이 나눠 동시에 함
let mate = null, waiting = 0, urgent = 0
const SAB = self.crossOriginIsolated && typeof SharedArrayBuffer === 'function'
/** 큰 배열은 두 스레드가 같은 자리를 함께 보게 함(복사하지 않음) */
function share(o) { if (!SAB || !o || typeof o !== 'object') return o; if (ArrayBuffer.isView(o)) { if (o.byteLength < 65536 || o.buffer instanceof SharedArrayBuffer) return o; const c = new o.constructor(new SharedArrayBuffer(o.byteLength)); c.set(o); return c } if (Array.isArray(o)) return o; for (const k in o) if (k !== 'raw') o[k] = share(o[k]); return o }
function give(m) { if (!mate) return; try { mate.postMessage(m) } catch (e) { console.error(e) } }
function take({ data: m }) { if (m.person) { person = m.person; pv = m.pv } if (m.plate && m.pv === pv && person) Object.assign(person, { plate: m.plate, clean: m.clean, sewn: true }); if (m.g) store.set(m.id, m.g) }
/** 배경을 지운 사진인데 옷이 아니라 입은 사람이 통째로 있으면, 밝은 바탕에 얹어 보통의 착용 사진처럼 읽음 */
function model0(img) {
  const { w, h, d } = img; let e = 0, t = 0; for (let x = 0; x < w; x += 3) for (const y of [0, h - 1]) { t++; if (d[(y * w + x) * 4 + 3] < 20) e++ } for (let y = 0; y < h; y += 3) for (const x of [0, w - 1]) { t++; if (d[(y * w + x) * 4 + 3] < 20) e++ } if (e < t * 0.6) return
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#f4f4f3'; x.fillRect(0, 0, w, h); x.drawImage(img.c, 0, 0); const p = pose({ c, w, h }); if (!p || [0, 2, 5, 11, 12].some((k) => p[k].v < 0.9)) return
  let n = 0, s = 0; const R = Math.max(2, Math.round(Math.abs(p[2].x - p[5].x) * 0.25)); for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const X = Math.round(p[0].x + u), Y = Math.round(p[0].y + v); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = (Y * w + X) * 4; n++; if (d[j + 3] > 230 && d[j] > 60 && d[j] > d[j + 1] && d[j + 1] > d[j + 2] * 0.92 && d[j] - d[j + 2] > 14) s++ } // 코 자리에 살색이 있어야 사람
  if (s > n * 0.6) { img.c = c; img.d = x.getImageData(0, 0, w, h).data }
}
const until = async (f, ms = 8000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await new Promise((k) => setTimeout(k, 6)) }
const gate = new MessageChannel(), opens = []; gate.port1.onmessage = () => opens.shift()?.(); const breath = () => new Promise((k) => { opens.push(k); gate.port2.postMessage(0) })
const STOP = new Error('later')
const buffers = (v, out = []) => { if (ArrayBuffer.isView(v)) { if (v.buffer instanceof ArrayBuffer && !out.includes(v.buffer)) out.push(v.buffer) } else if (v && typeof v === 'object' && !(v instanceof Blob)) for (const x of Object.values(v)) buffers(x, out); return out }

async function toImg(blob, max, min = 0) {
  const b = await createImageBitmap(blob), L = Math.max(b.width, b.height), s = L < min ? min / L : Math.min(1, max / L), w = Math.max(2, Math.round(b.width * s)), h = Math.max(2, Math.round(b.height * s)), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, w, h); b.close(); return { w, h, d: x.getImageData(0, 0, w, h).data, c }
}
function pose(img, blank) {
  const c = new OffscreenCanvas(img.w, img.h), x = c.getContext('2d'); if (blank) { x.fillStyle = '#fff'; x.fillRect(0, 0, img.w, img.h) } x.drawImage(img.c, 0, 0)
  const r = lm.detect(x.getImageData(0, 0, img.w, img.h)), p = r.landmarks?.[0]
  return p ? p.map((q) => ({ x: q.x * img.w, y: q.y * img.h, v: q.visibility ?? 1, z: q.z })) : null
}
/** 찍은 사진을 바로 세우고 인물을 가운데에 알맞은 크기로 맞춤. 사진 밖으로 나간 자리는 둘레 색으로 흐리게 채움 */
const mid2 = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
function turned(img, q) { const s = q % 2, w = s ? img.h : img.w, h = s ? img.w : img.h, c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.translate(w / 2, h / 2); x.rotate(q * Math.PI / 2); x.drawImage(img.c, -img.w / 2, -img.h / 2); return { w, h, c, d: null } }
function align(img) {
  const up = (P) => { const s = mid2(P[11], P[12]), h = mid2(P[23], P[24]); return (h.y - s.y) / (Math.hypot(h.x - s.x, h.y - s.y) || 1) }, good = (P) => P && up(P) > 0.8 && P[0].y < mid2(P[23], P[24]).y
  let P = pose(img); if (!good(P)) for (const q of [1, 3, 2]) { const t = turned(img, q), p = pose(t); if (good(p)) { img = t; P = p; break } } // 눕거나 거꾸로 저장된 사진
  if (!P) return { img, P }
  const S = mid2(P[11], P[12]), Hp = mid2(P[23], P[24]), A = mid2(P[27], P[28]), T = Math.hypot(S.x - Hp.x, S.y - Hp.y); if (T < 20) return { img, P }
  const foot = Math.max(P[29].y, P[30].y, P[31].y, P[32].y), cut = foot > img.h * 0.992 || Math.min(P[27].v, P[28].v) < 0.2, low = cut ? Hp : A, a0 = Math.atan2(low.x - S.x, low.y - S.y), D = Math.PI / 180, tilt = Math.abs(a0) < 0.8 * D || Math.abs(a0) > 24 * D ? 0 : a0 * (cut ? 0.6 : 1) // 몸의 세로축이 선 정도
  const cs = Math.cos(tilt), sn = Math.sin(tilt), rot = (p) => ({ x: p.x * cs - p.y * sn, y: p.x * sn + p.y * cs }), Q = P.map(rot), xs = Q.map((p) => p.x), ys = Q.map((p) => p.y), q = mid2(Q[11], Q[12]), qh = mid2(Q[23], Q[24])
  const top = Math.min(...ys) - T * 0.34, bot = cut ? rot({ x: Hp.x, y: img.h }).y - Math.abs(sn) * T * 0.7 : Math.max(Q[29].y, Q[30].y, Q[31].y, Q[32].y) + T * 0.05, tall = bot - top, half = Math.max(tall * 0.29, Math.max(...xs) - (q.x + qh.x) / 2 + T * 0.3, (q.x + qh.x) / 2 - Math.min(...xs) + T * 0.3)
  const Hh = tall / (cut ? 0.945 : 0.9), y0 = top - Hh * (cut ? 0.055 : 0.045), Ww = Math.min(Hh * 0.95, Math.max(Hh * 0.64, half * 2)), cx = (q.x + qh.x) / 2, h = 1040, k = h / Hh, w = Math.round(Ww * k / 2) * 2
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.setTransform(k * cs, k * sn, -k * sn, k * cs, (-(cx - Ww / 2)) * k, -y0 * k)
  const tw = Math.max(6, Math.round(img.w / 60)), th = Math.max(6, Math.round(img.h / 60)), t1 = new OffscreenCanvas(tw * 4, th * 4), t2 = new OffscreenCanvas(tw, th); { const a = t1.getContext('2d'), b = t2.getContext('2d'); a.imageSmoothingQuality = b.imageSmoothingQuality = 'high'; a.drawImage(img.c, 0, 0, tw * 4, th * 4); b.drawImage(t1, 0, 0, tw, th) }
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { if (!u && !v) continue; x.save(); x.translate(u < 0 ? 0 : u ? img.w * 2 : 0, v < 0 ? 0 : v ? img.h * 2 : 0); x.scale(u ? -1 : 1, v ? -1 : 1); x.drawImage(t2, 0, 0, img.w, img.h); x.restore() } x.drawImage(img.c, 0, 0)
  const o = { w, h, c, d: x.getImageData(0, 0, w, h).data }, P2 = pose(o), back = P.map((p) => { const r = rot(p); return { x: (r.x - cx + Ww / 2) * k, y: (r.y - y0) * k, v: p.v, z: p.z } })
  const same = good(P2) && [0, 11, 12, 23, 24].every((i) => Math.hypot(P2[i].x - back[i].x, P2[i].y - back[i].y) < T * k * 0.3) // 다시 찾은 사람이 옆 사람이면 처음 찾은 자리를 씀
  return { img: o, P: same ? P2 : back, tilt: tilt / D, map: tilt ? null : { x: cx - Ww / 2, y: y0, k } } // map: 바로 세운 그림에서 처음 사진의 자리를 찾는 값
}
async function parse(img, [bx, by, bw, bh]) {
  const S = 512, c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.imageSmoothingQuality = 'high'
  x.drawImage(img.c, bx, by, bw, bh, 0, 0, S, S); const d = x.getImageData(0, 0, S, S).data, f = new Float32Array(3 * S * S), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225]
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) f[k * S * S + i] = (d[i * 4 + k] / 255 - M[k]) / D[k]
  const r = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S]) }), t = r[sess.outputNames[0]], [, C, H, W] = t.dims, o = new Float32Array(t.data), n = W * H
  for (let i = 0; i < n; i++) { let m = -1e9, s = 0; for (let c = 0; c < C; c++) m = Math.max(m, o[c * n + i]); for (let c = 0; c < C; c++) s += o[c * n + i] = Math.exp(o[c * n + i] - m); for (let c = 0; c < C; c++) o[c * n + i] /= s }
  return [o, W, H]
}

// ── 상품 사진에서 앞에 있는 물체만 오려 냄 ── 결과는 작게 적어 두었다가 같은 사진이면 다시 씀
let cpuCut = null, gpuCut = null, trust = false, last = null
/** 상품 사진에서 본 소매 길이: 양쪽이 비슷하게 재어졌을 때만 믿음 */
function armLen(g) { if (!['top', 'dress'].includes(g.slot) || !g.slA || !g.slB || !g.tipA) return null; const L = (s, t) => s.pts.slice(1).reduce((a, q) => [a[0] + Math.hypot(q.x - a[1].x, q.y - a[1].y), q], [0, t])[0], a = L(g.slA, g.tipA), b = L(g.slB, g.tipB), r = (a + b) / 2 / Math.max(1, Math.abs(g.tipB.x - g.tipA.x)); return Math.min(a, b) < Math.max(a, b) * 0.92 ? null : r > 1.25 && r < 2.6 ? 'long' : r > 0.3 && r < 0.95 ? 'short' : null }
const cutCpu = () => (cpuCut ??= model('cutout.onnx').then((b) => ort.InferenceSession.create(b, wasm)).catch((e) => { cpuCut = null; throw e }))
/** 그래픽카드용: 무게값은 이미 받은 cutout.onnx를 그대로 쓰고, 계산 순서만 소수 계산으로 적은 작은 파일(cutout-f)을 더함 */
const cutGpu = () => (gpuCut ??= (async () => {
  const a = await navigator.gpu?.requestAdapter(); if (!a || a.isFallbackAdapter || a.info?.isFallbackAdapter || /swiftshader|llvmpipe|software/i.test([a.info?.architecture, a.info?.description].join())) return null // 그래픽카드 흉내만 내는 것은 더 느림
  const o = await import('../vendor/ort/ort.webgpu.min.mjs'); o.env.wasm.wasmPaths = LIB + 'ort/'; o.env.logLevel = 'error'; const [b, f] = await Promise.all([model('cutout.onnx'), model('cutout-f.onnx')])
  return { o, s: await o.InferenceSession.create(f, { executionProviders: ['webgpu'], externalData: [{ path: 'cutout.onnx', data: b }] }) }
})().catch((e) => { console.warn('그래픽카드를 쓸 수 없어 CPU로 처리합니다', e); return null }))
const inferGpu = async (k, x, ms = 15000) => { let stuck; const t = new k.o.Tensor('float32', x, [1, 3, 320, 320]); try { const r = await Promise.race([k.s.run({ [k.s.inputNames[0]]: t }), new Promise((_, no) => { stuck = setTimeout(() => no(new Error('그래픽카드가 응답하지 않습니다')), ms) })]); return new Float32Array(r[k.s.outputNames[0]].data) } finally { clearTimeout(stuck) } }
const sane = (a) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < a.length; i += 7) { const v = a[i]; if (v !== v) return false; if (v < lo) lo = v; if (v > hi) hi = v } return lo > -0.01 && hi < 1.01 && hi - lo > 0.05 }
async function infer(x) {
  if (trust) { const k = await cutGpu(); if (k) try { const r = await inferGpu(k, x); if (sane(r)) return r } catch (e) { console.warn(e) } trust = false; say({ gpu: 'no' }) }
  const s = await cutCpu(), t = performance.now(), r = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 320, 320]) }))[s.outputNames[0]].data; last = { x, y: new Float32Array(r), ms: performance.now() - t }; return last.y
}
const CUTS = 'ibeobom-cut-v1', hash = async (d) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', d))].map((v) => v.toString(16).padStart(2, '0')).join('')
async function cutout(img) {
  const S = 320, c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.drawImage(img.c, 0, 0, S, S)
  const d = x.getImageData(0, 0, S, S).data; let box = null, key = null, m = null; try { key = new URL('../cut/' + await hash(d), import.meta.url).href; box = await caches.open(CUTS); const r = await box.match(key); if (r) m = new Uint8Array(await r.arrayBuffer()) } catch { /* 저장 불가 */ }
  if (m?.length !== S * S) {
    const f = new Float32Array(3 * S * S), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225]; let mx = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > mx) mx = d[i]
    for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) f[k * S * S + i] = (d[i * 4 + k] / mx - M[k]) / D[k]
    const r = await infer(f); let lo = 1e9, hi = -1e9; for (let i = 0; i < S * S; i++) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]) } m = new Uint8Array(S * S); for (let i = 0; i < m.length; i++) m[i] = Math.round((r[i] - lo) / (hi - lo || 1) * 255)
    if (box) try { await box.put(key, new Response(m)); const K = await box.keys(); for (let i = 0; i < K.length - 240; i++) await box.delete(K[i]) } catch { /* 공간 부족 */ }
  }
  const o = new Float32Array(S * S); for (let i = 0; i < o.length; i++) o[i] = m[i] / 255; return resizePlane(o, S, S, img.w, img.h)
}

/** 왼쪽·오른쪽이 뒤바뀐 자세(뒤집은 뒷모습)를 앞모습의 순서로 맞춤 */
const facing = (P) => { if (P[11].x >= P[12].x) return P; const o = P.slice(); for (const [a, b] of [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], ...Array.from({ length: 11 }, (_, k) => [11 + k * 2, 12 + k * 2])]) { o[a] = P[b]; o[b] = P[a] } return o }

const ops = {
  async person({ blob, cm }) {
    await ready; const raw = await toImg(blob, 1900, 1000), { img, P, tilt, map } = align(raw); if (!P) throw new Error('사진에서 사람을 찾지 못했습니다. 정면으로 서 있는 전신 사진을 올려 주세요.')
    const xs = P.map((q) => q.x), ys = P.map((q) => q.y), T = Math.abs((P[23].y + P[24].y - P[11].y - P[12].y) / 2)
    if (T < 40) throw new Error('사람이 너무 작거나 앉아 있는 사진입니다. 서 있는 전신 사진을 올려 주세요.')
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - T * 0.35)), x1 = Math.min(img.w, Math.ceil(Math.max(...xs) + T * 0.35)), y0 = Math.max(0, Math.floor(Math.min(...ys) - T * 0.55)), y1 = Math.min(img.h, Math.ceil(Math.max(...ys) + T * 0.25)), bx = [x0, y0, x1 - x0, y1 - y0]
    const [o, pw, ph] = await parse(img, bx)
    meet(readyPerson(readPerson(img, P, o, pw, ph, bx, cm)), { img, P, o, pw, ph, bx })
    const p = person; return { pv, w: p.w, h: p.h, tilt, map: map && { ...map, h: raw.h }, photo: await img.c.convertToBlob({ type: 'image/jpeg', quality: 0.93 }), warn: p.warn, full: p.full, top: p.top / p.h, heel: p.heel / p.h, px: p.px, cm, shoulder: p.shW / p.px + 5, tone: p.tone, wears: Object.fromEntries(['top', 'bottom', 'dress', 'shoes', 'hat', 'glasses'].map((k) => { let s = 0; for (let i = 0; i < p.m[k].length; i += 5) s += p.m[k][i]; return [k, s * 5 / p.m[k].length > (k === 'glasses' ? 0.0004 : 0.002)] })) }
  },
  async height({ cm }) { if (!person) return null; const r = person.raw; if (!r) return null; meet(readyPerson(readPerson(r.img, r.P, r.o, r.pw, r.ph, r.bx, cm)), r); return { pv, px: person.px, top: person.top / person.h, heel: person.heel / person.h, cm } },
  /** 상품 사진이 앞인지 뒤인지: 얼굴과 어깨의 좌우로 가름 */
  async face({ blob }) {
    await ready; const img = await toImg(blob, 520), P = pose(img, true), [o, pw, ph] = await parse(img, [0, 0, img.w, img.h]), n = pw * ph, A = (...c) => { let s = 0; for (const k of c) for (let i = 0; i < n; i++) s += o[k * n + i]; return s / n }, face = A(11), hair = A(2), skin = face + A(12, 13, 14, 15), T = P ? Math.abs(P[23].y + P[24].y - P[11].y - P[12].y) / 2 || 1 : 1, dx = P ? (P[11].x - P[12].x) / T : 0
    const on = !!P && Math.min(P[11].v, P[12].v) > 0.5 && skin + hair > 0.006; return { view: !on ? 'flat' : Math.abs(dx) < 0.3 ? 'side' : dx < 0 && face < 0.004 ? 'back' : hair > 0.004 && face < hair * 0.06 && P[0].y > 2 ? 'back' : 'front', dx, face, hair, skin }
  },
  async garment({ id, blob, slot, name, back }) {
    await ready; const img = await toImg(blob, 760); if (back) { const c = new OffscreenCanvas(img.w, img.h), x = c.getContext('2d', { willReadFrequently: true }); x.translate(img.w, 0); x.scale(-1, 1); x.drawImage(img.c, 0, 0); img.c = c; img.d = x.getImageData(0, 0, img.w, img.h).data } // 뒤에서 찍은 사진은 좌우를 뒤집으면 앞에서 본 좌표와 같아짐
    if (['top', 'outer', 'dress', 'bottom', 'skirt'].includes(slot)) model0(img)
    const p0 = ['ring', 'glasses', 'socks', 'hat', 'shoes', 'bag'].includes(slot) ? null : pose(img, true)
    const poses = p0 ? [back ? facing(p0) : p0] : []
    if (['top', 'outer', 'dress'].includes(slot) && (!p0 || p0[0].y < img.h * 0.03 || p0[0].v < 0.9)) { // 얼굴이 잘린 착용 사진은 위아래를 넓혀 한 번 더 찾음
      const t = Math.round(img.h * 0.3), c = new OffscreenCanvas(Math.round(img.w * 1.3), Math.round(img.h * 1.9)), x = c.getContext('2d'), l = Math.round(img.w * 0.15); x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img.c, l, t); const q = pose({ c, w: c.width, h: c.height }); if (q) poses.push((back ? facing(q) : q).map((v) => ({ ...v, x: v.x - l, y: v.y - t })))
    }
    const [o, pw, ph] = await parse(img, [0, 0, img.w, img.h])
    const g = await readGarment(img, poses, o, pw, ph, [0, 0, img.w, img.h], slot, name, () => cutout(img)); if (!g.ok) return g
    if (mate) { share(g); give({ id, g }) } store.set(id, g); const [x0, y0, x1, y1] = g.bb, w = x1 - x0 + 1, h = y1 - y0 + 1, s = Math.min(1, 240 / Math.max(w, h)), c = new OffscreenCanvas(w, h), D = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * g.w + x + x0) * 4, j = (y * w + x) * 4, a = g.tex[i + 3]; for (let k = 0; k < 3; k++) D[j + k] = a > 0.003 ? g.tex[i + k] / a * 255 : 0; D[j + 3] = a * 255 }
    c.getContext('2d').putImageData(new ImageData(D, w, h), 0, 0); const t = new OffscreenCanvas(Math.max(1, w * s | 0), Math.max(1, h * s | 0)), q = t.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, t.width, t.height)
    return { ok: true, thumb: await t.convertToBlob({ type: 'image/webp', quality: 0.9 }), colors: g.colors, score: g.score, worn: g.worn, cut: g.cut, sideOn: !!g.sideOn, arm: armLen(g), sig: (() => { const N = 24, s = new OffscreenCanvas(N, N), q = s.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, N, N); return [...q.getImageData(0, 0, N, N).data] })(), ratio: h / w, dbg: self.DBG && { t: [g.tipA, g.tipB, g.pitA, g.pitB].map((q) => q && [Math.round(q.x), Math.round(q.y)]), hem: g.hemY, bb: g.bb, w: g.w, h: g.h, sl: [g.slA?.pts, g.slB?.pts], neck: [g.neckA, g.neckB, g.neckDepth], pose: !!g.spx } }
  },
  /** 상품 사진에서 그 옷만 남겨 흰 바탕에 놓음(사진처럼 그릴 때 보여 줄 그림). 사람이 입은 사진이면 얼굴과 다른 옷이 섞이지 않게 함. core: 겉옷 안에 입는 옷이라 몸통만 남기고 소매는 뺌(겉옷 소매와 섞이지 않게). rear: 앞판의 그림을 지운 등판(지울 것이 없으면 null). shape, hid: wear가 돌려준 값. 상의와 겉옷은 입힌 사이즈의 폭과 기장 비율에 맞춰 좌우로 조금 늘이거나 줄여, 그림이 기장을 잘못 짐작하지 않게 함 */
  async plain({ id, core, rear, shape, hid }) {
    const g = store.get(id); if (!g?.bb) return null; const tex = rear ? behind(g) : g.tex; if (!tex) return null; let [x0, y0, x1, y1] = g.bb; const cut = core && g.L && g.R && g.pitA && g.hemY > g.pitA.y, hem = Math.round(g.hemY), lo = (y) => Math.round(cut ? g.L[Math.min(y, hem)] : x0), hi = (y) => Math.round(cut ? g.R[Math.min(y, hem)] : x1)
    if (cut) { y1 = Math.min(y1, Math.round(hem + (y1 - y0) * 0.04)); let a = x1, b = x0; for (let y = Math.round(g.pitA.y); y <= Math.min(y1, g.hemY); y++) { a = Math.min(a, lo(y)); b = Math.max(b, hi(y)) } const s = (b - a) * 0.06; if (b - a > (x1 - x0) * 0.3) { x0 = Math.max(x0, Math.round(a - s)); x1 = Math.min(x1, Math.round(b + s)) } }
    const cover = !rear && hid > 0.35; if (cover) y0 += Math.round((y1 - y0) * (hid - 0.18)) // 긴 상의에 거의 가려진 짧은 하의: 보이는 아래쪽만
    const m = Math.round(0.05 * Math.max(x1 - x0, y1 - y0)), w = x1 - x0 + 1 + m * 2, h = y1 - y0 + 1 + m * 2, D = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let y = y0; y <= y1; y++) for (let x = Math.max(x0, lo(y)), e = Math.min(x1, hi(y)); x <= e; x++) { const i = (y * g.w + x) * 4, j = ((y - y0 + m) * w + x - x0 + m) * 4, a = tex[i + 3]; for (let k = 0; k < 3; k++) D[j + k] = (tex[i + k] + 1 - a) * 255 }
    let c = new OffscreenCanvas(w, h), f = 1; c.getContext('2d').putImageData(new ImageData(D, w, h), 0, 0)
    if (shape && !core && g.L && g.hemY > g.pitA?.y && (rear || !behind(g))) { const v = []; for (let y = Math.round(lerp(g.pitA.y, g.hemY, 0.3)); y < lerp(g.pitA.y, g.hemY, 0.75); y += 2) v.push(g.R[y] - g.L[y]); v.sort((a, b) => a - b); f = clamp((shape * (g.hemY - Math.min(g.tipA.y, g.tipB.y)) / Math.max(1, v[v.length >> 1])) ** 0.6, 0.75, 1); if (f > 0.94) f = 1 }
    if (f !== 1) { const q = new OffscreenCanvas(Math.round(w * f), h), x = q.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, q.width, h); c = q }
    return { blob: await c.convertToBlob({ type: 'image/png' }), f, worn: !!g.worn || !!cut || f !== 1 || cover, at: [x0 / g.w, y0 / g.h, (x1 + 1) / g.w, (y1 + 1) / g.h] }
  },
  /** 그린 정면 사진(pic)에서 가슴의 그림만 지움. a, b: 그림이 있는 밑그림과 없는 밑그림(둘이 다른 곳이 그림 자리). 뒷모습을 그릴 때 앞의 그림이 등에 또 나오지 않게 하려고 씀 */
  async hush({ pic, a, b }) {
    const W = 352, H = 864, n = W * H, get = async (f, x0) => { const m = await createImageBitmap(f), c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#dcdfe3'; x.fillRect(0, 0, W, H); x.drawImage(m, x0 - (m.width * H / m.height - W) / 2, 0, m.width * H / m.height, H); m.close(); return [x.getImageData(0, 0, W, H), c, x] }, [P, c, x] = await get(pic, 0), [A] = await get(a, 0), [B] = await get(b, 0), M = new Float32Array(n)
    for (let i = 0, j = 0; i < n; i++, j += 4) if (Math.abs(A.data[j] - B.data[j]) + Math.abs(A.data[j + 1] - B.data[j + 1]) + Math.abs(A.data[j + 2] - B.data[j + 2]) > 24) M[i] = 1
    const near = box(M, W, H, 15), ring = box(M, W, H, 30), d = P.data, V = [[], [], []]; for (let i = 0; i < n; i++) if (near[i] <= 0.004 && ring[i] > 0.004) for (let k = 0; k < 3; k++) V[k].push(d[i * 4 + k]); const mid = V.map((v) => v.sort((p, q) => p - q)[v.length >> 1]), w = new Float32Array(n) // 그림 둘레의 바탕색만 이어 칠함
    for (let i = 0, j = 0; i < n; i++, j += 4) w[i] = near[i] <= 0.004 && Math.abs(d[j] - mid[0]) + Math.abs(d[j + 1] - mid[1]) + Math.abs(d[j + 2] - mid[2]) < 60 ? 1 : 0; const f = fill(d, w, W, H); for (let i = 0, j = 0; i < n; i++, j += 4) if (near[i] > 0.004) { const t = smooth(0.004, 0.03, near[i]); for (let k = 0; k < 3; k++) d[j + k] += (f[i * 3 + k] * 255 - d[j + k]) * t } x.putImageData(P, 0, 0); return c.convertToBlob({ type: 'image/png' })
  },
  async drop({ id }) { store.delete(id); store.delete(id + ':b') },
  async has({ ids }) { return ids.filter((i) => !store.has(i)) },
  async rig({ items, body, opt, pv: want = 0, ahead }) { // 포즈용 층. ahead: 쉬는 동안 미리 하는 것이라, 급한 일이 오면 그만둠
    await ready; await until(() => pv >= want); if (!person) return null; const t = performance.now(), rest = async () => { await breath(); if (ahead && waiting > 1 && !urgent) throw STOP }
    try { const r = await rig(person, items.map((i) => ({ ...i, g: store.get(i.id), gb: store.get(i.id + ':b') })).filter((i) => i.g), body, opt ?? {}, rest); r.ms = Math.round(performance.now() - t); return r } catch (e) { if (e === STOP) return null; throw e } finally { urgent = 0 }
  },
  /** rear: 가슴의 그림을 지운 옷으로 입힘. 지울 그림이 없으면 null */
  async wear({ items, body, opt, rear }) {
    await ready; if (!person) return null; await until(() => items.every((i) => store.has(i.id)), 4000); const t = performance.now(), p = person
    const clean = new Map(); if (rear) { for (const i of items) if (i.slot === 'top' || i.slot === 'dress') { const g = store.get(i.id), tex = g && behind(g); if (tex) clean.set(i.id, { ...g, tex }) } if (!clean.size) return null }
    const r = compose(p, items.map((i) => ({ ...i, g: clean.get(i.id) ?? store.get(i.id) })).filter((i) => i.g), body, opt ?? {}); if (rear) return { blob: await jpeg(r.d, p.w, p.h) }; if (mate && p.plate && !p.told) { p.told = true; p.plate = share(p.plate); if (p.clean) p.clean = share(p.clean); give({ pv, plate: p.plate, clean: p.clean }) } if (opt?.backdrop) shownNow = { d: r.d, cover: r.cover, hex: opt.backdrop, p }
    const shape = Object.fromEntries(items.filter((i) => ['top', 'outer'].includes(i.slot) && r.info.fit?.[i.slot] && r.info[i.slot]?.hem).map((i) => [i.id, r.info.fit[i.slot].now / ((r.info[i.slot].hem - p.sh.y) / p.px + 2)]))
    const b = items.find((i) => i.slot === 'bottom' || i.slot === 'skirt'), y = (r.info.top ?? r.info.outer)?.hem, n = b?.sz?.length, hid = b && y && n && !opt?.tuck ? { [b.id]: clamp(1 - (r.info.bottom.hem - y) / (n * p.px)) } : {}
    return { blob: await jpeg(r.d, p.w, p.h), info: r.info, shape, hid, ms: Math.round(performance.now() - t) } // shape: 상의·겉옷의 폭 ÷ 기장, hid: 하의가 상의에 가려진 만큼(0~1)
  },
  /** 배경색만 바꾼 미리보기: 방금 그린 그림에서 배경이 비치는 만큼만 새 색으로 옮김. 곧 정확한 그림이 뒤따름 */
  async tint({ hex }) {
    const s = shownNow; if (!s || s.p !== person) return null; const p = s.p, n = p.w * p.h, a = studio(p.w, p.h, s.hex, p), A = a.slice(), B = studio(p.w, p.h, hex, p), o = new Uint8ClampedArray(s.d)
    for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { const t = (1 - s.cover[i]) * 255; if (t <= 0) continue; o[j] += (B[k] - A[k]) * t; o[j + 1] += (B[k + 1] - A[k + 1]) * t; o[j + 2] += (B[k + 2] - A[k + 2]) * t } return { blob: await jpeg(o, p.w, p.h) }
  },
  /** 사진을 읽은 뒤 쉬는 동안, 첫 옷을 입힐 때 필요한 것을 미리 계산해 둠 */
  async warm({ body, opt }) { if (!person) return; limbs(person, body); if (opt?.backdrop) studio(person.w, person.h, opt.backdrop, person) },
  /** 실제 사진처럼 그려 온 그림의 배경만 고른 색으로. 발밑 그림자는 원래 사진의 것을 옮김 */
  /** 코디 사진의 배경을 떼어 냄(사이트에 넣을 사진을 만들 때만 씀). 발밑 그림자는 비치는 검정으로 남김 */
  async matte({ blob }) {
    const img = await toImg(blob, 1152, 800), { w, h, d } = img, n = w * h, F = await cutout(img), gray = lum(d, n), a = guided(gray, F, w, h, 4, 1e-4); for (let i = 0; i < n; i++) a[i] = smooth(0.12, 0.88, a[i])
    const core = new Float32Array(n), inn = box(a, w, h, 1.5); for (let i = 0; i < n; i++) core[i] = inn[i] > 0.985 ? 1 : 0; const f = fill(d, core, w, h); let bot = 0, top = h; for (let i = 0; i < n; i++) if (a[i] > 0.6) { bot = i / w | 0; if (bot < top) top = bot } const px = (bot - top) / 172, o = new Uint8ClampedArray(n * 4), far = box(Float32Array.from(a, (v) => 1 - v), w, h, 6 * px)
    const ref = new Float32Array(h); for (let y = 0; y < h; y++) { const v = []; for (let x = 0; x < w; x += 3) if (a[y * w + x] < 0.01 && far[y * w + x] > 0.97) v.push(gray[y * w + x]); v.sort((p, q) => p - q); ref[y] = v.length > 8 ? v[v.length * 0.6 | 0] : y ? ref[y - 1] : 0.8 }
    for (let i = 0; i < n; i++) { const y = i / w | 0, s = y > bot - 14 * px ? clamp(gray[i] / Math.max(0.05, ref[y]), 0.45, 1) : 1, sh = (1 - lerp(1, s, smooth(bot - 14 * px, bot - 6 * px, y))) * (1 - a[i]), t = core[i] ? 1 : smooth(0.86, 0.99, inn[i]), A = a[i] + sh; for (let k = 0; k < 3; k++) o[i * 4 + k] = A > 0.002 ? 255 * lerp(f[i * 3 + k], d[i * 4 + k] / 255, t) * a[i] / A : 0; o[i * 4 + 3] = 255 * (A < 0.03 ? 0 : A) }
    const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(new ImageData(o, w, h), 0, 0); return c.convertToBlob({ type: 'image/png' })
  },
  /** 오려내기 도구를 미리 받아 켜 둠 */
  async stock() { await ready; if (trust) await cutGpu(); else await cutCpu() },
  /** 같은 계산을 그래픽카드로도 해 보고, 결과가 같고 더 빠를 때만 앞으로 씀 */
  async probe() {
    await ready; if (trust) return true; if (!last) return null; const { x, y, ms } = last, k = await cutGpu(); if (!k) return false
    try { await inferGpu(k, x, 8000); const t = performance.now(), z = await inferGpu(k, x, 3000), took = performance.now() - t; let flip = 0, sum = 0; for (let i = 0; i < y.length; i++) { const d = Math.abs(y[i] - z[i]); sum += d; if (!(d < 0.35)) flip++ } trust = sum / y.length < 0.01 && flip < y.length * 0.002 && took < ms * 0.7; if (trust) { const c = await cpuCut?.catch(() => null); cpuCut = null; c?.release?.() } else { k.s.release?.() } return trust } catch (e) { console.warn(e); return false }
  },
}
let shownNow = null
async function jpeg(d, w, h) { const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); return c.convertToBlob({ type: 'image/jpeg', quality: 0.95 }) }
function meet(p, raw) { hairTone(p); if (mate) share(p); person = p; pv++; give({ person: { ...p }, pv }); p.raw = raw; shownNow = null }
function hairTone(p) { const t = [0, 0, 0]; let c = 0; for (let i = 0; i < p.m.hair.length; i += 3) if (p.m.hair[i] > 0.97) { c++; for (let k = 0; k < 3; k++) t[k] += p.d[i * 4 + k] / 255 } p.hairTone = t.map((v) => (c ? v / c : 0.12)) }

let q = Promise.resolve(), live = 0
self.onmessage = (e) => { const { id, op, args, start, port, gpu, urge } = e.data
  if (port) { mate = port; mate.onmessage = take } if (gpu) trust = true; if (urge) urgent = 1; if (start) go(); if (!op) return
  if (args?.live) live = args.live; waiting++
  q = q.then(async () => { try { if (args?.live && args.live < live) return say({ id, ok: null }) // 더 새로운 요청이 기다리면 그리지 않고 넘어감
    const ok = await ops[op](args ?? {}); say({ id, ok }, op === 'rig' ? buffers(ok) : []) } catch (x) { console.error(x); say({ id, err: String(x?.message ?? x) }) } finally { waiting-- } }) }
