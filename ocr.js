// 그림으로 올라온 실측표 읽기(tesseract.js, Apache-2.0). 모두 이 기기 안에서 하고, 쓸 때만 내려받음
import { meas } from './parse.js'
const at = (f) => new URL('vendor/ocr/' + f, location.href).href
let W = {}
export const worker = (l) => (W[l] ??= (async () => { const m = await import('./vendor/ocr/tesseract.esm.min.js'), T = m.default ?? m, w = await T.createWorker(l.split('+'), 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), gzip: true, workerBlobURL: false }); await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); return w })().catch((e) => { delete W[l]; throw e }))
/** 작은 글씨는 키움. flat이면 둘레 바탕색과 다른 만큼만 검게 남겨, 어두운 칸에 흰 글씨인 표도 흰 바탕에 검은 글씨로 바꿈 */
export async function clean(blob, flat, size) {
  const i = await createImageBitmap(blob), k = Math.max(0.3, Math.min(4, size / i.width)), w = Math.round(i.width * k), h = Math.round(i.height * k), D = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.filter = 'grayscale(1)'; x.drawImage(i, 0, 0, w, h); return [c, x] }
  const [c, x] = D(w, h); if (!flat) return c
  const Q = 6, a = Math.ceil(w / Q), b = Math.ceil(h / Q), s = D(a, b)[1].getImageData(0, 0, a, b).data, M = new Uint8Array(a * b), R = 4, z = []
  for (let y = 0; y < b; y++) for (let u = 0; u < a; u++) { z.length = 0; for (let m = Math.max(0, y - R); m <= Math.min(b - 1, y + R); m++) for (let n = Math.max(0, u - R); n <= Math.min(a - 1, u + R); n++) z.push(s[(m * a + n) * 4]); z.sort((p, q) => p - q); M[y * a + u] = z[z.length >> 1] }
  const d = x.getImageData(0, 0, w, h), p = d.data; for (let y = 0, q = 0; y < h; y++) for (let u = 0; u < w; u++, q += 4) p[q] = p[q + 1] = p[q + 2] = 255 - Math.min(255, Math.abs(p[q] - M[((y / Q) | 0) * a + ((u / Q) | 0)]) * 1.5)
  // 표의 칸 줄은 글자로 잘못 읽히므로 지움
  const run = (n, m, at, min) => { for (let i = 0; i < n; i++) for (let j = 0, f = -1; j <= m; j++) { const on = j < m && p[at(i, j)] < 150; if (on) { if (f < 0) f = j } else if (f >= 0) { if (j - f > min) for (let e = f; e < j; e++) { const q = at(i, e); p[q + 1] = 1 } f = -1 } } }
  run(h, w, (y, u) => (y * w + u) * 4, w * 0.07); run(w, h, (u, y) => (y * w + u) * 4, Math.max(70, h * 0.09)); for (let q = 0; q < p.length; q += 4) { if (p[q + 1] === 1) p[q] = 255; if (p[q] > 185) p[q] = 255; p[q + 1] = p[q + 2] = p[q] }
  x.putImageData(d, 0, 0); return c
}
const NAME = /(총\s*기장|총\s*길이|총\s*장|기장|어깨\s*(?:너비|넓이|단면)?|가슴\s*(?:둘레|단면|너비)?|소매\s*(?:길이|기장|장|밑단|통|단)?|화장|암홀|허리\s*(?:둘레|단면)?|엉덩이\s*(?:둘레|단면)?|힙\s*(?:둘레|단면)?|허벅지\s*(?:둘레|단면)?|밑위\s*(?:길이)?|밑단\s*(?:둘레|단면|너비)?)/g
const num = (x) => /^\d{1,3}(?:[.,]\d{1,2})?$/.test(x), lab = (x) => /^(?:XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|FREE|F|ONE|OS|\d{1,3})(?:\(\w+\))?$/i.test(x)
/** 한 번 읽은 글을 줄과 칸으로 */
export function grid(text) {
  const L = text.normalize('NFKC').split('\n').map((l) => l.replace(NAME, (m) => m.trimEnd().replace(/\s+/g, '') + ' ').replace(/[|、_,·「」[\]{}]+(?=\s|$)|(?<=\s|^)[|、_,·「」[\]{}:;'"~-]+/g, ' ').trim().split(/\s+/).filter(Boolean)).filter((l) => l.length > 1)
  const rows = L.map((l, i) => ({ i, l, n: l.filter(num).length })).filter((r) => r.n && r.n >= r.l.length - 1 && !/^\d+~/.test(r.l[0])); if (!rows.length) return null
  const side = rows.filter((r) => meas(r.l[0])).length >= Math.max(2, rows.length * 0.6), c = rows.map((r) => r.l.length - 1).sort((a, b) => a - b)[rows.length >> 1], R = rows.filter((r) => r.l.length === c + 1), H = L[R[0]?.i - 1]; if (!R.length) return null
  const head = H && (H.length === c ? H : H.length === c + 1 ? H.slice(1) : null); return { side, c, head, left: R.map((r) => r.l[0]), body: R.map((r) => r.l.slice(1)) }
}
/** 두 가지로 읽은 결과를 합침: 영문과 숫자는 한영으로, 한글 항목 이름은 한글로 읽은 쪽이 정확함 */
export function merge(a, b) {
  const m = a && b && a.c === b.c && a.body.length === b.body.length && a.side === b.side ? { ...a, head: a.side ? a.head : Array.from({ length: a.c }, (_, i) => [a.head?.[i], b.head?.[i]].find((x) => x && meas(x)) ?? '기타'), left: a.left.map((x, i) => (a.side ? [x, b.left[i]].find((v) => meas(v)) : [x, b.left[i]].find(lab)) ?? x) } : [a, b].filter(Boolean).sort((p, q) => q.body.length * q.c - p.body.length * p.c)[0]
  if (!m) return null; const fix = (L) => (L.some((x) => /^(M|L|XL)$/i.test(x)) ? L.map((x) => (x === '5' ? 'S' : x)) : L)
  if (m.side) { const h = m.head?.every(lab) ? fix(m.head) : Array.from({ length: m.c }, (_, i) => `사이즈${i + 1}`); return [['사이즈', ...h], ...m.body.map((r, i) => [m.left[i], ...r])] }
  const keep = (m.head ?? []).map((x, i) => (meas(x) ? i : -1)).filter((i) => i >= 0), left = fix(m.left); if (keep.length < 2) return null // 항목 이름을 못 읽은 칸은 버림(숫자만으로 짐작하지 않음)
  return [['사이즈', ...keep.map((i) => m.head[i])], ...m.body.map((r, j) => [left[j], ...keep.map((i) => r[i])])]
}
/** 실측표 사진 → 붙여넣기 칸에 넣을 글. 못 읽으면 null */
export async function readTable(blob) {
  let best = null
  for (const [flip, size] of [[false, 1700], [true, 1700], [false, 2300]]) { const c = await clean(blob, flip, size), G = []; for (const l of ['kor+eng', 'kor']) G.push(grid((await (await worker(l)).recognize(c)).data.text)); const r = merge(...G); if (r && (!best || r.length * r[0].length > best.length * best[0].length)) best = r; if (best && best.length > 1 && best[0].length > 3) break }
  return best && best.map((r) => r.join('\t')).join('\n')
}
