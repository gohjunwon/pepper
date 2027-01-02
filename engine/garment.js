// 상품 사진에서 옷만 오려 내고 모양(어깨, 겨드랑이, 소매 끝, 밑단, 목선)을 찾음
import { flank, unzip } from './front.js'
import { box, clamp, fill, guided, keepBig, lerp, lum, plane, rgb2lab, smooth } from './px.js'
import { groups } from './person.js'
import { armSeam } from './seam.js'

const NEED = { top: ['top', 'dress'], outer: ['top', 'dress'], dress: ['dress', 'top', 'bottom'], bottom: ['bottom', 'dress', 'hat', 'bag'], skirt: ['bottom', 'dress'], shoes: ['shoes'], hat: ['hat'], glasses: ['glasses'], bag: ['bag'], muffler: ['top'], socks: ['legs', 'shoes'], ring: [] }

/** 상품 사진에서 찾은 자세가 옷 윤곽과 맞는지(얼굴이 잘린 사진은 자세를 자주 틀림) */
function trust(P, al, w, h, [x0, y0, x1, y1], slot) {
  const low = slot === 'bottom' || slot === 'skirt', A = P[low ? 23 : 11], B = P[low ? 24 : 12], W = x1 - x0, H = y1 - y0; if (Math.min(A.v, B.v) < 0.5) return 0
  const a = A.x < B.x ? A : B, b = a === A ? B : A, y = clamp(Math.round((a.y + b.y) / 2 + H * 0.02), 0, h - 1); let l = -1, r = -1; for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { if (l < 0) l = x; r = x }
  if (l < 0 || y > y0 + H * (low ? 0.45 : 0.38) || y < y0 - H * 0.02) return 0
  const R = r - l || 1, dl = (a.x - l) / R, dr = (r - b.x) / R, wide = (b.x - a.x) / R; let s = 1 - Math.abs(dl - dr) * 2.2 - Math.max(0, 0.42 - wide) * 3 - Math.max(0, -Math.min(dl, dr)) * 4 - Math.abs(a.y - b.y) / R * 0.8
  if (!low) { let k = 0, c = 0; for (const [i, j] of [[11, 13], [12, 14]]) for (let t = 0.1; t <= 0.9; t += 0.1) { const X = Math.round(lerp(P[i].x, P[j].x, t)), Y = Math.round(lerp(P[i].y, P[j].y, t)); c++; if (X >= 0 && Y >= 0 && X < w && Y < h && al[Y * w + X] > 0.5) k++ } s -= (1 - k / c) * (slot === 'top' ? 0.5 : 0.9) }
  return s
}

/** 소매와 몸통 사이, 두 바짓가랑이 사이로 보이는 바탕: 오려 내기가 옷으로 잘못 메운 길쭉한 틈을 찾음. 흰 옷의 흰 부분과 헷갈리지 않게, 바탕색과 똑같고 세로로 길며 양옆에 옷이 있고 바깥과 이어진 곳만 */
function slits(al, F, dist, w, h) {
  const n = w * h, r = Math.max(1, Math.round(Math.min(w, h) * 0.003)), flat = box(dist, w, h, r), seen = new Uint8Array(n); let x0 = w, x1 = 0, y0 = h, y1 = 0, out = null
  for (let i = 0; i < n; i++) if (F[i] > 0.6) { const x = i % w, y = i / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  const GW = x1 - x0, GH = y1 - y0; if (GW < 20 || GH < 20) return null; const ok = (i) => al[i] < 0.5 && flat[i] < 0.011 && F[i] > 0.5
  for (let s = 0; s < n; s++) { if (seen[s] || !ok(s)) continue
    const q = [s]; seen[s] = 1; let open = 0, a = h, b = 0; const L = new Map(), R = new Map()
    for (let t = 0; t < q.length; t++) { const i = q[t], x = i % w, y = i / w | 0; if (y < a) a = y; if (y > b) b = y; if (!(L.get(y) <= x)) L.set(y, x); if (!(R.get(y) >= x)) R.set(y, x); for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n) { if (F[j] <= 0.5 && al[j] < 0.5) open++; else if (!seen[j] && ok(j)) { seen[j] = 1; q.push(j) } } }
    const H = b - a + 1, W = q.length / H; if (H < GH * 0.12 || H < W * 2.2 || W > GW * 0.16 || W < 2 || !open) continue
    let both = 0, full = 0; for (const [y, l] of L) { const e = R.get(y), k = Math.round(GW * 0.03) + r, far = (x0, d) => { let m = 0; for (let z = 1; z <= k; z++) { const X = x0 + d * z; if (X < 0 || X >= w) break; m = Math.max(m, dist[y * w + X]) } return m }; if (far(l, -1) > 0.05 && far(e, 1) > 0.05) both++; full += e - l + 1 }
    if (both < H * 0.5 || q.length < full * 0.7) continue
    out ??= plane(n); for (const i of q) out[i] = 1 }
  if (!out) return null
  const g = box(out, w, h, r); for (let i = 0; i < n; i++) out[i] = Math.max(out[i], al[i] < 0.5 && dist[i] < 0.03 ? smooth(0.05, 0.4, g[i]) : 0); return out // 틈 가장자리까지
}

export async function readGarment(img, poses, prob, pw, ph, bx, slot, name = '', cutout = async () => null) {
  const { w, h, d } = img, n = w * h, gray = lum(d, n); let pose = poses[0] ?? null
  const m = groups(prob, pw, ph, bx, w, h, gray)
  let area = {}; for (const k in m) { let s = 0; for (let i = 0; i < n; i++) s += m[k][i]; area[k] = s / n }
  // 바탕색이 고른 상품 사진인지
  const edge = []; for (let x = 0; x < w; x += 2) edge.push(x, (h - 1) * w + x); for (let y = 0; y < h; y += 2) edge.push(y * w, y * w + w - 1)
  let clear = 0; for (const i of edge) if (d[i * 4 + 3] < 20) clear++
  const med = [0, 1, 2].map((k) => { const v = edge.map((i) => d[i * 4 + k]).sort((a, b) => a - b); return v[v.length >> 1] })
  let same = 0; for (const i of edge) if (Math.max(...[0, 1, 2].map((k) => Math.abs(d[i * 4 + k] - med[k]))) < 16) same++
  const transparent = clear > edge.length * 0.6; let uniform = transparent || same > edge.length * 0.72, grad = null
  if (!uniform) { // 위아래나 좌우로 밝기가 서서히 바뀌는 스튜디오 배경: 네 모서리 색을 이은 면을 바탕색으로 봄
    const z = Math.max(4, Math.round(Math.min(w, h) * 0.02)), at = (X, Y) => [0, 1, 2].map((k) => { const v = []; for (let y = Y; y < Y + z; y++) for (let x = X; x < X + z; x++) v.push(d[(y * w + x) * 4 + k]); v.sort((a, b) => a - b); return v[v.length >> 1] })
    const C = [at(0, 0), at(w - z, 0), at(0, h - z), at(w - z, h - z)], spread = Math.max(...[0, 1, 2].map((k) => Math.max(...C.map((c) => c[k])) - Math.min(...C.map((c) => c[k]))))
    const B = (i, k) => { const x = (i % w) / (w - 1), y = (i / w | 0) / (h - 1); return lerp(lerp(C[0][k], C[1][k], x), lerp(C[2][k], C[3][k], x), y) }
    if (spread < 70) { let ok = 0; for (const i of edge) if (Math.max(...[0, 1, 2].map((k) => Math.abs(d[i * 4 + k] - B(i, k)))) < 12) ok++; if (ok > edge.length * 0.78) { grad = B; uniform = true } }
  }
  const bg = grad ?? ((i, k) => med[k])
  const vis = (i) => (pose ? pose[i].v : 0)
  if (['top', 'outer', 'dress'].includes(slot) && uniform && pose) { // 옷에 인쇄된 사람 그림을 입은 사람으로 잘못 보지 않게: 찾은 어깨가 옷 너비보다 훨씬 좁고 옷 안쪽에 있으면 무늬
    const A = pose[11].x < pose[12].x ? pose[11] : pose[12], Z = A === pose[11] ? pose[12] : pose[11], y = clamp(Math.round((A.y + Z.y) / 2), 0, h - 1); let l = -1, e = -1; for (let x = 0; x < w; x++) { let q = 0; for (let k = 0; k < 3; k++) q = Math.max(q, Math.abs(d[(y * w + x) * 4 + k] - bg(y * w + x, k))); if (q > 18) { if (l < 0) l = x; e = x } }
    let top0 = 0; for (let y2 = 0; y2 < h; y2 += 2) { let c = 0; for (let x = 0; x < w; x += 2) { let q = 0; for (let k = 0; k < 3; k++) q = Math.max(q, Math.abs(d[(y2 * w + x) * 4 + k] - bg(y2 * w + x, k))); if (q > 18) c++ } if (c > w * 0.02) { top0 = y2; break } } // 그림 속 얼굴 위로 옷이 한참 더 있으면 인쇄된 그림
    if (e > l && pose[0].y - top0 > ((A.y + Z.y) / 2 - pose[0].y) * 1.7 && (Z.x - A.x) / (e - l) < 0.46 && Math.min(A.x - l, e - Z.x) / (e - l) > 0.16) { const o = m[slot === 'dress' ? 'dress' : 'top']; for (const k of ['skin', 'arms', 'legs', 'hair', 'shoes', 'hat', 'glasses', 'bag', 'bottom', slot === 'dress' ? 'top' : 'dress']) for (let i = 0; i < n; i++) { o[i] = Math.min(1, o[i] + m[k][i]); m[k][i] = 0 } for (const k in m) { let t = 0; for (let i = 0; i < n; i++) t += m[k][i]; area[k] = t / n } pose = null; poses = [] }
  }
  const people = area.skin + area.arms + area.legs + area.hair
  const small = ['shoes', 'hat', 'glasses', 'ring', 'socks'].includes(slot)
  const worn = !transparent && (small ? people > 0.03 : people > 0.012 && !!pose && Math.min(vis(11), vis(12)) > 0.5 && (slot === 'bottom' || slot === 'skirt' ? Math.min(vis(23), vis(24)) > 0.4 : true))
  let cls = plane(n); for (const k of NEED[slot] ?? []) { if (worn && slot === 'top' && k === 'dress' && area.top > area.dress) continue; for (let i = 0; i < n; i++) cls[i] = Math.max(cls[i], m[k][i]) }
  let cA = 0; for (let i = 0; i < n; i++) cA += cls[i]; cA /= n
  const bibs = BIB.test(name); let asHat = false
  if (slot === 'hat' && area.top + area.dress > 0.05 && area.skin > 0.01) { // 가까이 찍은 모자를 상의로 잘못 보는 경우: 얼굴보다 위에 있으면 모자
    let a = 0, b = 0, c = 0, e = 0; for (let i = 0; i < n; i += 3) { const y = i / w | 0, t = m.top[i] + m.dress[i]; a += t * y; b += t; c += m.skin[i] * y; e += m.skin[i] } asHat = a / b < c / e - h * 0.05
    if (asHat) { for (let i = 0; i < n; i++) cls[i] = Math.max(cls[i], m.top[i], m.dress[i]); cA += area.top + area.dress }
  }
  let al, F = null, print = false
  const low = slot === 'bottom' || slot === 'skirt', skinny = (i) => { const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2]; return R > 70 && R > G && G > B * 0.95 && R - B > 24 && R - B < 130 }
  let other = 0; for (const k of ['skin', 'arms', 'hair', 'shoes', 'hat', 'top', 'dress', 'bottom', 'bag']) if (!(NEED[slot] ?? []).includes(k)) other += area[k]
  const ctx = other > 0.012, cloth = area.top + area.dress + area.bottom
  if (transparent) { al = plane(n); for (let i = 0; i < n; i++) al[i] = d[i * 4 + 3] / 255 }
  else if (worn && !small && !low && cA > 0.05 && cA > cloth * 0.45) { const r = Math.max(2, Math.round(Math.min(w, h) * 0.006)), b = guided(gray, box(box(cls, w, h, r), w, h, r), w, h, Math.max(3, Math.round(Math.min(w, h) * 0.011)), 1.5e-4); al = plane(n); for (let i = 0; i < n; i++) al[i] = smooth(0.48, 0.76, b[i]); growCloth(d, al, m, NEED[slot] ?? [], w, h, gray) } // 영역 정보의 오돌토돌한 가장자리를 고르게
  else {
    // 앞에 있는 물체를 통째로 오려 낸 뒤(F), 옷이 아닌 것(살, 머리, 신발, 다른 옷)을 뺌
    const need = !uniform || ctx || cA > 0.2; F = need ? await cutout() : null; if (F) F = guided(gray, F, w, h, 3, 2e-4)
    if (uniform) {
      const dist = plane(n); for (let i = 0; i < n; i++) dist[i] = Math.max(Math.abs(d[i * 4] - bg(i, 0)), Math.abs(d[i * 4 + 1] - bg(i, 1)), Math.abs(d[i * 4 + 2] - bg(i, 2))) / 255
      const soft = box(dist, w, h, 1), out = new Uint8Array(n), st = new Int32Array(n), ns = edge.map((i) => soft[i]).sort((p, q) => p - q), mid0 = (() => { const v = []; for (let y = Math.round(h * 0.3); y < h * 0.7; y += 4) for (let x = Math.round(w * 0.3); x < w * 0.7; x += 4) v.push(soft[y * w + x]); v.sort((p, q) => p - q); return v[v.length * 0.35 | 0] ?? 1 })(), T = mid0 < 0.11 ? clamp(ns[Math.floor(ns.length * 0.72)] * 1.5 + 0.014, 0.02, 0.05) : 0.05; let t = 0 // 바탕이 고를수록 작은 차이도 옷으로 봄(베이지 바탕의 흰 옷)
      for (const i of edge) if (!out[i] && soft[i] < T) { out[i] = 1; st[t++] = i }
      while (t) { const i = st[--t], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !out[j] && soft[j] < T) { out[j] = 1; st[t++] = j } }
      al = plane(n); for (let i = 0; i < n; i++) al[i] = out[i] ? 0 : 1
      al = guided(gray, al, w, h, 2, 1e-4); for (let i = 0; i < n; i++) al[i] = smooth(0.3, 0.75, al[i])
      if (!worn && !small) { // 바탕색이 그대로 어두워지기만 한 곳은 옷이 아니라 그림자(옷 색이 그런 회색이면 건드리지 않음)
        const B0 = [0, 1, 2].map((k) => med[k]), b2 = B0[0] ** 2 + B0[1] ** 2 + B0[2] ** 2 || 1, sh = (i) => { const s = (d[i * 4] * B0[0] + d[i * 4 + 1] * B0[1] + d[i * 4 + 2] * B0[2]) / b2; if (s < 0.5 || s > (T < 0.04 ? 1.01 : 1.04)) return 0; return Math.max(...[0, 1, 2].map((k) => Math.abs(d[i * 4 + k] - B0[k] * s))) < (Math.max(...B0) - Math.min(...B0) > 8 ? 5 : 9) ? 1 : 0 }; let a = 0, b = 0; for (let i = 0; i < n; i += 3) if (al[i] > 0.9) { a++; b += sh(i) }
        if (b < a * 0.22) { const st = [], sn = new Uint8Array(n); for (let i = 0; i < n; i++) if (al[i] < 0.5) { sn[i] = 1; st.push(i) } const lim = Math.round(Math.min(w, h) * 0.05), ds = new Uint16Array(n); for (let q = 0; q < st.length; q++) { const i = st[q], x = i % w; if (ds[i] > lim) continue; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !sn[j] && sh(j)) { sn[j] = 1; ds[j] = ds[i] + 1; al[j] = 0; st.push(j) } } const g2 = guided(gray, al, w, h, 2, 1e-4); for (let i = 0; i < n; i++) al[i] = smooth(0.4, 0.8, g2[i]) } }
      if (F && !worn && !small && !low) { let a = 0, b = 0; for (let i = 0; i < n; i++) { a += al[i]; b += F[i] } if (b < a * 0.6 && a > n * 0.08) { F = null; for (const k of ['skin', 'arms', 'legs', 'hair', 'shoes', 'hat', 'glasses', 'bag', 'bottom']) { m[k].fill(0); area[k] = 0 } print = true } } // 옷에 그려진 인물이나 그림만 오려진 경우
      if (F) { const gap = worn || small ? null : slits(al, F, dist, w, h); for (let i = 0; i < n; i++) al[i] = clamp(Math.max(al[i] * smooth(0.04, 0.2, F[i]), smooth(0.8, 0.97, F[i]) * (gap ? 1 - gap[i] : 1))) } // 바닥 그림자 빼기, 흰 바탕의 흰 옷 메우기
      if (slot === 'glasses' || slot === 'ring' || slot === 'bag') for (let i = 0; i < n; i++) if (al[i] > 0.5 && dist[i] < 0.045) al[i] = slot === 'glasses' ? 0.1 : 0
    } else { al = plane(n); for (let i = 0; i < n; i++) al[i] = smooth(0.25, 0.75, F[i]) }
    if (ctx && !print) {
      const v = [[], [], []]; for (let y = Math.round(h * (slot === 'hat' ? 0.08 : 0.3)); y < h * (slot === 'hat' ? 0.5 : 0.72); y += 3) for (let x = Math.round(w * 0.15); x < w * 0.85; x += 3) { const i = y * w + x; if (al[i] > 0.85 && m.skin[i] + m.arms[i] + m.hair[i] < 0.4) for (let k = 0; k < 3; k++) v[k].push(d[i * 4 + k]) }
      const tone = v.map((q) => { q.sort((a, b) => a - b); return q[q.length >> 1] ?? 128 }), far = (i) => Math.max(Math.abs(d[i * 4] - tone[0]), Math.abs(d[i * 4 + 1] - tone[1]), Math.abs(d[i * 4 + 2] - tone[2])) / 255
      let q = plane(n), tb = null
      let sA = 0; for (let i = 0; i < n; i++) sA += al[i]
      const sure = low && worn && cA * n > sA * 0.42 // 입은 사진에서 하의 영역이 뚜렷이 잡혔으면, 함께 찍힌 상의와 팔을 영역 정보로 뺌
      if (low) { // 위 끝에서 이어진 상의 밑단과, 아래 끝에서 이어진 신발·발목만 뺌(바지 안쪽의 밝은 곳은 그대로)
        tb = new Uint8Array(n); const st = new Int32Array(n), go = (seed, lim, T) => { let t = 0; const F2 = seed.filter((i) => al[i] > 0.5 && far(i) > T); if (F2.length < seed.length * 0.01) return; const C = [0, 1, 2].map((k) => { const v = F2.map((i) => d[i * 4 + k]).sort((a, b) => a - b); return v[v.length >> 1] }), far2 = (i) => Math.max(Math.abs(d[i * 4] - C[0]), Math.abs(d[i * 4 + 1] - C[1]), Math.abs(d[i * 4 + 2] - C[2])) / 255, ok = (i) => { const f = far(i); if (f <= T * 0.7) return false; const s0 = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] + 30, dn = (K) => { const s1 = K[0] + K[1] + K[2] + 30; return Math.max(...[0, 1, 2].map((k) => Math.abs(d[i * 4 + k] / s0 - K[k] / s1))) }, nt = dn(tone); if (nt > 0.035 && dn(C) < nt * 0.6) return true; return f > T && (far2(i) < f * 0.9 || skinny(i) && tone[0] - tone[2] < 22 && f > 0.14) }; for (const i of seed) if (!tb[i] && al[i] > 0.3 && ok(i)) { tb[i] = 1; st[t++] = i } while (t) { const i = st[--t], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !tb[j] && al[j] > 0.3 && lim(j / w | 0) && ok(j)) { tb[j] = 1; st[t++] = j } } }
        let y0 = h, y1 = 0; for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x += 2) if (al[y * w + x] > 0.5) c++; if (c > w * 0.02) { y0 = Math.min(y0, y); y1 = y } }
        const top = [], bot = [], H = y1 - y0; for (let y = y0; y < y0 + H * 0.05; y++) for (let x = 0; x < w; x++) top.push(y * w + x); for (let y = Math.round(y1 - H * 0.06); y <= y1; y++) for (let x = 0; x < w; x++) bot.push(y * w + x)
        const alone = bibs && !worn // 옷만 놓고 찍은 사진: 접어 올린 밑단이나 허리 안감을 신발·상의로 보지 않음
        if (!sure) {
          go(top, (y) => y < y0 + H * 0.24, 0.13)
          for (let y = Math.round(y0 + H * 0.02); y < y0 + H * 0.25; y++) { let a = -1, b = -1, c = 0, q = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (al[i] > 0.5) { if (a < 0) a = x; b = x } if (tb[i]) { c++; q += x } } if (c && c < (b - a) * 0.6 && Math.abs(q / c - (a + b) / 2) > (b - a) * 0.14) for (let x = 0; x < w; x++) tb[y * w + x] = 0 } // 한쪽으로 치우친 부분은 상의 밑단이 아니라 바지의 밝은 곳
        }
        if (!alone) go(bot, (y) => y > y1 - H * 0.22, 0.12)
      }
      let pants = !low && slot !== 'dress' && !small && area.bottom > 0.03
      if (pants && !worn) { // 옷만 찍은 사진: 맨 아래쪽까지 바지가 차지할 때만 바지로 봄(가슴이나 밑단의 배색을 바지로 잘못 보지 않게)
        let yb = 0; for (let y = h - 1; y > 0 && !yb; y--) { let c = 0; for (let x = 0; x < w; x += 2) if (al[y * w + x] > 0.5) c++; if (c > w * 0.02) yb = y }
        let a = 0, b = 0; for (let y = Math.round(yb - h * 0.07); y <= yb; y++) for (let x = 0; x < w; x += 2) { const i = y * w + x; if (al[i] > 0.5) { a++; if (m.bottom[i] > 0.5) b++ } } pants = b > a * 0.6 }
      for (let i = 0; i < n; i++) { if (al[i] < 0.02) continue; const f = far(i), y = (i / w | 0) / h, k = smooth(0.07, 0.17, f); let e = 0
        if (slot !== 'shoes' && slot !== 'socks' && !(bibs && !worn)) e = Math.max(e, m.shoes[i] * k)
        if (slot === 'shoes' && !(area.legs > 0.01 && area.shoes > 0.01)) continue
        e = Math.max(e, Math.max(m.skin[i], m.arms[i], m.legs[i]) * (skinny(i) || slot === 'hat' ? 1 : 0) * smooth(0.05, 0.12, f), m.hair[i] * (slot === 'hat' ? k : area.hair > 0.004 && !low ? 1 : 0))
        if (low) { e = Math.max(e * (y > 0.6 ? 1 : 0), tb[i] ? 1 : 0); if (sure) e = Math.max(e, clamp((m.top[i] + m.arms[i] + m.skin[i] + m.hair[i] - cls[i]) * 1.6)) }
        else if (pants) e = Math.max(e, m.bottom[i] * k * (y > 0.45 ? 1 : 0))
        if (slot === 'hat') e = Math.max(e, skinny(i) ? smooth(0.12, 0.25, f) : 0)
        q[i] = e }
      q = guided(gray, q, w, h, 2, 3e-4); for (let i = 0; i < n; i++) al[i] *= 1 - smooth(0.25, 0.7, q[i])
      if (low) { const z = Math.max(3, Math.round(w * 0.012)), er = box(al, w, h, z), c = plane(n); for (let i = 0; i < n; i++) c[i] = er[i] > 0.9 ? 1 : 0; const di = box(c, w, h, z * 2); for (let i = 0; i < n; i++) if (di[i] < 0.01) al[i] = 0 } // 실처럼 가는 찌꺼기 지우기
    }
    let s = 0; for (let i = 0; i < n; i++) s += al[i]; if (s < n * 0.01 && cA > 0.02) al = cls
    if (slot === 'hat' && worn && !asHat && (cA * n > s * 0.5 || (cA > 0.012 && area.top + area.dress > 0.05))) al = cls
    if (worn && (slot === 'glasses' || slot === 'ring' || (slot === 'hat' && area.hair > 0.05 && cA < 0.05))) return { ok: false, why: '사람이 걸친 사진이라 따로 오려 내지 못했습니다. 상품만 나온 사진을 골라 주세요.' }
  }
  if (low && !worn && BIB.test(name)) { // 멜빵바지: 옆으로 늘어진 끈은 다리 폭을 잘못 재게 하므로 떼어 냄
    const z = Math.max(4, Math.round(w * 0.02)), er = box(al, w, h, z), c = plane(n); for (let i = 0; i < n; i++) c[i] = er[i] > 0.92 ? 1 : 0; const di = box(c, w, h, z + 3); for (let i = 0; i < n; i++) al[i] *= smooth(0.001, 0.02, di[i])
    const c2 = []; for (let y = 0; y < h; y++) { let q = 0; for (let x = 0; x < w; x++) if (al[y * w + x] > 0.5) q++; c2.push(q) } const mx = Math.max(...c2); let y = 0; while (y < h * 0.6 && c2[y] < mx * 0.38) y++; for (let i = 0; i < y * w; i++) al[i] = 0 // 어깨끈 조각
  }
  if (uniform && !transparent && !worn && !small && slot !== 'bag') { // 흰 바탕에 놓인 흰 줄무늬 옷: 줄이 바탕과 이어져 지워지면 소매가 토막 나므로, 위아래 줄 사이의 짧은 틈이 되풀이되는 세로줄은 메움
    let y0 = h, y1 = 0; for (let i = 0; i < n; i += 3) if (al[i] > 0.5) { const y = i / w | 0; if (y < y0) y0 = y; if (y > y1) y1 = y } const lim = (y1 - y0) * 0.045, fix = []; let cols = 0
    for (let x = 0; x < w; x++) { let last = -1, run = 0; const g = []; for (let y = y0; y <= y1; y++) if (al[y * w + x] > 0.5) { run++; if (run === 3) { if (last >= 0 && y - 2 - last > 2 && y - 2 - last <= lim) g.push([last, y - 2]); } if (run >= 3) last = y } else run = 0; if (g.length >= 3) { cols++; for (const q of g) fix.push([x, ...q]) } }
    if (cols > w * 0.02) { for (const [x, a, b] of fix) for (let y = a; y <= b; y++) al[y * w + x] = 1; const e = box(al, w, h, 1); for (const [x, a, b] of fix) for (let y = a; y <= b; y++) for (const q of [x - 1, x, x + 1]) if (q >= 0 && q < w) { const i = y * w + q; al[i] = Math.max(al[i] * 0.5, smooth(0.35, 0.7, e[i])) } }
  }
  if (slot !== 'glasses' && slot !== 'ring') al = keepBig(al, w, h, slot === 'shoes' || slot === 'socks' ? 0.3 : 0.18)
  if (!worn && !small && !low && slot !== 'muffler' && slot !== 'bag' && slot !== 'acc') { // 옷걸이 고리와 가는 실: 위쪽에서 폭이 아주 좁은 줄은 지움
    let wd = 0; const c = new Int32Array(h); for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) if (al[y * w + x] > 0.5) c[y]++; wd = Math.max(wd, c[y]) }
    let y = 0; while (y < h * 0.6 && c[y] < wd * 0.07) y++; for (let i = 0; i < y * w; i++) al[i] = 0
  }
  let geo = worn && slot === 'outer' ? unzip(d, al, w, h, pose, m.bottom) : null
  const open0 = !!geo
  if (slot === 'outer' && !geo) { // 앞이 열린 겉옷 안쪽의 안감: 비워서 안에 입은 옷이 보이게 함
    const v = [[], [], []]; for (let i = 0; i < n; i += 7) if (al[i] > 0.95) for (let k = 0; k < 3; k++) v[k].push(d[i * 4 + k])
    const T = v.map((q) => { q.sort((a, b) => a - b); return q[Math.floor(q.length * 0.55)] ?? 0 }); let a = w, b = 0, t = h, z = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (al[y * w + x] > 0.5) { a = Math.min(a, x); b = Math.max(b, x); t = Math.min(t, y); z = Math.max(z, y) }
    const c = (a + b) / 2, W = b - a, H = z - t, mk = plane(n), T2 = T[0] ** 2 + T[1] ** 2 + T[2] ** 2 || 1, far = (i, q) => Math.max(Math.abs(d[i * 4] - q[0]), Math.abs(d[i * 4 + 1] - q[1]), Math.abs(d[i * 4 + 2] - q[2]))
    const own = (i) => { const v = clamp((d[i * 4] * T[0] + d[i * 4 + 1] * T[1] + d[i * 4 + 2] * T[2]) / T2, 0.3, 1.06); return far(i, [T[0] * v, T[1] * v, T[2] * v]) } // 겉옷 색에서 떨어진 정도. 같은 색이 그늘져 어두워진 것은 겉옷으로 봄
    let I = null; { const B = new Map(); let all = 0; for (let y = Math.round(t + H * 0.14); y < t + H * 0.42; y += 2) for (let x = Math.round(c - W * 0.16); x <= c + W * 0.16; x += 2) { const i = y * w + x; if (al[i] < 0.5) continue; all++; if (own(i) < 30) continue; const k = (d[i * 4] >> 5) * 64 + (d[i * 4 + 1] >> 5) * 8 + (d[i * 4 + 2] >> 5), e = B.get(k) ?? [0, 0, 0, 0]; e[0]++; for (let q = 0; q < 3; q++) e[q + 1] += d[i * 4 + q]; B.set(k, e) } const e = [...B.values()].sort((a, b) => b[0] - a[0])[0]; if (e && e[0] > all * 0.07) { I = [e[1] / e[0], e[2] / e[0], e[3] / e[0]]; if (Math.max(...I.map((v, k) => Math.abs(v - T[k]))) < 70) I = null } } // 겉옷과 색이 거의 같으면 반만 비워져 더 어색하므로 그대로 둠
    // 안에 입은 옷(또는 안감)의 색
    const inside = (i, a) => { const o = own(i); return (far(i, T) > 70 && o > 40) || (I && o > 12 && far(i, I) < o * a) }
    for (let y = t; y <= z; y++) for (let x = Math.round(c - W * 0.24); x <= c + W * 0.24; x++) { const i = y * w + x; if (al[i] > 0.3 && inside(i, 1.5)) mk[i] = 1 }
    const big = keepBig(mk, w, h, 0.25), Q = []; let s = 0, rows = 0; for (let y = t; y <= z; y++) { let q = 0; for (let x = Math.round(c - W * 0.24); x <= c + W * 0.24; x++) q += big[y * w + x]; s += q; Q.push(q); if (q > W * 0.05) rows++ }
    // 열린 틈은 목에서 시작해 밑단까지 이어지거나 아래로 갈수록 좁아짐. 가슴 배색이나 무늬는 그렇지 않으므로 그대로 둠
    const part = (a, b) => { const v = Q.slice(Math.round(H * a), Math.max(Math.round(H * a) + 1, Math.round(H * b))); return v.reduce((x, y) => x + y, 0) / v.length }, on = Q.map((q, i) => (q > W * 0.05 ? i : -1)).filter((i) => i >= 0), fr = (on[0] ?? 0) / H, to = (on.at(-1) ?? 0) / H, len = to - fr
    const down = Q.slice(Math.round(H * 0.55), Math.round(H * 0.85)).filter((q) => q > W * 0.04).length > H * 0.15, vee = part(to - len * 0.33, to) < part(fr, fr + len * 0.33) * 0.62
    let rim = 0; for (let y = t; y < t + H * 0.3; y++) { let l = -1, r = -1; for (let x = a; x <= b; x++) if (al[y * w + x] > 0.5) { if (l < 0) l = x; r = x } if (l < 0) continue; let e = 0; for (let k = 0; k < 6; k++) { if (big[y * w + Math.min(l + k, w - 1)]) e |= 1; if (big[y * w + Math.max(r - k, 0)]) e |= 2 } if (e) rim++ } // 바깥 윤곽에 닿는 다른 색은 안감이 아니라 깃(털 깃, 배색 깃)
    const open = fr < 0.16 && ((down && rim < H * 0.2) || (vee && rim < H * 0.06))
    if (open && s > W * H * 0.035 && rows > H * (I ? 0.27 : 0.4)) { geo = al.slice(); const far2 = Math.max(3, Math.round(W * 0.07)), st = [], ds = new Uint8Array(n); for (let i = 0; i < n; i++) if (big[i] > 0.5) { ds[i] = 1; st.push(i) }
      for (let p = 0; p < st.length; p++) { const i = st[p], x = i % w; if (ds[i] > far2) continue; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !ds[j] && al[j] > 0.15 && (own(j) > 40 || inside(j, 1))) { const same = I && Math.abs(j % w - c) < W * 0.38 && own(j) > 12 && far(j, I) < Math.min(own(j) * 1.2, 45); ds[j] = ds[i] + (same ? 0 : 1); // 안쪽 옷과 같은 색이면 거리 제한 없이 이어 감
        big[j] = 1; st.push(j) } } // 안쪽 옷의 밝은 테두리가 겉옷에 묻어 남지 않게
      const e = box(box(big, w, h, 3), w, h, 2); for (let i = 0; i < n; i++) { if (e[i] > 0.02) geo[i] = 1; al[i] *= 1 - smooth(0.12, 0.42, e[i]) } }
  }
  const veil = new Uint8Array(n); if (worn && ['top', 'outer', 'dress', 'bottom', 'skirt'].includes(slot)) for (let y = 0; y < h; y++) { // 모델의 팔이나 손이 앞을 가린 자리는 옆 옷감으로 이음
    let last = -1, arm = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (al[i] > 0.5) { if (last >= 0 && x - last > 1 && arm > (x - last - 1) * 0.6) for (let q = last + 1; q < x; q++) { al[y * w + q] = 1; veil[y * w + q] = 1; if (geo) geo[y * w + q] = 1 } last = x; arm = 0 } else if (m.arms[i] > 0.5) arm++ } }
  if (worn && slot === 'outer' && pose) flank(al, m.arms, veil, geo, w, h, pose)
  if (worn && ['top', 'outer', 'dress'].includes(slot)) { // 모델의 팔이 옆구리를 덮은 사진: 팔 안쪽에서 끊긴 옆선을 위아래로 곧게 이음
    const E = [new Float32Array(h).fill(-1), new Float32Array(h).fill(-1)]; let ya = -1, yb = -1; for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (al[y * w + x] > 0.5) { if (a < 0) a = x; b = x } if (a < 0) continue; E[0][y] = a; E[1][y] = b; if (ya < 0) ya = y; yb = y } const Hh = yb - ya
    for (const k of [0, 1]) { const s = k ? 1 : -1, V = E[k], oc = (y) => { if (V[y] < 0) return false; let c = 0; for (let q = 1; q < 6; q++) { const x = V[y] + s * q; if (x >= 0 && x < w && m.arms[y * w + x] > 0.5) c++ } return c > 2 }
      for (let y = ya; y <= yb; y++) { if (!oc(y)) continue; let b = y, miss = 0; for (let q = y; q <= yb && miss < Hh * 0.025; q++) if (oc(q)) { b = q; miss = 0 } else miss++; let a = y; if (y > ya + Hh * 0.45) { y = b + 1; continue } for (let q = a; q < a + (b - a) * 0.7; q++) if (V[q] >= 0 && V[q + 1] >= 0 && (V[q] - V[q + 1]) * s > Hh * 0.035) a = q + 1; // 반팔은 소매가 끝난 아래부터
        if (a === y && a < ya + Hh * 0.2) { let best = Math.min(b, a + Math.round(Hh * 0.08)); for (let q = best; q < Math.min(b, a + (b - a) * 0.6, ya + Hh * 0.34); q++) if (V[q] >= 0 && (V[q] - V[best]) * s > 0) best = q; a = best } // 민소매의 진동 둘레는 그대로 두고 겨드랑이부터
        const y2 = Math.min(yb, b + Math.max(2, Math.round(Hh * 0.012))); if (b - a > Hh * 0.05 && V[y2] >= 0 && y2 > b) for (let q = a; q <= b; q++) { const t0 = V[a] + (V[y2] - V[a]) * (q - a) / (y2 - a), t = V[q] + s * Math.min((t0 - V[q]) * s, Hh * 0.09); let gap = 0; for (let x = Math.round(V[q]) + s; (t - x) * s >= 0; x += s) { const i = q * w + x; if (x < 0 || x >= w) break; if (al[i] < 0.5 && m.arms[i] < 0.3 && m.hair[i] < 0.5 && ++gap > 3) break; al[i] = 1; veil[i] = 1; if (geo) geo[i] = 1 } } y = b + 1 } } }
  let x0 = w, y0 = h, x1 = 0, y1 = 0, cover = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (al[y * w + x] > 0.5) { cover++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (cover < n * 0.0015) return { ok: false, why: worn && small ? '얼굴이나 몸에 걸친 사진이라 따로 오려 내지 못했습니다. 상품만 나온 사진을 골라 주세요.' : '사진에서 옷을 찾지 못했습니다. 옷만 나온 다른 사진을 골라 주세요.' }
  // 가장자리에 묻은 바탕색 빼기: 안쪽 색을 바깥으로 넓힘
  const inn = box(al, w, h, 1), core = plane(n), vb = box(Float32Array.from(veil), w, h, 2); for (let i = 0; i < n; i++) core[i] = inn[i] > 0.985 && vb[i] < 0.01 ? 1 : 0
  const f = fill(d, core, w, h), tex = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) { const a = al[i]; for (let k = 0; k < 3; k++) tex[i * 4 + k] = lerp(f[i * 3 + k], d[i * 4 + k] / 255, core[i] ? 1 : vb[i] > 0.01 ? 0 : smooth(0.86, 0.99, inn[i])) * a; tex[i * 4 + 3] = a }
  const g = { ok: true, slot, w, h, tex, al, geo, worn, uniform, bb: [x0, y0, x1, y1], cut: y1 >= h - 2 || y0 <= 1, area: cover / n, colors: palette(d, al, n) }
  let spine = null
  if (worn || poses.length) { let b = 0; for (const p of poses) { const s = trust(p, al, w, h, g.bb, slot); if (s > b) { b = s; spine = p } } if (b < 0.62) spine = null }
  if (slot === 'top' || slot === 'outer' || slot === 'dress') {
    let s = shapeTop(g, spine, gray, name)
    if (spine && !worn && (!s.slA || !s.slB) && !BARE.test(name)) s = shapeTop(g, null, gray, name) // 옷만 찍은 사진에서 소매를 못 찾았으면 자세 인식이 틀린 것
    Object.assign(g, s); g.hemSA = g.slA && hemLine(g, g.slA, -1); g.hemSB = g.slB && hemLine(g, g.slB, 1)
    if (worn && slot === 'outer' && !open0) for (const [q, k] of [[g.seams[0], 1], [g.seams[1], -1]]) if (q && g.hemY - q.ye < (g.bb[3] - g.bb[1]) * 0.16) { // 몸을 튼 사진: 팔 뒤로 돌아간 앞판은 밑단 쪽에 뾰족한 조각만 남으므로 소매 끝에서 정리
      const H = g.bb[3] - g.bb[1], xm = (g.tipA.x + g.tipB.x) / 2, V = k > 0 ? g.L : g.R, y2 = Math.round(q.ye - H * 0.14); let s = 0, c = 0
      for (let y = y2; y <= q.ye; y++) { let t = 2, x0 = V[y]; while (t < (xm - x0) * k && al[y * w + Math.round(x0 + k * t)] > 0.5) t++; s += t / Math.max(1, (xm - x0) * k); c++ }
      if (s / c < 0.42) for (let y = y2; y < h; y++) { const f = 1 - smooth(0, H * 0.02, y - y2); let in_ = false; for (let x = Math.round(y > q.ye + 2 ? (k > 0 ? g.bb[0] : g.bb[2]) : V[y] - 3 * k); (xm - x) * k > 0; x += k) { const i = y * w + x; if (!in_ && (x - V[y]) * k > (xm - V[y]) * k * 0.45) break; if (al[i] > 0.5) in_ = true; else if (in_ && al[i] < 0.05) break; if (al[i]) { al[i] *= f; for (let z = 0; z < 4; z++) tex[i * 4 + z] *= f } } }
    }
    if (worn) chips(g, d)
    if (worn && g.spx) { // 소매 끝과 밑단 바깥에 붙은 손·바지 조각: 가늘게 튀어나온 부분만 깎음
      const r = Math.max(2, Math.round(1.5 * g.spx)), er = box(al, w, h, r), c = plane(n); for (let i = 0; i < n; i++) c[i] = er[i] > 0.94 ? 1 : 0; const di = box(c, w, h, r), H = g.bb[3] - g.bb[1]
      for (let i = 0; i < n; i++) { const y = i / w | 0, x = i % w; if (!al[i] || y < g.hemY - H * 0.16 || (x > g.L[y] + 2 && x < g.R[y] - 2)) continue; const k = smooth(0.004, 0.03, di[i]); if (k < 1) { al[i] *= k; for (let z = 0; z < 4; z++) tex[i * 4 + z] *= k } } }
  }
  else if (slot === 'bottom' || slot === 'skirt') Object.assign(g, shapeBottom(g, spine, BIB.test(name)))
  if (worn && pose && ['top', 'outer', 'dress'].includes(slot)) { const T = Math.hypot((pose[23].x + pose[24].x - pose[11].x - pose[12].x) / 2, (pose[23].y + pose[24].y - pose[11].y - pose[12].y) / 2) || 1; g.sideOn = Math.abs(pose[11].x - pose[12].x) < T * 0.34 } // 어깨가 좁게 찍혔으면 옆으로 선 사진
  g.score = (g.sideOn ? 0.5 : 1) * (worn ? 0.55 : 1) * (uniform ? 1 : 0.8) * (g.cut ? 0.7 : 1) * clamp(cover / n / 0.12, 0.3, 1) * (g.doubt ? 0.6 : 1)
  return g
}

/** 입은 사진에서 겨드랑이와 옆구리에 함께 묻어 온 배경 조각: 옷 색과는 아주 다르고 바로 바깥의 배경과 같은 색이며 바깥과 이어진 곳만 뺌 */
function chips(g, d) {
  const { w, h, al, tex } = g, n = w * h, H = g.bb[3] - g.bb[1], sw = g.tipB.x - g.tipA.x, v = [[], [], []]; for (let y = Math.round(g.pitA.y); y < g.hemY; y += 3) for (let x = Math.round(g.L[y] + sw * 0.15); x < g.R[y] - sw * 0.15; x += 3) { const i = y * w + x; if (al[i] > 0.95) for (let k = 0; k < 3; k++) v[k].push(d[i * 4 + k]) }
  if (v[0].length < 60) return; const T = v.map((q) => { q.sort((a, b) => a - b); return q[q.length >> 1] }), far = (i, C) => Math.max(Math.abs(d[i * 4] - C[0]), Math.abs(d[i * 4 + 1] - C[1]), Math.abs(d[i * 4 + 2] - C[2])) / 255
  { let c = 0, m = 0; for (let y = Math.round(g.pitA.y); y < g.hemY; y += 4) for (let x = Math.round(g.L[y] + sw * 0.1); x < g.R[y] - sw * 0.1; x += 4) { const i = y * w + x; if (al[i] < 0.95) continue; m++; if (far(i, T) > 0.3) c++ } if (c > m * 0.04) return } // 무늬 옷은 그대로
  const a = Math.max(0, Math.round(g.pitA.y - H * 0.06)), b = Math.min(h - 1, Math.round(g.hemY - H * 0.08)), lim = sw * 0.14, ds = new Int16Array(n).fill(-1), q = [], from = []
  for (let y = a; y <= b; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (al[i] < 0.5 && (al[i - 1] >= 0.5 || al[i + 1] >= 0.5 || al[i - w] >= 0.5 || al[i + w] >= 0.5)) { const C = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]; ds[i] = 0; from[i] = C; q.push(i) } }
  const cut = []; for (let t = 0; t < q.length; t++) { const i = q[t], x = i % w, y = i / w | 0; if (ds[i] >= lim) continue; for (const j of [i - 1, i + 1, i - w, i + w]) { const X = j % w, Y = j / w | 0; if (ds[j] >= 0 || Y < a || Y > b || Math.abs(X - x) > 1 || al[j] < 0.5 || (X > g.L[Y] + sw * 0.16 && X < g.R[Y] - sw * 0.16)) continue; if (far(j, T) < 0.3 || far(j, from[i]) > 0.2) continue; ds[j] = ds[i] + 1; from[j] = from[i]; cut.push(j); q.push(j) } }
  if (cut.length < 4 || cut.length > g.area * n * 0.03) return; const M = plane(n); for (const i of cut) M[i] = 1; const s = box(M, w, h, 1.5); for (let i = 0; i < n; i++) if (s[i] > 0.01 && al[i] > 0) { const k = M[i] ? 0 : 1 - smooth(0.05, 0.5, s[i]) * (far(i, T) > 0.15 ? 1 : 0); al[i] *= k; for (let z = 0; z < 4; z++) tex[i * 4 + z] *= k }
}

const BARE = /조끼|베스트|민소매|나시|캐미솔|캐미|슬립(?!온)|홀터|튜브\s*탑|camisole|cami|halter|slip dress|슬리브리스|탱크|뷔스티에|vest|sleeveless|tank/i
const BIB = /멜빵|오버롤|overall|dungaree/i
const slot_ = (g) => g.slot !== 'bottom'
function palette(d, al, n) {
  const H = new Map(); let t = 0
  for (let i = 0; i < n; i += 3) if (al[i] > 0.97) { const k = ((d[i * 4] >> 5) << 6) | ((d[i * 4 + 1] >> 5) << 3) | (d[i * 4 + 2] >> 5), e = H.get(k) ?? [0, 0, 0, 0]; e[0]++; for (let z = 0; z < 3; z++) e[z + 1] += d[i * 4 + z]; H.set(k, e); t++ }
  const L = [...H.values()].sort((a, b) => b[0] - a[0]).map((e) => { const c = [e[1] / e[0], e[2] / e[0], e[3] / e[0]]; return { c, lab: rgb2lab(c[0] / 255, c[1] / 255, c[2] / 255), p: e[0] / t } })
  const o = []
  for (const q of L) { const s = o.find((z) => Math.hypot(z.lab[0] - q.lab[0], z.lab[1] - q.lab[1], z.lab[2] - q.lab[2]) < 20); if (s) { const T = s.p + q.p; s.lab = s.lab.map((v, k) => (v * s.p + q.lab[k] * q.p) / T); s.c = s.c.map((v, k) => (v * s.p + q.c[k] * q.p) / T); s.p = T } else o.push({ ...q }) }
  return o.sort((a, b) => b.p - a.p).slice(0, 4).filter((q) => q.p > 0.06).map((q) => ({ hex: '#' + q.c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), lab: q.lab.map((v) => Math.round(v * 10) / 10), p: Math.round(q.p * 100) / 100 }))
}

/** y줄에서 x를 품은 구간 */
function run(al, w, y, x, gap = 2) {
  const k = y * w; x = clamp(Math.round(x), 0, w - 1)
  if (al[k + x] < 0.5) { let f = -1; for (let q = 1; q < w * 0.12; q++) { if (x - q >= 0 && al[k + x - q] > 0.5) { f = x - q; break } if (x + q < w && al[k + x + q] > 0.5) { f = x + q; break } } if (f < 0) return null; x = f }
  let l = x, r = x, m = 0
  while (l > 0) { if (al[k + l - 1] > 0.5) { l--; m = 0 } else break }
  while (r < w - 1) { if (al[k + r + 1] > 0.5) { r++; m = 0 } else break }
  return [l, r]
}
const median = (v) => { v = [...v].sort((a, b) => a - b); return v[v.length >> 1] }
const soften = (v, r) => { const o = new Float32Array(v.length); for (let i = 0; i < v.length; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(v.length - 1, i + r); j++) { s += v[j]; c++ } o[i] = s / c } return o }
const topOf = (al, w, h, x, y0 = 0) => { x = clamp(Math.round(x), 0, w - 1); for (let y = Math.max(0, y0 | 0); y < h; y++) if (al[y * w + x] > 0.5) return y; return h - 1 }

function shapeTop(g, P, gray, name) {
  const { w, h } = g, [x0, y0, x1, y1] = g.bb, H = y1 - y0 + 1; let al = g.geo ?? g.al
  { // 앞이 열린 겉옷: 모양을 잴 때만 가운데 틈을 메움(그림에는 그대로 비움)
    const c = (x0 + x1) / 2, z = (x1 - x0) * 0.22, a2 = al.slice(); let k = 0
    for (let y = y0; y <= y1; y++) { let l = -1, r = -1; for (let x = Math.round(c); x > x0; x--) if (al[y * w + x] > 0.5) { l = x; break } for (let x = Math.round(c); x < x1; x++) if (al[y * w + x] > 0.5) { r = x; break } if (l >= 0 && r > l + 1 && c - l < z && r - c < z && y > y0 + H * 0.12) { for (let x = l; x <= r; x++) a2[y * w + x] = 1; k++ } }
    const lo = Math.round(c - (x1 - x0) * 0.27), hi = Math.round(c + (x1 - x0) * 0.27), mg = (x1 - x0) * 0.09
    if (g.slot === 'outer') for (let y = Math.round(y0 + H * 0.1); y <= y1; y++) { let s = -1; for (let x = lo; x <= hi; x++) { if (a2[y * w + x] > 0.5) { if (s >= 0 && x - s < mg && s > lo) { for (let q = s; q < x; q++) a2[y * w + q] = 1; k++ } s = -1 } else if (s < 0) s = x } }
    if (k > 3) al = a2
  }
  let ends = null, cx, tipA, tipB, pitA, pitB, hemY, slA = null, slB = null, spx = 0, doubt = false, seams = [null, null]
  if (P) {
    const A = P[11].x < P[12].x ? [11, 13, 15, 23] : [12, 14, 16, 24], B = A.map((i) => (i % 2 ? i + 1 : i - 1)), a = A.map((i) => P[i]), b = B.map((i) => P[i])
    const sh = { x: (a[0].x + b[0].x) / 2, y: (a[0].y + b[0].y) / 2 }, hp = { x: (a[3].x + b[3].x) / 2, y: (a[3].y + b[3].y) / 2 }, T = Math.max(20, hp.y - sh.y)
    spx = T / 48; cx = (y) => lerp(sh.x, hp.x, clamp((y - sh.y) / T, 0, 1.2))
    if (Math.abs(a[0].x - b[0].x) < T * 0.42) doubt = true // 옆모습
    const tip = (s, k) => { const x = s.x + k * 2.6 * spx; return { x, y: Math.min(s.y + 2 * spx, Math.max(topOf(al, w, h, s.x + k * 1.2 * spx, s.y - 9 * spx), s.y - 7 * spx)) } }
    tipA = tip(a[0], -1); tipB = tip(b[0], 1)
    pitA = { x: a[0].x + 1.2 * spx, y: a[0].y + T * 0.24 }; pitB = { x: b[0].x - 1.2 * spx, y: b[0].y + T * 0.24 }
    const v = []; for (let q = -0.55; q <= 0.55; q += 0.1) { const x = Math.round(cx(hp.y) + q * Math.abs(a[3].x - b[3].x)); if (x < 0 || x >= w) continue; for (let y = y1; y > sh.y; y--) if (al[y * w + x] > 0.5) { v.push(y); break } }
    hemY = v.length ? median(v) : y1
    const sleeve = (s, t, pit) => {
      const pts = [{ x: (t.x + pit.x) / 2, y: (t.y + pit.y) / 2 }, s[1], s[2]], L1 = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y), L2 = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y)
      if (s[1].v < 0.3) return null
      let last = 0, miss = 0; const N = 60
      for (let q = 0; q <= N; q++) { const z = (q / N) * (L1 + L2), k = z < L1 ? 0 : 1, f = k ? (z - L1) / (L2 || 1) : z / (L1 || 1), x = Math.round(lerp(pts[k].x, pts[k + 1].x, f)), y = Math.round(lerp(pts[k].y, pts[k + 1].y, f)); if (x >= 0 && y >= 0 && x < w && y < h && al[y * w + x] > 0.5) { last = z; miss = 0 } else if (++miss > 6) break }
      if (last < 4 * spx) return null
      const out = [pts[0]]; if (last > L1 + 2) { out.push(pts[1]); const f = clamp((last - L1) / (L2 || 1)); out.push({ x: lerp(pts[1].x, pts[2].x, f), y: lerp(pts[1].y, pts[2].y, f) }) } else { const f = last / L1; out.push({ x: lerp(pts[0].x, pts[1].x, f), y: lerp(pts[0].y, pts[1].y, f) }) }
      return { pts: out }
    }
    slA = sleeve(a, tipA, pitA); slB = sleeve(b, tipB, pitB)
    if (g.worn && !BARE.test(name)) { // 소매와 몸통의 경계가 사진에 뚜렷하면 자세 인식보다 그 선을 믿음(팔꿈치가 밖으로 크게 꺾인 자세는 제외)
      const sw = tipB.x - tipA.x, S = [[-1, tipA, pitA, slA, a], [1, tipB, pitB, slB, b]].map(([k, t, p, s, j]) => (s && (j[1].x - j[2].x) * k < sw * 0.3 ? armSeam(gray, al, w, h, k, p.y, hemY, sw, t.x, g.al, (y) => { const q = s.pts; let i = 0; while (i < q.length - 2 && y > q[i + 1].y) i++; return lerp(q[i].x, q[i + 1].x, clamp((y - q[i].y) / Math.max(1, q[i + 1].y - q[i].y))) }) : null))
      seams = S; const re = (q, t, p) => { const mid = (y) => ({ x: (q.X[y] + q.e[y]) / 2, y }), m = Math.round((q.ya + q.ye) / 2), z = q.ye - Math.max(4, Math.round((q.ye - q.ya) * 0.1)); p.x = q.X[Math.min(q.ye, q.ya + 2)]; return { pts: [{ x: (t.x + p.x) / 2, y: (t.y + p.y) / 2 }, mid(m), { x: mid(z).x + (mid(z).x - mid(m).x) * (q.ye - z) / Math.max(1, z - m), y: q.ye - 2 }] } }
      if (S[0]) slA = re(S[0], tipA, pitA); if (S[1]) slB = re(S[1], tipB, pitB) }
  } else {
    let s = 0, c = 0; for (let y = y0 + (H * 0.55 | 0); y <= y1; y++) for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { s += x; c++ }
    let X = c ? s / c : (x0 + x1) / 2; X = lerp(X, (x0 + x1) / 2, 0.5); cx = () => X
    const lw = [], rw = []; for (let y = y0 + (H * 0.72 | 0); y < y0 + H * 0.93; y++) { const r = run(al, w, y, X); if (r) { lw.push(X - r[0]); rw.push(r[1] - X) } }
    const low3 = (v) => { v = [...v].sort((a, b) => a - b); return v[Math.floor(v.length * 0.3)] }
    { // 소매가 몸통에 바짝 붙은 긴팔: 틈이 보이는 줄들로 몸통 폭을 다시 잼
      const L2 = [], R2 = []; for (let y = y0 + (H * 0.42 | 0); y < y0 + H * 0.93; y += 1) { const r = run(al, w, y, X); if (!r) continue; let a = false, b = false; for (let x = x0; x < r[0] - 1; x++) if (al[y * w + x] > 0.5) { a = true; break } for (let x = r[1] + 2; x <= x1; x++) if (al[y * w + x] > 0.5) { b = true; break } const mn = (x1 - x0) * 0.17; if (a && X - r[0] > mn) L2.push(X - r[0]); if (b && r[1] - X > mn) R2.push(r[1] - X) }
      if (L2.length > H * 0.06) { lw.length = 0; lw.push(...L2) } if (R2.length > H * 0.06) { rw.length = 0; rw.push(...R2) }
      if (L2.length > H * 0.06 && R2.length <= H * 0.06) { rw.length = 0; rw.push(...L2) } if (R2.length > H * 0.06 && L2.length <= H * 0.06) { lw.length = 0; lw.push(...R2) }
    }
    let hl = Math.max((x1 - x0) * 0.17, lw.length ? low3(lw) : (x1 - x0) / 2), hr = Math.max((x1 - x0) * 0.17, rw.length ? low3(rw) : hl)
    const longName = /긴팔|롱슬리브|블라우스|blouse|니트|스웨터|맨투맨|스웨트|스웻|후드|셔츠(?!.*반팔)|자켓|재킷|쟈켓|블레이저|코트|트렌치|패딩|푸퍼|점퍼|잠바|가디건|카디건|블루종|파카|집업|무스탕|바람막이|윈드|아노락|야상|플리스|후리스|long|sweat|hood|jacket|coat|knit|blazer|parka|fleece/i.test(name) && !/반팔|숏\s*슬리브|티셔츠/i.test(name) && !BARE.test(name)
    { // 밑단보다 길게 내려온 바깥쪽은 소매: 그 경계가 몸통 옆선
      const yb = (x) => { x = clamp(Math.round(x), 0, w - 1); for (let y = y1; y > y0; y--) if (al[y * w + x] > 0.5) return y; return y0 }, mid = median([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((q) => yb(X + q * (x1 - x0) / 2))), W2 = (x1 - x0) / 2
      for (const k of [-1, 1]) { let e = 0; for (let t = 0.4; t < 1; t += 0.01) if (yb(X + k * t * W2) > mid + H * 0.03) { e = t; break } if (e) { if (k < 0) hl = Math.min(hl, e * W2) ; else hr = Math.min(hr, e * W2) } }
      if (Math.min(hl, hr) < Math.max(hl, hr) * 0.8) hl = hr = Math.min(hl, hr)
    }
    if (Math.min(hl, hr) > (x1 - x0) * 0.36) { // 롱코트처럼 소매가 중간에서 끝나는 옷: 바깥 윤곽이 안쪽으로 꺾이는 줄
      const ext = (y) => { let a = -1, b = -1; for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { if (a < 0) a = x; b = x } return [a, b] }, D = Math.max(3, Math.round(H * 0.025)); let best = [0, 0]
      for (let y = Math.round(y0 + H * 0.28); y < y0 + H * 0.88; y++) { const a = ext(y - D), b = ext(y + D); if (a[0] < 0 || b[0] < 0) continue; const j = Math.min(b[0] - a[0], a[1] - b[1]); if (j > best[0]) best = [j, y] }
      if (best[0] > (x1 - x0) * 0.035) { const y = best[1] + D, e = ext(y); ends = { y, l: e[0], r: e[1] }; hl = (X - e[0]) * 0.88; hr = (e[1] - X) * 0.88 }
    }
    if (!ends && longName && (x1 - x0) / H > 0.6 && hl + hr > (x1 - x0) * 0.86) { hl *= 0.64; hr *= 0.64 } // 틈이 전혀 없으면 비율로
    // 몸통과 소매 사이에 틈이 실제로 보이면, 그 틈이 끝나는 꼭대기가 겨드랑이(허리보다 넓은 엉덩이를 겨드랑이로 잘못 보지 않게)
    const split = (y, k) => { const r = run(al, w, y, X); if (!r) return false; let c = 0; for (let x = k < 0 ? r[0] - 2 : r[1] + 2; x >= x0 && x <= x1; x += k) if (al[y * w + x] > 0.5 && ++c > 3) return true; return false }
    const pit = (k, hw) => {
      let y = y0 + (H * 0.8 | 0); for (; y > y0 + H * 0.12; y--) { const r = run(al, w, y, X); if (!r) continue; if ((k < 0 ? X - r[0] : r[1] - X) > hw * 1.16) break } if (y <= y0 + H * 0.12) return null
      if (!ends && y > y0 + H * 0.42) { let q = y, c = 0; while (q > y0 + H * 0.3 && !split(q, k)) q--; for (let z = q; z > y0 + H * 0.12; z--) { if (split(z, k)) { c++; q = z } else if (q - z > H * 0.012) break } if (c > H * 0.1 && q < y0 + H * 0.5) { const r = run(al, w, Math.min(y1, q + Math.round(H * 0.012)), X); return { x: r ? (k < 0 ? r[0] : r[1]) : X + k * hw, y: Math.max(q, y0 + H * 0.16), seen: true } } }
      return { x: X + k * hw * 1.0, y: Math.min(y + 2, y0 + H * 0.42) } }
    pitA = pit(-1, hl); pitB = pit(1, hr); if (ends) { const y = y0 + (ends.y - y0) * 0.5; pitA = { x: X - hl * 0.92, y }; pitB = { x: X + hr * 0.92, y } }
    const none = !pitA && !pitB; if (!pitA) pitA = pitB ? { x: 2 * X - pitB.x, y: pitB.y } : { x: X - hl, y: y0 + H * 0.32 }; if (!pitB) pitB = { x: 2 * X - pitA.x, y: pitA.y }
    const py = clamp((pitA.y + pitB.y) / 2, y0 + H * 0.16, y0 + H * 0.6); pitA.y = pitB.y = py
    const tip = (p, k, hw) => { const x = p.x - k * hw * (none ? 0.06 : 0.02); return { x, y: topOf(al, w, h, x) } }
    tipA = tip(pitA, -1, hl); tipB = tip(pitB, 1, hr); hemY = y1
    if (pitA.seen && pitB.seen) { const D = Math.max(3, Math.round((x1 - x0) * 0.03)), out = (k, t, p) => { const hw = Math.abs(p.x - X); for (let q = hw * 0.98; q < hw * 1.26; q++) { const a = topOf(al, w, h, X + k * q), b = topOf(al, w, h, X + k * (q + D)); if (a == null || b == null || b - a > D * 0.85) return q } return hw * 1.1 }, e = (out(-1, tipA, pitA) + out(1, tipB, pitB)) / 2; for (const [t, k] of [[tipA, -1], [tipB, 1]]) { t.x = X + k * e; t.y = topOf(al, w, h, t.x) } } // 어깨 끝: 완만하던 윤곽이 가팔라지는 곳
    if (BARE.test(name)) { // 소매 없는 옷: 어깨 끝은 바깥 윤곽이 처음 멈추는 곳, 겨드랑이는 몸통 폭에 다시 닿는 곳
      const [f0, f1] = g.slot === 'dress' ? [0.3, 0.42] : [0.5, 0.8], D = Math.max(3, Math.round(H * 0.04)), ext = (k) => { const e = new Float32Array(h); for (let y = y0; y <= y1; y++) { let v = -1; if (k < 0) { for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { v = X - x; break } } else for (let x = x1; x >= x0; x--) if (al[y * w + x] > 0.5) { v = x - X; break } e[y] = v } return e }
      for (const k of [-1, 1]) { const e = ext(k), bw = median([...e.slice(Math.round(y0 + H * f0), Math.round(y0 + H * f1))]); let ty = 0, py2 = 0
        for (let y = y0; y < y0 + H * 0.5; y++) if (e[y] > bw * 0.45 && e[Math.min(h - 1, y + D)] - e[y] < D * 0.3) { ty = y; break }
        if (!ty) continue; for (let y = ty + D; y < y0 + H * 0.6; y++) if (e[y] >= bw * 0.96) { py2 = y; break }
        if (!py2 || py2 - ty < H * 0.08) py2 = ty + H * 0.26
        const T = { x: X + k * e[ty] * 0.97, y: topOf(al, w, h, X + k * e[ty] * 0.95) }, Q = { x: X + k * bw * 0.98, y: py2 }; if (k < 0) { tipA = T; pitA = Q } else { tipB = T; pitB = Q } }
      const q = (pitA.y + pitB.y) / 2; pitA.y = pitB.y = q
    }
    { const v = []; for (let q = -0.6; q <= 0.6; q += 0.1) { const x = Math.round(X + q * hl); for (let y = y1; y > y0; y--) if (al[y * w + x] > 0.5) { v.push(y); break } } if (v.length) hemY = median(v) }
    const sleeve = (t, p, k) => {
      const c0 = { x: (t.x + p.x) / 2, y: (t.y + p.y) / 2 }; let mx = 0; const L = []
      { // 진동선 바깥에서 이어진 곳만 소매로 봄(몸통 옆선이나 퍼진 치맛자락은 아님)
        const far = (y) => { if (k < 0) { for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) return p.x - x } else for (let x = x1; x >= x0; x--) if (al[y * w + x] > 0.5) return x - p.x; return -1 }; let jump = Math.round(p.y); { const s = Math.max(3, Math.round(H * 0.012)), lim = (x1 - x0) * 0.03; for (let y = Math.round(p.y - H * 0.02); y < y1 - s; y++) if (far(y) > lim && far(y) - far(y + s) > lim) jump = y + s } // 몸통에 붙은 소매가 끝나는 줄: 바깥 윤곽이 안쪽으로 뚝 들어가는 곳
        const dx = p.x - t.x, dy = p.y - t.y, al2 = Math.hypot(dx, dy) || 1, m2 = (x1 - x0) * 0.02, sd = (x, y) => ((x - t.x) * dy - (y - t.y) * dx) / al2 * -k, side = new Float32Array(h).fill(NaN), lim = (y) => { if (side[y] === side[y]) return side[y]; const r = run(al, w, y, X), e = r ? (k < 0 ? p.x - r[0] : r[1] - p.x) : 0; let gap = false; if (r) { let c = 0; for (let x = k < 0 ? r[0] - 2 : r[1] + 2; x >= x0 && x <= x1; x += k) if (al[y * w + x] > 0.5) { if (++c > 3) { gap = true; break } } } return (side[y] = gap ? Math.max(m2, e + 1) : y <= jump ? m2 : 1e9) } /* 몸통 옆선: 소매와 떨어져 있으면 실제 윤곽, 붙어 있으면 겨드랑이에서 곧게 */, can = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && al[y * w + x] > 0.5 && !(ends && y > ends.y) && (y > p.y ? (p.x - x) * -k > lim(y) : sd(x, y) < -1), seen = new Uint8Array(w * h), st = []
        for (let y = Math.max(y0, Math.round(t.y)); y < p.y; y++) for (let x = k < 0 ? x0 : Math.round(Math.min(t.x, p.x)); x <= (k < 0 ? Math.max(t.x, p.x) : x1); x++) if (can(x, y) && !seen[y * w + x]) { seen[y * w + x] = 1; st.push(y * w + x) }
        for (let q = 0; q < st.length; q++) { const i = st[q], x = i % w, y = i / w | 0; for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (can(a, b) && !seen[b * w + a]) { seen[b * w + a] = 1; st.push(b * w + a) } }
        for (let q = 0; q < st.length; q += 3) { const x = st[q] % w, y = st[q] / w | 0, e = Math.hypot(x - t.x, y - t.y); L.push([x, y, e]); if (e > mx) mx = e } }
      if (mx < Math.hypot(t.x - p.x, t.y - p.y) * 0.45 || L.length < 30) return null
      const at = (a, b) => { let sx = 0, sy = 0, c = 0; for (const q of L) if (q[2] >= a * mx && q[2] <= b * mx) { sx += q[0]; sy += q[1]; c++ } return c ? { x: sx / c, y: sy / c } : null }
      const e = at(0.9, 1), m = at(0.5, 0.62); if (!e) return null
      const q = Math.hypot(e.x - c0.x, e.y - c0.y), f = mx / Math.max(q, mx * 0.7); const end = { x: c0.x + (e.x - c0.x) * Math.min(1.08, f), y: c0.y + (e.y - c0.y) * Math.min(1.08, f) }
      return { pts: m && mx > Math.hypot(t.x - p.x, t.y - p.y) * 1.75 ? [c0, m, end] : [c0, end] }
    }
    if (!none) { slA = sleeve(tipA, pitA, -1); slB = sleeve(tipB, pitB, 1) }
  }
  if (P) { const S = Math.abs(P[23].y - P[11].y); if (P[25].v > 0.5 && P[26].v > 0.5 && Math.min(P[25].y - P[23].y, P[26].y - P[24].y) < S * 0.45 && slot_(g)) doubt = true; const lo = Math.min(P[11].x, P[12].x) + 4 * spx, hi = Math.max(P[11].x, P[12].x) - 4 * spx; if ([15, 16].some((i) => P[i].v > 0.5 && P[i].x > lo && P[i].x < hi && P[i].y < P[23].y)) doubt = true }
  if (BARE.test(name)) slA = slB = null // 소매 없는 옷에서 진동 둘레를 소매로 잘못 보지 않게
  // 옆선
  const L = new Float32Array(h), R = new Float32Array(h)
  let pl = pitA.x, pr = pitB.x; const sm0 = H * 0.04
  // 반팔처럼 소매가 겨드랑이께에서 끝난 옷: 그 아래 곧은 바깥선은 소매가 아니라 몸통 옆선이므로, 바로 그 선까지 몸통으로 봄
  const endAt = [[-1, pitA], [1, pitB]].map(([k, p]) => { const sw = tipB.x - tipA.x, ext = (y) => { if (k < 0) { for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) return x } else for (let x = x1; x >= x0; x--) if (al[y * w + x] > 0.5) return x; return NaN }; for (let y = Math.round(p.y - 2); y < p.y + H * 0.08; y++) { let a = Infinity, b = -Infinity, ok = true; for (let q = y; q < Math.min(y + H * 0.12, hemY - H * 0.05, h); q++) { const e = ext(q); if (!(Math.abs(e - p.x) < sw * 0.1)) { ok = false; break } a = Math.min(a, e); b = Math.max(b, e) } if (ok && b - a < sw * 0.035) return y } return Infinity })
  const X0 = (y, k) => { const p = k < 0 ? pitA : pitB, s = k < 0 ? slA : slB; return s ? p.x + k * (y >= endAt[k < 0 ? 0 : 1] ? (tipB.x - tipA.x) * 0.1 : H * 0.04 * clamp((y - p.y) / (H * 0.2))) : k * 1e6 }
  for (let y = 0; y < h; y++) {
    if (y > hemY - H * 0.045) { L[y] = pl; R[y] = pr; continue }
    if (y <= pitA.y) { const t = clamp((y - tipA.y) / Math.max(1, pitA.y - tipA.y)); L[y] = lerp(tipA.x, pitA.x, t); R[y] = lerp(tipB.x, pitB.x, t); continue }
    const r = y <= y1 ? run(al, w, y, cx(y)) : null; let l = r ? r[0] : pl, q = r ? r[1] : pr
    if (P) { const lim = (s, e) => { if (!s) return e; for (let i = 0; i < s.pts.length - 1; i++) { const a = s.pts[i], b = s.pts[i + 1]; if (y >= a.y && y <= b.y) return lerp(a.x, b.x, (y - a.y) / Math.max(1, b.y - a.y)) } return e }; const la = lim(slA, -1e9), lb = lim(slB, 1e9); // 소매 폭은 바깥쪽 윤곽까지의 거리로 잼: 몸통 옆선이 소매 안쪽을 침범하지 않게
      const ow = (c, k) => { if (!g.worn) return 3.4 * spx; let e = 0; for (let t = 0; t < 14 * spx; t++) { const x = Math.round(c + k * t); if (x < 0 || x >= w || y > y1 || al[y * w + x] < 0.5) break; e = t } return clamp(e * 0.95, 3.4 * spx, 9 * spx) }
      if (la > -1e8) l = Math.max(l, Math.min(la + ow(la, -1), cx(y) - 9 * spx)); if (lb < 1e8) q = Math.min(q, Math.max(lb - ow(lb, 1), cx(y) + 9 * spx)) }
    if (ends && y < ends.y) { const t = clamp((y - pitA.y) / Math.max(1, ends.y - pitA.y)); l = lerp(pitA.x, ends.l, t); q = lerp(pitB.x, ends.r, t) } else if (!P && !ends) { l = Math.max(l, X0(y, -1)); q = Math.min(q, X0(y, 1)) }
    if (!slA && !slB && y <= y1) { let a = -1, b = -1; for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { if (a < 0) a = x; b = x } if (a >= 0) { l = a; q = b } }
    const step = H * 0.02; l = clamp(l, pl - step, pl + step); q = clamp(q, pr - step, pr + step); pl = l; pr = q; L[y] = l; R[y] = q
  }
  for (const [q, V, k] of [[seams[0], L, -1], [seams[1], R, 1]]) if (q) { for (let y = q.ya; y <= q.ye; y++) V[y] = q.X[y]; const D = Math.round(H * 0.03), v = q.X[q.ye]; for (let y = q.ye + 1; y < h; y++) V[y] = hemY - q.ye > H * 0.16 && y > q.ye + D && y < hemY - H * 0.02 && q.e[y] > 0 ? clamp(q.e[y], v - sm0, v + sm0) : V[y - 1] }
  if (P) { // 입은 사진: 앞판이 한쪽만 길게 내려온 줄에서 좌우 끝이 안으로 튀면 옷이 지그재그로 늘어나므로, 옆선은 천천히만 바뀌게 함
    const a = Math.round(clamp(pitA.y, 0, h - 1)), b = Math.round(clamp(hemY, a + 1, h - 1)), rr = Math.max(2, Math.round(H * 0.045))
    for (const [V, k, q0] of [[L, -1, seams[0]], [R, 1, seams[1]]]) { const src = V.slice(); for (let y = a; y <= b; y++) { const q = []; for (let z = Math.max(a, y - rr); z <= Math.min(b, y + rr); z++) q.push(src[z]); q.sort((m, n) => m - n); V[y] = q[q.length >> 1] }
      if (!q0) for (let y = a + 1; y < h; y++) { const t = (y - a) / (b - a), inn = t > 0.6 ? 0.1 : 0.34, v = (V[Math.min(y, b)] - V[y - 1]) * k; V[y] = V[y - 1] + k * clamp(v, -inn, t > 0.6 ? 0.25 : 0.5) } }
    const s5 = Math.round(H * 0.05), l2 = soften(L, s5), r2 = soften(R, s5); for (let y = a + s5; y < h; y++) { L[y] = l2[y]; R[y] = r2[y] }
  }
  const sm = Math.max(2, Math.round(H * 0.012)), o = { seams: seams, shape: 'top', endY: ends ? ends.y : 0, tipA, tipB, pitA, pitB, hemY, slA, slB, L: soften(L, sm), R: soften(R, sm), spx, doubt }
  // 목: 어깨선이 가파르게 바뀌는 곳
  const sw = tipB.x - tipA.x, X = (tipA.x + tipB.x) / 2, hood = /후드|hood/i.test(name)
  const yt = (x) => topOf(al, w, h, x, P ? Math.min(tipA.y, tipB.y) - sw * 0.6 : 0)
  const side = (k) => {
    if (hood && !P) { for (let y = y0; y < pitA.y; y++) { const r = run(al, w, y, X); if (r && (r[1] - r[0]) > sw * 0.72) { const q = Math.max(y0, y - 3), z = run(al, w, q, X) ?? r; return { x: clamp(k < 0 ? z[0] : z[1], X - sw * 0.3, X + sw * 0.3), y: q } } } }
    let best = null; for (let t = 0.1; t < 0.36; t += 0.01) { const x = X + k * t * sw, y = yt(x) + (Math.abs(t - 0.19) * sw * 0.12); if (!best || y < best.s) best = { x, y: yt(x), s: y } } return best
  }
  o.neckA = side(-1); o.neckB = side(1)
  o.hsp = (o.neckA.y + o.neckB.y) / 2
  { // 몸을 튼 사진: 왼쪽과 오른쪽의 어깨·밑단 높이, 앞 중심이 치우친 정도(옮길 때 바로 세움)
    const lowAt = (k) => { const yb = Math.round(clamp(hemY - H * 0.06, 0, h - 1)), c = (o.L[yb] + o.R[yb]) / 2, e = k < 0 ? o.L[yb] : o.R[yb], v = []; for (let t = 0.35; t <= 0.9; t += 0.05) { const x = Math.round(lerp(c, e, t)); if (x < 0 || x >= w) continue; for (let y = Math.min(y1, Math.round(hemY + H * 0.16)); y > hemY - H * 0.2; y--) if (al[y * w + x] > 0.5) { v.push(y); break } } return v.length > 4 ? median(v) : hemY }
    const tl = tipA.y - tipB.y, nl = o.neckA.y - o.neckB.y, q = P && g.worn ? 1 : 0, q1 = q || (g.worn && tl * nl > 0 && Math.min(Math.abs(tl), Math.abs(nl)) > H * 0.025 ? 1 : 0) /* 자세를 못 찾은 착용 사진도 목과 어깨가 같은 쪽으로 기울었으면 세움 */, la = lowAt(-1), lb = lowAt(1), lim = H * 0.13, nk = o.hsp; o.hspA = nk + q1 * clamp(o.neckA.y - nk, -lim, lim); o.hspB = nk + q1 * clamp(o.neckB.y - nk, -lim, lim); o.hemA = hemY + q * clamp(la - hemY, -lim, lim); o.hemB = hemY + q * clamp(lb - hemY, -lim, lim)
    o.turn = q1 * clamp(((o.neckA.x + o.neckB.x) / 2 - (tipA.x + tipB.x) / 2) / Math.max(1, sw / 2), -0.34, 0.34); if (Math.abs(o.turn) < 0.05) o.turn = 0
  }
  if (!P) { // 바닥에 펴 놓은 옷: 앞 목선 위쪽(뒷목 안쪽)을 파내 목이 보이게 함
    const hw = Math.max(sw * 0.1, (o.neckB.x - o.neckA.x) / 2 * 0.94), xc = (o.neckA.x + o.neckB.x) / 2
    const prior = /터틀|폴라|목폴라|하이넥|turtle/i.test(name) ? 0.05 : /브이|v넥|v-neck|가디건|cardigan/i.test(name) ? 1.5 : /셔츠|남방|블라우스|카라|폴로|polo/i.test(name) && !/티셔츠/.test(name) ? 0.55 : hood ? 1.15 : g.slot === 'outer' ? 1.1 : 0.85
    let best = [0, prior], q = []
    for (let dd = 0.1; dd < 2; dd += 0.05) {
      let s = 0, c = 0
      for (let u = -0.8; u <= 0.8; u += 0.05) { const x = Math.round(xc + u * hw), y = o.hsp + dd * hw * Math.sqrt(1 - u * u), a = Math.round(y - 2), b = Math.round(y + 2); if (a < 0 || b >= h || x < 0 || x >= w || al[a * w + x] < 0.5 || al[b * w + x] < 0.5) continue; s += gray[b * w + x] - gray[a * w + x]; c++ }
      const e = c > 12 ? Math.abs(s / c) * Math.exp(-(((dd - prior) / 0.38) ** 2)) : 0; q.push(e); if (e > best[0]) best = [e, dd]
    }
    o.neckDepth = best[0] > 0.02 ? best[1] : prior; o.neckHalf = hw; o.neckX = xc
  }
  return o
}

/** 목선 깊이를 바꿔 다시 파냄 */
export function carve(g, extra = 0) {
  if (g.worn || g.shape !== 'top') return g.tex
  const { w, h, tex, neckHalf: hw, neckX: xc, hsp } = g, t = tex.slice(), D = Math.max(0.02, g.neckDepth + extra) * hw
  const y1 = Math.min(h - 1, Math.ceil(hsp + D + 3))
  for (let y = 0; y <= y1; y++) for (let x = Math.max(0, Math.floor(xc - hw)); x <= Math.min(w - 1, xc + hw); x++) {
    const u = (x - xc) / hw, e = hsp + D * Math.sqrt(Math.max(0, 1 - u * u)), k = clamp(y - e + 0.5) ; if (k < 1) for (let z = 0; z < 4; z++) t[(y * w + x) * 4 + z] *= k
  }
  return t
}

function shapeBottom(g, P, bib) {
  const { w, h, al, slot } = g, [x0, y0, x1, y1] = g.bb, H = y1 - y0 + 1
  const wid = []; for (let y = y0; y <= y1; y++) { let a = -1, b = -1; for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { if (a < 0) a = x; b = x } wid.push([a, b]) }
  const mw = median(wid.slice(0, Math.max(3, H * 0.3 | 0)).map((q) => q[1] - q[0])); let wy = 0; while (wy < H * 0.2 && wid[wy][1] - wid[wy][0] < mw * 0.6) wy++
  if (bib) { // 멜빵바지: 가슴받이 아래, 폭이 넓어지는 줄이 허리
    const m2 = median(wid.slice(Math.round(H * 0.4), Math.round(H * 0.55)).map((q) => q[1] - q[0])); for (wy = Math.round(H * 0.12); wy < H * 0.42 && wid[wy][1] - wid[wy][0] < m2 * 0.86; wy++); if (wy >= H * 0.42 || wy <= Math.round(H * 0.12)) wy = Math.round(H * 0.28)
  }
  const waistY = y0 + wy, legs = slot !== 'skirt'
  let hipX = null, knee = null
  if (P) hipX = (P[23].x + P[24].x) / 2
  const topMid = median(wid.slice(wy, wy + Math.max(3, H * 0.12 | 0)).map((q) => (q[0] + q[1]) / 2))
  // 가랑이: 가운데가 갈라지기 시작하는 줄
  let crotch = 0; const gapAt = (y) => { const [a, b] = wid[y - y0], c = hipX ?? topMid, z = (b - a) * 0.3; let best = null, s = -1; for (let x = Math.max(a, Math.round(c - z - 4)); x <= Math.min(b, c + z + 4); x++) { if (al[y * w + x] < 0.5) { if (s < 0) s = x } else if (s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x - 1]; s = -1 } } return best && best[1] - best[0] >= 1 ? best : null }
  if (legs) { let k = 0; for (let y = y0 + (H * 0.12 | 0); y < y1 - H * 0.03; y++) { if (gapAt(y)) { if (++k > Math.max(4, H * 0.025)) { crotch = y - k; break } } else k = 0 } }
  const seen = !!crotch
  if (legs && !crotch) crotch = P ? (P[23].y + P[24].y) / 2 + (P[11] ? Math.abs((P[23].y + P[24].y) / 2 - (P[11].y + P[12].y) / 2) * 0.12 : H * 0.05) : waistY + H * (H / mw < 1.7 ? 0.62 : 0.3)
  if (legs) crotch = clamp(crotch, waistY + H * 0.1, waistY + H * 0.8)
  const OA = new Float32Array(h), OB = new Float32Array(h), IA = new Float32Array(h), IB = new Float32Array(h); let c0 = topMid
  let last = null
  for (let y = 0; y < h; y++) {
    const q = wid[clamp(y, waistY, y1) - y0], a = q[0] < 0 ? OA[y - 1] ?? x0 : q[0], b = q[1] < 0 ? OB[y - 1] ?? x1 : q[1]; OA[y] = a; OB[y] = b
    if (!legs) { IA[y] = IB[y] = (a + b) / 2; continue }
    if (y <= crotch) { IA[y] = IB[y] = NaN; continue }
    const z = y <= y1 ? gapAt(y) : null; if (z) last = z
    IA[y] = z ? z[0] - 0.5 : last ? last[0] : (a + b) / 2; IB[y] = z ? z[1] + 0.5 : last ? last[1] : (a + b) / 2
  }
  if (legs) { const cy = Math.min(h - 1, Math.round(crotch) + 2), cxx = (IA[cy] + IB[cy]) / 2; for (let y = 0; y <= crotch; y++) { const t = clamp((y - waistY) / Math.max(1, crotch - waistY)); IA[y] = IB[y] = lerp(topMid, cxx, t) } }
  { const e = Math.round(y1 - H * 0.035); for (let y = e + 1; y < h; y++) { OA[y] = OA[e]; OB[y] = OB[e]; IA[y] = IA[e]; IB[y] = IB[e] } }
  const s = Math.max(2, Math.round(H * 0.01)); let hemA = y1, hemB = y1
  if (legs) { for (let y = y1; y > crotch; y--) { let a = 0, b = 0; for (let x = x0; x <= x1; x++) if (al[y * w + x] > 0.5) { if (x < (IA[y] + IB[y]) / 2) a++; else b++ } if (a > 2 && hemA === y1 && !g._a) { hemA = y; g._a = 1 } if (b > 2 && !g._b) { hemB = y; g._b = 1 } if (g._a && g._b) break } }
  return { shape: 'bottom', legs, waistY, crotch, seen, hemA, hemB, OA: soften(OA, s), OB: soften(OB, s), IA: soften(IA, s), IB: soften(IB, s), doubt: P && Math.abs(P[23].x - P[24].x) < H * 0.05 }
}

/** 소매 끝단의 위·아래 모서리와, 소매 축에 대한 기울기(tan). 펴서 찍은 반팔은 끝단이 비스듬함 */
function hemLine(g, sl, k) {
  const { w, h } = g, al = g.geo ?? g.al, P = sl.pts, tip = k < 0 ? g.tipA : g.tipB, pit = k < 0 ? g.pitA : g.pitB, E = P.at(-1), S = P.length > 2 && Math.hypot(E.x - P[0].x, E.y - P[0].y) > Math.hypot(tip.x - pit.x, tip.y - pit.y) * 1.6 ? P.at(-2) : P[0], l = Math.hypot(E.x - S.x, E.y - S.y) || 1, u = [(E.x - S.x) / l, (E.y - S.y) / l]; let nr = [-u[1], u[0]]
  if (nr[0] * (tip.x - pit.x) + nr[1] * (tip.y - pit.y) < 0) nr = [-nr[0], -nr[1]] // 어깨 쪽이 +
  const half = Math.max(4, Math.abs((tip.x - pit.x) * nr[0] + (tip.y - pit.y) * nr[1]) / 2), ax = pit.x - tip.x, ay = pit.y - tip.y, al2 = Math.hypot(ax, ay) || 1, out = (x, y) => ((x - tip.x) * ay - (y - tip.y) * ax) / al2 * (k < 0 ? -1 : 1) // 진동선 바깥으로 나간 거리
  const sg = Math.sign(out(E.x, E.y)) || 1, R = half * 2.1; let A = null, B = null
  for (let y = Math.max(0, E.y - R * 1.5 | 0); y < Math.min(h, E.y + R * 1.5); y++) for (let x = Math.max(0, E.x - R * 1.5 | 0); x < Math.min(w, E.x + R * 1.5); x++) {
    if (al[y * w + x] < 0.5) continue; if (out(x, y) * sg < half * 0.12) continue; { const mg = 1 + (g.R[y] - g.L[y]) * 0.03; if (y > pit.y && (k < 0 ? x > g.L[y] - mg : x < g.R[y] + mg)) continue }
    const dx = x - E.x, dy = y - E.y, a = dx * u[0] + dy * u[1], b = dx * nr[0] + dy * nr[1]; if (Math.abs(b) > R || a < -R) continue; const s1 = a + 0.85 * b, s2 = a - 0.85 * b
    if (!A || s1 > A.s) A = { s: s1, x, y, a, b }; if (!B || s2 > B.s) B = { s: s2, x, y, a, b }
  }
  if (!A || !B || A.b - B.b < half * 0.5) return null
  return { tan: clamp((A.a - B.a) / (A.b - B.b), -1.3, 1.3), cut: (A.a + B.a) / 2, mid: (A.b + B.b) / 2, half: (A.b - B.b) / 2, A, B, nr, u }
}

/** 입고 찍은 사진에서 옷 영역이 놓친 그늘(소매 안쪽, 옆구리): 배경과도 살과도 다른 색이 옷에 붙어 있으면 옷으로 봄 */
function growCloth(d, al, m, need, w, h, gray) {
  const n = w * h, sure = plane(n), R = Math.max(2, Math.round(Math.min(w, h) * 0.02)), nb = box(Float32Array.from(al, (v, i) => Math.max(v, 1 - m.bg[i])), w, h, R); let c = 0
  for (let i = 0; i < n; i++) if (nb[i] < 0.01) { sure[i] = 1; c++ } if (c < n * 0.05) return
  const bg = fill(d, sure, w, h), H3 = new Uint32Array(4096), key = (i) => (d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | d[i * 4 + 2] >> 4; let tot = 0
  for (let i = 0; i < n; i++) if (al[i] > 0.98) { H3[key(i)]++; tot++ }
  const like = new Float32Array(4096); for (let r = 0; r < 16; r++) for (let g = 0; g < 16; g++) for (let b = 0; b < 16; b++) { let s = 0; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const X = r + x, Y = g + y, Z = b + z; if (X >= 0 && Y >= 0 && Z >= 0 && X < 16 && Y < 16 && Z < 16) s += H3[X << 8 | Y << 4 | Z] } like[r << 8 | g << 4 | b] = s / Math.max(1, tot) }
  const can = (i) => { if (al[i] > 0.5) return true; for (const k of ['skin', 'hair', 'arms', 'legs', 'shoes', 'hat', 'bag', 'top', 'bottom', 'dress']) if (!need.includes(k) && m[k] && m[k][i] > 0.35) return false; const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], B = [bg[i * 3] * 255, bg[i * 3 + 1] * 255, bg[i * 3 + 2] * 255], s = (r * B[0] + g * B[1] + b * B[2]) / (B[0] ** 2 + B[1] ** 2 + B[2] ** 2 || 1), ch = Math.max(Math.abs(r - B[0] * s), Math.abs(g - B[1] * s), Math.abs(b - B[2] * s)); return like[key(i)] > 0.0025 && (ch > 13 || s < 0.42 || s > 1.5) }
  const st = [], ds = new Uint16Array(n).fill(65535), lim = Math.round(Math.min(w, h) * 0.12); for (let i = 0; i < n; i++) if (al[i] > 0.5) { ds[i] = 0; st.push(i) }
  let add = 0; for (let q = 0; q < st.length; q++) { const i = st[q], x = i % w; if (ds[i] >= lim) continue; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && ds[j] === 65535 && can(j)) { ds[j] = ds[i] + 1; st.push(j); add++ } }
  if (add > tot * 0.35) return
  { const seen = new Uint8Array(n); for (let s = 0; s < n; s++) { if (seen[s] || ds[s] < 65535) continue; const q = [s]; seen[s] = 1; let edge = false, bgN = 0; for (let t = 0; t < q.length; t++) { const i = q[t], x = i % w; if (!x || x === w - 1 || i < w || i >= n - w) edge = true; if (m.bg[i] > 0.9 && Math.max(Math.abs(d[i * 4] / 255 - bg[i * 3]), Math.abs(d[i * 4 + 1] / 255 - bg[i * 3 + 1]), Math.abs(d[i * 4 + 2] / 255 - bg[i * 3 + 2])) < 0.07) bgN++; for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && !seen[j] && ds[j] === 65535) { seen[j] = 1; q.push(j) } } if (!edge && q.length < n * 0.012 && bgN < q.length * 0.4) for (const i of q) { ds[i] = 1; add++ } } } // 옷 안에 뚫린 구멍이 배경색이 아니면 옷
  if (!add) return
  const s = plane(n); for (let i = 0; i < n; i++) s[i] = ds[i] < 65535 ? 1 : 0; const o = box(s, w, h, 2); for (let i = 0; i < n; i++) s[i] = o[i] > 0.5 ? 1 : 0; const g = guided(gray, s, w, h, 3, 1.5e-4); for (let i = 0; i < n; i++) al[i] = Math.max(al[i], smooth(0.4, 0.75, g[i]))
}
