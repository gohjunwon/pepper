// 인식과 합성을 맡는 작업 스레드. 사진은 이 안에서만 처리되고, 이 스레드에서는 다른 서버로 나가는 접속을 모두 막음
const inside = (u) => { const x = new URL(String(u), location.href); return x.origin === location.origin || x.protocol === 'data:' || x.protocol === 'blob:' }
const realFetch = self.fetch.bind(self), realOpen = XMLHttpRequest.prototype.open
self.fetch = (u, o) => (inside(u instanceof Request ? u.url : u) ? realFetch(u, o) : Promise.reject(new TypeError('blocked')))
XMLHttpRequest.prototype.open = function (m, u, ...r) { if (!inside(u)) throw new TypeError('blocked'); return realOpen.call(this, m, u, ...r) }

import { FilesetResolver, PoseLandmarker } from '../vendor/mp/vision_bundle.mjs'
import * as ort from '../vendor/ort/ort.wasm.min.mjs'
import { readPerson, readyPerson } from './person.js'
import { readGarment } from './garment.js'
import { compose } from './wear.js'
import { rig } from './rig.js'
import { resizePlane } from './px.js'

const say = (m, t = []) => self.postMessage(m, t)
/** 내려받은 만큼을 화면에 알림 */
const loads = new Map(); let told = 0
function tell(name, a, b) { loads.set(name, [a, b]); const now = Date.now(); if (a < b && now - told < 120) return; told = now; let x = 0, y = 0; for (const [p, q] of loads.values()) { x += p; y += q } say({ load: { name, got: x, all: y } }); if (x >= y) loads.clear() }
async function read(r, name, size) {
  const all = +r.headers.get('content-length') || size; if (!r.body) return new Uint8Array(await r.arrayBuffer())
  const rd = r.body.getReader(), L = []; let n = 0; tell(name, 0, Math.max(all, 1)); for (;;) { const { done, value } = await rd.read(); if (done) break; L.push(value); n += value.length; tell(name, Math.min(n, all - 1), all) }
  const o = new Uint8Array(n); let k = 0; for (const c of L) { o.set(c, k); k += c.length } tell(name, all, all); return o
}
const SIZE = { 'pose.task': 9398198, 'clothes.onnx': 4384537, 'cutout.onnx': 44173029 }
async function model(name) {
  const url = new URL('../models/' + name, import.meta.url).href; let c = null, r
  try { c = await caches.open('ibeobom-models-v1'); r = await c.match(url) } catch { /* 저장 불가 */ }
  if (!r) { r = await realFetch(url); if (!r.ok) throw new Error('인식 도구를 내려받지 못했습니다.'); const b = await read(r, name, SIZE[name]); try { await c?.put(url, new Response(b, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(b.length) } })) } catch { /* 공간 부족 */ } return b }
  return new Uint8Array(await r.arrayBuffer())
}
let lm, sess, person = null, body = null
const store = new Map() // 분석을 마친 옷
const ready = (async () => {
  const base = new URL('../vendor/', import.meta.url).href
  ort.env.wasm.wasmPaths = base + 'ort/'; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error'
  const [fs, a, b] = await Promise.all([FilesetResolver.forVisionTasks(base + 'mp', true), model('pose.task'), model('clothes.onnx')])
  self.ModuleFactory = (await import(fs.wasmLoaderPath)).default
  lm = await PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetBuffer: a, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 })
  sess = await ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
  say({ ready: true })
})().catch((e) => { console.error(e); say({ error: '인식 도구를 준비하지 못했습니다. 인터넷 연결을 확인하고 새로 고침해 주세요.' }); throw e })

async function toImg(blob, max, min = 0) {
  const b = await createImageBitmap(blob), L = Math.max(b.width, b.height), s = L < min ? min / L : Math.min(1, max / L), w = Math.max(2, Math.round(b.width * s)), h = Math.max(2, Math.round(b.height * s)), c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, w, h); b.close(); return { w, h, d: x.getImageData(0, 0, w, h).data, c }
}
function pose(img, blank) {
  const c = new OffscreenCanvas(img.w, img.h), x = c.getContext('2d'); if (blank) { x.fillStyle = '#fff'; x.fillRect(0, 0, img.w, img.h) } x.drawImage(img.c, 0, 0)
  const r = lm.detect(x.getImageData(0, 0, img.w, img.h)), p = r.landmarks?.[0]
  return p ? p.map((q) => ({ x: q.x * img.w, y: q.y * img.h, v: q.visibility ?? 1, z: q.z })) : null
}
async function parse(img, [bx, by, bw, bh]) {
  const S = 512, c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.imageSmoothingQuality = 'high'
  x.drawImage(img.c, bx, by, bw, bh, 0, 0, S, S); const d = x.getImageData(0, 0, S, S).data, f = new Float32Array(3 * S * S), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225]
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) f[k * S * S + i] = (d[i * 4 + k] / 255 - M[k]) / D[k]
  const r = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S]) }), t = r[sess.outputNames[0]], [, C, H, W] = t.dims, o = new Float32Array(t.data), n = W * H
  for (let i = 0; i < n; i++) { let m = -1e9, s = 0; for (let c = 0; c < C; c++) m = Math.max(m, o[c * n + i]); for (let c = 0; c < C; c++) s += o[c * n + i] = Math.exp(o[c * n + i] - m); for (let c = 0; c < C; c++) o[c * n + i] /= s }
  return [o, W, H]
}

let cut = null
/** 상품 사진에서 앞에 있는 물체만 오려 냄(필요할 때만 내려받음) */
async function cutout(img) {
  const s = await (cut ??= model('cutout.onnx').then((b) => ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })).catch((e) => { cut = null; throw e }))
  const S = 320, c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.drawImage(img.c, 0, 0, S, S)
  const d = x.getImageData(0, 0, S, S).data, f = new Float32Array(3 * S * S), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225]; let mx = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3) mx = Math.max(mx, d[i])
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) f[k * S * S + i] = (d[i * 4 + k] / mx - M[k]) / D[k]
  const r = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S]) }))[s.outputNames[0]].data; let lo = 1e9, hi = -1e9; for (let i = 0; i < S * S; i++) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]) }
  const o = new Float32Array(S * S); for (let i = 0; i < o.length; i++) o[i] = (r[i] - lo) / (hi - lo || 1); return resizePlane(o, S, S, img.w, img.h)
}

/** 왼쪽·오른쪽이 뒤바뀐 자세(뒤집은 뒷모습)를 앞모습의 순서로 맞춤 */
const facing = (P) => { if (P[11].x >= P[12].x) return P; const o = P.slice(); for (const [a, b] of [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], ...Array.from({ length: 11 }, (_, k) => [11 + k * 2, 12 + k * 2])]) { o[a] = P[b]; o[b] = P[a] } return o }

const ops = {
  async person({ blob, cm }) {
    await ready; const img = await toImg(blob, 1180, 1000), P = pose(img); if (!P) throw new Error('사진에서 사람을 찾지 못했습니다. 정면으로 서 있는 전신 사진을 올려 주세요.')
    const xs = P.map((q) => q.x), ys = P.map((q) => q.y), T = Math.abs((P[23].y + P[24].y - P[11].y - P[12].y) / 2)
    if (T < 40) throw new Error('사람이 너무 작거나 앉아 있는 사진입니다. 서 있는 전신 사진을 올려 주세요.')
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - T * 0.35)), x1 = Math.min(img.w, Math.ceil(Math.max(...xs) + T * 0.35)), y0 = Math.max(0, Math.floor(Math.min(...ys) - T * 0.55)), y1 = Math.min(img.h, Math.ceil(Math.max(...ys) + T * 0.25)), bx = [x0, y0, x1 - x0, y1 - y0]
    const [o, pw, ph] = await parse(img, bx)
    person = readyPerson(readPerson(img, P, o, pw, ph, bx, cm)); hairTone(person); person.raw = { img, P, o, pw, ph, bx }
    const p = person; return { w: p.w, h: p.h, warn: p.warn, full: p.full, top: p.top / p.h, heel: p.heel / p.h, px: p.px, cm, shoulder: p.shW / p.px + 5, tone: p.tone, wears: Object.fromEntries(['top', 'bottom', 'dress', 'shoes', 'hat', 'glasses'].map((k) => { let s = 0; for (let i = 0; i < p.m[k].length; i += 5) s += p.m[k][i]; return [k, s * 5 / p.m[k].length > (k === 'glasses' ? 0.0004 : 0.002)] })) }
  },
  async height({ cm }) { if (!person) return null; const r = person.raw; person = readyPerson(readPerson(r.img, r.P, r.o, r.pw, r.ph, r.bx, cm)); hairTone(person); person.raw = r; return { px: person.px, top: person.top / person.h, heel: person.heel / person.h, cm } },
  /** 상품 사진이 앞인지 뒤인지: 얼굴과 어깨의 좌우로 가름 */
  async face({ blob }) {
    await ready; const img = await toImg(blob, 520), P = pose(img, true), [o, pw, ph] = await parse(img, [0, 0, img.w, img.h]), n = pw * ph, A = (...c) => { let s = 0; for (const k of c) for (let i = 0; i < n; i++) s += o[k * n + i]; return s / n }, face = A(11), hair = A(2), skin = face + A(12, 13, 14, 15), T = P ? Math.abs(P[23].y + P[24].y - P[11].y - P[12].y) / 2 || 1 : 1, dx = P ? (P[11].x - P[12].x) / T : 0
    const on = !!P && Math.min(P[11].v, P[12].v) > 0.5 && skin + hair > 0.006; return { view: !on ? 'flat' : Math.abs(dx) < 0.3 ? 'side' : dx < 0 && face < 0.004 ? 'back' : hair > 0.004 && face < hair * 0.06 && P[0].y > 2 ? 'back' : 'front', dx, face, hair, skin }
  },
  async garment({ id, blob, slot, name, back }) {
    await ready; const img = await toImg(blob, 760); if (back) { const c = new OffscreenCanvas(img.w, img.h), x = c.getContext('2d', { willReadFrequently: true }); x.translate(img.w, 0); x.scale(-1, 1); x.drawImage(img.c, 0, 0); img.c = c; img.d = x.getImageData(0, 0, img.w, img.h).data } // 뒤에서 찍은 사진은 좌우를 뒤집으면 앞에서 본 좌표와 같아짐
    const p0 = ['ring', 'glasses', 'socks', 'hat', 'shoes', 'bag'].includes(slot) ? null : pose(img, true)
    const poses = p0 ? [back ? facing(p0) : p0] : []
    if (['top', 'outer', 'dress'].includes(slot) && (!p0 || p0[0].y < img.h * 0.03 || p0[0].v < 0.9)) { // 얼굴이 잘린 착용 사진은 위아래를 넓혀 한 번 더 찾음
      const t = Math.round(img.h * 0.3), c = new OffscreenCanvas(Math.round(img.w * 1.3), Math.round(img.h * 1.9)), x = c.getContext('2d'), l = Math.round(img.w * 0.15); x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img.c, l, t); const q = pose({ c, w: c.width, h: c.height }); if (q) poses.push((back ? facing(q) : q).map((v) => ({ ...v, x: v.x - l, y: v.y - t })))
    }
    const [o, pw, ph] = await parse(img, [0, 0, img.w, img.h])
    const g = await readGarment(img, poses, o, pw, ph, [0, 0, img.w, img.h], slot, name, () => cutout(img)); if (!g.ok) return g
    store.set(id, g); const [x0, y0, x1, y1] = g.bb, w = x1 - x0 + 1, h = y1 - y0 + 1, s = Math.min(1, 240 / Math.max(w, h)), c = new OffscreenCanvas(w, h), D = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * g.w + x + x0) * 4, j = (y * w + x) * 4, a = g.tex[i + 3]; for (let k = 0; k < 3; k++) D[j + k] = a > 0.003 ? g.tex[i + k] / a * 255 : 0; D[j + 3] = a * 255 }
    c.getContext('2d').putImageData(new ImageData(D, w, h), 0, 0); const t = new OffscreenCanvas(Math.max(1, w * s | 0), Math.max(1, h * s | 0)), q = t.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, t.width, t.height)
    return { ok: true, thumb: await t.convertToBlob({ type: 'image/webp', quality: 0.9 }), colors: g.colors, score: g.score, worn: g.worn, cut: g.cut, sideOn: !!g.sideOn, sig: (() => { const N = 24, s = new OffscreenCanvas(N, N), q = s.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, N, N); return [...q.getImageData(0, 0, N, N).data] })(), ratio: h / w, dbg: self.DBG && { t: [g.tipA, g.tipB, g.pitA, g.pitB].map((q) => q && [Math.round(q.x), Math.round(q.y)]), hem: g.hemY, bb: g.bb, w: g.w, h: g.h, sl: [g.slA?.pts, g.slB?.pts], neck: [g.neckA, g.neckB, g.neckDepth], pose: !!g.spx } }
  },
  async drop({ id }) { store.delete(id); store.delete(id + ':b') },
  async has({ ids }) { return ids.filter((i) => !store.has(i)) },
  async rig({ items, body, opt }) { // 포즈용 층
    await ready; if (!person) return null; const t = performance.now(), r = rig(person, items.map((i) => ({ ...i, g: store.get(i.id), gb: store.get(i.id + ':b') })).filter((i) => i.g), body, opt ?? {}); r.ms = Math.round(performance.now() - t); return r
  },
  async wear({ items, body, opt }) {
    await ready; if (!person) return null; const t = performance.now()
    const r = compose(person, items.map((i) => ({ ...i, g: store.get(i.id) })).filter((i) => i.g), body, opt ?? {})
    const c = new OffscreenCanvas(person.w, person.h); c.getContext('2d').putImageData(new ImageData(r.d, person.w, person.h), 0, 0)
    return { blob: await c.convertToBlob({ type: 'image/webp', quality: 0.93 }), info: r.info, ms: Math.round(performance.now() - t) }
  },
}
function hairTone(p) { const t = [0, 0, 0]; let c = 0; for (let i = 0; i < p.m.hair.length; i += 3) if (p.m.hair[i] > 0.97) { c++; for (let k = 0; k < 3; k++) t[k] += p.d[i * 4 + k] / 255 } p.hairTone = t.map((v) => (c ? v / c : 0.12)) }

let q = Promise.resolve(), live = 0
self.onmessage = (e) => { const { id, op, args } = e.data; if (args?.live) live = args.live
  q = q.then(async () => { try { if (args?.live && args.live < live) return say({ id, ok: null }) // 더 새로운 요청이 기다리면 그리지 않고 넘어감
    say({ id, ok: await ops[op](args) }) } catch (x) { console.error(x); say({ id, err: String(x?.message ?? x) }) } }) }
