// 전신 사진 읽기: 자세 점 + 부위 마스크 → 몸의 좌표계(1cm가 몇 픽셀인지, 어깨선, 허리, 다리)
import { inpaint } from './inpaint.js'
import { blur, box, clamp, fill, guide, guided, lum, plane, resizePlane, smooth } from './px.js'

export const G = { bg: [0], hat: [1], hair: [2], glasses: [3], top: [4, 17], bottom: [5, 6, 8], dress: [7], shoes: [9, 10], skin: [11], legs: [12, 13], arms: [14, 15], bag: [16] }

/** 부위 나누기 결과(0~1)를 묶음별로 만들고 사진 윤곽에 맞춰 다듬음 */
export function groups(prob, pw, ph, box_, w, h, gray, want = Object.keys(G)) {
  const o = {}, [bx, by, bw, bh] = box_, N = pw * ph, r = Math.max(2, Math.round(Math.min(bw, bh) / 130)), U = guide(gray, w, h, r), x0 = Math.max(0, -bx), x1 = Math.min(bw, w - bx)
  for (const k of want) {
    const s = new Float32Array(N), part = k !== 'bg'; let u0 = pw, u1 = -1, v0 = ph, v1 = -1
    for (const c of G[k]) for (let i = 0, j = c * N; i < N; i++, j++) s[i] += prob[j]
    if (part) { for (let y = 0, i = 0; y < ph; y++) for (let x = 0; x < pw; x++, i++) if (s[i] > 0.01) { if (x < u0) u0 = x; if (x > u1) u1 = x; if (y < v0) v0 = y; if (y > v1) v1 = y } if (u1 < 0) { o[k] = plane(w * h); continue } } // 사진에 없는 부위
    const z = resizePlane(s, pw, ph, bw, bh), full = plane(w * h, part ? 0 : 1), m = 3 * r + 3, X = (u, c) => clamp(Math.round(u * bw / pw + bx + c * (bw / pw + m)), 0, w), Y = (v, c) => clamp(Math.round(v * bh / ph + by + c * (bh / ph + m)), 0, h), area = part ? [Y(v0, -1), Y(v1 + 1, 1), X(u0, -1), X(u1 + 1, 1)] : null
    for (let y = Math.max(0, -by); y < bh && y + by < h; y++) if (x1 > x0) full.set(z.subarray(y * bw + x0, y * bw + x1), (y + by) * w + bx + x0)
    const g = guided(gray, full, w, h, r, 4e-4, U, area), [ya, yb, xa, xb] = area ?? [0, h, 0, w]
    for (let y = ya; y < yb; y++) for (let i = y * w + xa, e = y * w + xb; i < e; i++) { const v = g[i]; g[i] = v <= 0.28 ? 0 : v >= 0.72 ? 1 : smooth(0.28, 0.72, v) }
    o[k] = g
  }
  return o
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) })

export function readPerson(img, pose, prob, pw, ph, bx, cm) {
  const { w, h, d } = img, n = w * h, gray = lum(d, n)
  const m = groups(prob, pw, ph, bx, w, h, gray)
  const P = pose, L = P[11].x < P[12].x ? [11, 13, 15, 23, 25, 27, 29, 31, 19, 7, 2] : [12, 14, 16, 24, 26, 28, 30, 32, 20, 8, 5], R = L.map((i) => (i % 2 ? i + 1 : i - 1))
  R[10] = L[10] === 5 ? 2 : 5
  const side = (I) => ({ sh: P[I[0]], el: P[I[1]], wr: P[I[2]], hip: P[I[3]], kn: P[I[4]], an: P[I[5]], heel: P[I[6]], toe: P[I[7]], hand: P[I[8]], ear: P[I[9]], eye: P[I[10]] })
  const a = side(L), b = side(R) // a: 사진 왼쪽, b: 사진 오른쪽
  // 정수리와 발끝
  let top = h, bot = 0
  for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (m.hair[i] + m.hat[i] + m.skin[i] > 0.6) c++ } if (c > w * 0.008) { top = y; break } }
  for (let y = h - 1; y > 0; y--) { let c = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (m.shoes[i] + m.legs[i] + m.bottom[i] + m.dress[i] > 0.6) c++ } if (c > w * 0.008) { bot = y; break } }
  const sh = mid(a.sh, b.sh), hip = mid(a.hip, b.hip); let an = mid(a.an, b.an)
  { // 긴 치마에 가려 발목을 높게 어림했는데 신발이 더 아래 보이면 그 자리로 내림
    const T = Math.hypot(sh.x - hip.x, sh.y - hip.y), q = T / 50, r = []; let x0 = w, x1 = 0; for (let y = Math.max(0, Math.round(an.y - 6 * q)); y < h; y++) { let c = 0, l = w, g = 0; for (let x = Math.max(0, an.x - 30 * q | 0); x < Math.min(w, an.x + 30 * q); x++) if (m.shoes[y * w + x] > 0.6) { c++; l = Math.min(l, x); g = Math.max(g, x) } if (c > 2 * q) { r.push(y); x0 = Math.min(x0, l); x1 = Math.max(x1, g) } }
    const low = r.length > 4 * q ? r.at(-1) - Math.max(a.toe.y, b.toe.y, a.heel.y, b.heel.y) : 0; if (low > 5 * q && r[0] > an.y + 4 * q && (low > 14 * q || Math.min(a.an.v, b.an.v) < 0.6)) { const fl = Math.min(a.toe.x, b.toe.x, a.heel.x, b.heel.x), fr = Math.max(a.toe.x, b.toe.x, a.heel.x, b.heel.x), k = clamp((x1 - x0) / Math.max(1, fr - fl), 0.3, 1), c0 = (fl + fr) / 2, c1 = (x0 + x1) / 2; for (const S of [a, b]) { for (const z of ['an', 'heel', 'toe']) S[z] = { ...S[z], x: c1 + (S[z].x - c0) * k, y: S[z].y + low }; S.kn = { ...S.kn, x: (S.hip.x + S.an.x) / 2 * 0.5 + S.kn.x * 0.5, y: S.kn.y + low * 0.5 } } an = mid(a.an, b.an) } }
  const torso = Math.hypot(sh.x - hip.x, sh.y - hip.y)
  const full = (Math.min(a.an.v, b.an.v) > 0.45 || (bot < h * 0.985 && bot < an.y + torso * 0.5)) && an.y < h * 0.995 && bot > an.y // 긴 치마가 발목을 가려도 밑단까지 다 보이면 전신으로 봄
  const heel = full ? Math.max(a.heel.y, b.heel.y, an.y + torso * 0.12) : 0
  const s1 = (heel - top) / (cm + 1.5), s2 = torso / (cm * 0.288)
  const px = full ? s1 : s2 // 1cm = px 픽셀
  const nose = P[0], mouth = mid(P[9], P[10]), chin = { x: mouth.x + (mouth.x - nose.x) * 0.9, y: mouth.y + (mouth.y - nose.y) * 1.25 }
  const person = plane(n); for (let i = 0; i < n; i++) person[i] = 1 - m.bg[i]
  tidy(m, person, a, b, nose, w, h, px, d)
  // 어깨 위쪽 윤곽(옷이 얹히는 선)
  const over = (x, y0) => { x = clamp(Math.round(x), 0, w - 1); let y = clamp(Math.round(y0), 0, h - 1), k = 0; while (y > 0 && k < px * 14 && person[y * w + x] > 0.5) { y--; k++ } return y + 1 }
  const shW = Math.hypot(a.sh.x - b.sh.x, a.sh.y - b.sh.y)
  const tipA = { x: a.sh.x - 2.6 * px }, tipB = { x: b.sh.x + 2.6 * px }
  tipA.y = Math.max(over(a.sh.x, a.sh.y), a.sh.y - 7 * px); tipB.y = Math.max(over(b.sh.x, b.sh.y), b.sh.y - 7 * px)
  // 목: 턱과 어깨 사이에서 살이 보이는 폭
  const ny = (chin.y + sh.y) / 2, nx = lerpx(chin, sh, 0.5)
  let l = nx, r = nx; const Y = clamp(Math.round(ny), 0, h - 1) * w
  while (l > nx - 11 * px && l > 0 && m.skin[Y + Math.round(l)] > 0.5) l--
  while (r < nx + 11 * px && r < w - 1 && m.skin[Y + Math.round(r)] > 0.5) r++
  const neckW = clamp((r - l) / 2, 4.6 * px, 7 * px)
  const neck = { x: (l + r) / 2 > 0 && r - l > 5 * px ? clamp((l + r) / 2, nx - 3 * px, nx + 3 * px) : nx, y: ny, half: neckW }
  const crotch = { x: hip.x, y: hip.y + 0.034 * cm * px }
  { // 다리 사이가 벌어지는 곳이 보이면 그 자리를 씀
    const kx = (a.kn.x + b.kn.x) / 2, ky = (a.kn.y + b.kn.y) / 2; let c = 0
    for (let y = Math.round(hip.y - 6 * px); y < Math.min(h, hip.y + 16 * px); y++) { const x = Math.round(hip.x + (kx - hip.x) * clamp((y - hip.y) / Math.max(1, ky - hip.y))); let g = 1; for (let q = -3; q <= 3; q++) g = Math.min(g, person[y * w + clamp(x + q, 0, w - 1)]); if (g < 0.5) { if (++c > 3 * px) { crotch.y = Math.min(crotch.y, y - 3.5 * px); break } } else c = 0 }
  }
  // 살색
  const hist = new Uint32Array(256), sk = (i) => m.skin[i] + m.arms[i] > 0.95 && gray[i] > 0.15 && gray[i] < 0.97, tone = [0, 0, 0]; let tw = 0, all = 0 // 피부색: 그늘과 반사광을 뺀 가운데보다 조금 밝은 쪽의 평균
  for (let i = 0; i < n; i++) if (sk(i)) { hist[gray[i] * 255 | 0]++; all++ } let g0 = 0, g1 = 255; for (let c = 0; g0 < 255 && (c += hist[g0]) < all * 0.42;) g0++; for (let c = 0; g1 > 0 && (c += hist[g1]) < all * 0.12;) g1--
  for (let i = 0; i < n; i++) if (sk(i)) { const g = gray[i] * 255 | 0; if (g < g0 || g > g1) continue; tw++; for (let k = 0; k < 3; k++) tone[k] += d[i * 4 + k] / 255 }
  for (let k = 0; k < 3; k++) tone[k] = tw ? tone[k] / tw : [0.82, 0.66, 0.56][k]
  const warn = []; let veil = false; { let c = 0, k = 0; for (let y = Math.round(mouth.y - 1.2 * px); y < mouth.y + 1.8 * px; y++) for (let x = Math.round(mouth.x - 2 * px); x < mouth.x + 2 * px; x++) { const i = clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1); k++; if (m.skin[i] + m.hair[i] > 0.5) c++ } veil = c < k * 0.35 }
  if (veil) warn.push('목도리나 깃이 입을 가린 사진이라 그 부분은 벗기지 않고 그대로 둡니다.')
  if (!full) warn.push('발끝까지 나오지 않은 사진이라 길이는 어림값입니다.')
  if (Math.abs(a.sh.x - b.sh.x) < torso * 0.45) warn.push('몸이 옆으로 돌아가 있습니다. 정면 사진이 가장 자연스럽습니다.')
  if (Math.min(a.wr.x - hip.x, 0) > -shW * 0.25 || Math.max(b.wr.x - hip.x, 0) < shW * 0.25) warn.push('팔이 몸 앞이나 뒤에 있습니다. 팔을 살짝 벌린 사진이면 소매가 더 자연스럽습니다.')
  return { w, h, d, gray, m, person, a, b, sh, hip, an, full, px, cm, top, bot: Math.max(bot, heel), heel: heel || Math.max(bot, Math.min(h - 1, hip.y + torso * 1.5)), chin, nose, mouth, neck, tipA, tipB, shW, torso, crotch, tone, warn, veil }
}
/** 모든 뼈대에서 굵기(r cm)보다 먼 점인지 */
function farFrom(bones, px) {
  const N = bones.length, B = new Float64Array(N * 6); bones.forEach(([p0, p1, r], k) => { const dx = p1.x - p0.x, dy = p1.y - p0.y; B.set([p0.x, p0.y, dx, dy, dx * dx + dy * dy || 1, (r * px) ** 2], k * 6) }); let last = 0
  const hit = (k, x, y) => { const ux = x - B[k], uy = y - B[k + 1], dx = B[k + 2], dy = B[k + 3]; let t = (ux * dx + uy * dy) / B[k + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const a = ux - dx * t, b = uy - dy * t; return a * a + b * b <= B[k + 5] }
  return (x, y) => { if (hit(last, x, y)) return false; for (let k = 0; k < N * 6; k += 6) if (hit(k, x, y)) { last = k; return false } return true }
}
/** 주인공만 남김: 뼈대와 이어지지 않은 사람, 뼈대에서 너무 먼 조각, 팔다리 굵기를 한참 벗어난 '살'을 정리 */
function tidy(m, person, a, b, nose, w, h, px, d) {
  const n = w * h, K = Object.keys(m), lab = new Int32Array(n), on = (i) => person[i] > 0.5, seed = new Set(); let id = 0, cut = 0
  for (let s = 0; s < n; s++) { if (lab[s] || !on(s)) continue; const st = [s]; lab[s] = ++id; while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !lab[j] && on(j)) { lab[j] = id; st.push(j) } } }
  const mark = (p0, p1) => { for (let t = 0; t <= 1; t += 0.05) { const x = Math.round(p0.x + (p1.x - p0.x) * t), y = Math.round(p0.y + (p1.y - p0.y) * t); if (x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x]) seed.add(lab[y * w + x]) } }
  const bones = [[nose, { x: (a.sh.x + b.sh.x) / 2, y: (a.sh.y + b.sh.y) / 2 }, 30], [a.sh, b.sh, 30], [a.sh, a.hip, 34], [b.sh, b.hip, 34], [a.hip, b.hip, 34], ...[a, b].flatMap((S) => [[S.sh, S.el, 24], [S.el, S.wr, 22], [S.hip, S.kn, 40], [S.kn, S.an, 40], [S.an, S.toe, 20], [S.wr, S.hand, 20]])]
  for (const [p0, p1] of bones) mark(p0, p1)
  const far = farFrom(bones, px)
  const fz = new Int32Array(n), sz = [0], farOn = (i) => seed.has(lab[i]) && far(i % w, i / w | 0); { const F = new Uint8Array(n); for (let i = 0; i < n; i++) if (on(i)) F[i] = farOn(i) ? 1 : 0; let q = 0; for (let s = 0; s < n; s++) { if (!F[s] || fz[s]) continue; const st = [s]; fz[s] = ++q; let c = 0; while (st.length) { const i = st.pop(), x = i % w; c++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && F[j] && !fz[j]) { fz[j] = q; st.push(j) } } sz[q] = c } } const small = (i) => fz[i] > 0 && sz[fz[i]] < 700 * px * px
  const limbD = (x, y, P, r) => { let d = 1e9; for (let i = 0; i < P.length - 1; i++) { const p0 = P[i], p1 = P[i + 1], dx = p1.x - p0.x, dy = p1.y - p0.y, t = clamp(((x - p0.x) * dx + (y - p0.y) * dy) / (dx * dx + dy * dy || 1)); d = Math.min(d, Math.hypot(x - p0.x - dx * t, y - p0.y - dy * t) / (lerpx(r[i], r[i + 1], t) * px)) } return d }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (person[i] < 0.02) continue; const out = (on(i) && !seed.has(lab[i])) || far(x, y) ? 1 : 0
    if (out && (m.bag[i] > 0.35 || small(i))) { for (const k of K) if (k !== 'bag') m[k][i] = 0; m.bag[i] = 1; continue } // 멀리 늘어진 가방이나 들고 있던 물건은 함께 지울 대상
    if (out) { for (const k of K) m[k][i] = 0; m.bg[i] = 1; person[i] = 0; cut++; continue }
    if (m.legs[i] > 0.02) { const d = Math.min(...[a, b].map((S) => limbD(x, y, [S.hip, S.kn, S.an, S.toe], [15, 9.5, 8, 9]))); if (d > 1) { const v = m.legs[i] * smooth(1, 1.25, d); m.legs[i] -= v; m.bottom[i] = Math.min(1, m.bottom[i] + v) } }
    if (m.arms[i] > 0.02) { const d = Math.min(...[a, b].map((S) => limbD(x, y, [S.sh, S.el, S.wr, S.hand, { x: S.hand.x * 2 - S.wr.x, y: S.hand.y * 2 - S.wr.y }], [11, 8.5, 8, 12, 12]))); if (d > 1) { const v = m.arms[i] * smooth(1, 1.25, d); m.arms[i] -= v; m.top[i] = Math.min(1, m.top[i] + v) } } }
  // 살로 잘못 읽은 색 소매와 스타킹: 얼굴색과 색조가 크게 다르면 옷으로
  { const hue = (v) => { const s = v[0] + v[1] + v[2] + 30; return [(v[0] - v[1]) / s, (v[1] - v[2]) / s] }, mid2 = (test) => { const v = [[], []]; for (let i = 0; i < n; i += 2) if (test(i)) { const q = hue([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]); v[0].push(q[0]); v[1].push(q[1]) } return v[0].length < 25 ? null : v.map((q) => q.sort((x, y) => x - y)[q.length >> 1]) }, yc = nose.y + 9 * px, face = mid2((i) => m.skin[i] > 0.9 && i / w < yc)
    if (face) for (const S of [a, b]) { const nr = (i) => { const x = i % w, y = i / w | 0; return limbD(x, y, [S.sh, S.el, S.wr], [11, 9, 8]) < 1 && Math.hypot(x - S.hand.x, y - S.hand.y) > 9 * px }, q = mid2((i) => m.arms[i] > 0.9 && nr(i)); if (q && (q[0] - face[0] > 0.13 || q[0] < face[0] - 0.09 || q[1] < face[1] - 0.09 || q[1] > face[1] + 0.13)) for (let i = 0; i < n; i++) if (m.arms[i] > 0.02 && nr(i)) { m.top[i] = Math.min(1, m.top[i] + m.arms[i]); m.arms[i] = 0 }
      const nh = (i) => { const x = i % w, y = i / w | 0; return Math.min(Math.hypot(x - S.hand.x, y - S.hand.y), Math.hypot(x - S.wr.x, y - S.wr.y)) < 13 * px }, e = mid2((i) => m.arms[i] > 0.9 && nh(i)); if (e && (e[0] - face[0] > 0.16 || e[0] < face[0] - 0.1 || e[1] < face[1] - 0.1 || e[1] > face[1] + 0.15)) for (let i = 0; i < n; i++) if (m.arms[i] > 0.02 && nh(i)) { m.top[i] = Math.min(1, m.top[i] + m.arms[i]); m.arms[i] = 0 } } } // 장갑도 옷으로 봄
  let boot = 0; for (const [S, O] of [[a, b], [b, a], [a, b]]) { // 무늬 있는 긴 부츠가 조각나 읽히면 한 켤레로 이어 줌
    const own = (x, y) => Math.abs(x - lerpx(S.an, S.kn, clamp((S.an.y - y) / Math.max(1, S.an.y - S.kn.y)))) <= Math.abs(x - lerpx(O.an, O.kn, clamp((O.an.y - y) / Math.max(1, O.an.y - O.kn.y)))), at = (y) => lerpx(S.an, S.kn, clamp((S.an.y - y) / Math.max(1, S.an.y - S.kn.y), 0, 1.3)); let top = 0, c = 0; const y0 = Math.max(0, Math.round(S.kn.y - 8 * px)), y1 = Math.min(h - 1, Math.round(S.an.y - 2 * px)), row = []
    for (let y = y0; y < y1; y++) { let k = 0; const X = at(y); for (let x = Math.max(0, X - 9 * px | 0); x < Math.min(w, X + 9 * px); x++) if (m.shoes[y * w + x] > 0.5 && own(x, y)) k++; row.push(k > 2.2 * px ? 1 : 0) } top = row.findIndex((v, i) => v && row.slice(i, i + Math.ceil(2 * px)).reduce((p, q) => p + q, 0) > 1.2 * px); if (boot && boot !== S) { const t = Math.max(0, Math.round(S.an.y - (boot.an.y - boot.bootY)) - y0); if (top < 0 || t < top) top = t } else if (boot) continue; if (top < 0) continue; for (let i = top; i < row.length; i++) c += row[i]
    const ok = row.length - top > 11 * px && c > (row.length - top) * 0.4; if (ok && !boot) { boot = S; S.bootY = y0 + top } if (ok && c < (row.length - top) * 0.97 || (boot && boot !== S)) for (let y = y0 + top; y < S.an.y + 2 * px && y < h; y++) { const X = at(y); for (let x = Math.max(0, X - 10 * px | 0); x < Math.min(w, X + 10 * px); x++) { const i = y * w + x; if (person[i] > 0.3 && own(x, y)) { const v = m.legs[i] + m.skin[i] > 0.9 && m.shoes[i] < 0.05 && row[y - y0] === 0 ? 0 : 1; if (v) { m.shoes[i] = person[i]; for (const k of ['top', 'bottom', 'dress', 'legs', 'skin', 'bag']) m[k][i] = 0 } } } } }
  { // 머리와 이어지지 않은 '머리카락'은 목도리나 털 장식, 모자에 이어진 얼굴 옆 '옷'은 귀덮개
    const fill = (S, ok) => { const s = new Uint8Array(n), st = []; for (let i = 0; i < n; i++) if (S(i)) { s[i] = 1; st.push(i) } while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !s[j] && ok(j)) { s[j] = 1; st.push(j) } } return s }, r = (i) => Math.hypot(i % w - nose.x, (i / w | 0) - nose.y) / px
    const H = fill((i) => m.hair[i] > 0.5 && (i / w | 0) < nose.y + 6 * px && r(i) < 20, (i) => m.hair[i] > 0.3 || m.hat[i] > 0.3); for (let i = 0; i < n; i++) if (m.hair[i] > 0.02 && !H[i] && (i / w | 0) > nose.y + 6 * px) { let q = 0; const x = i % w; for (const [u, v] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) { const j = i + v * w + u; if (x + u >= 0 && x + u < w && j >= 0 && j < n && H[j]) q = 1 } if (!q) { m.top[i] = Math.min(1, m.top[i] + m.hair[i]); m.hair[i] = 0 } }
    let hc = 0; for (let i = 0; i < n; i++) if (m.hat[i] > 0.5) hc++; if (hc > 60 * px * px) { const E = fill((i) => m.hat[i] > 0.5, (i) => m.top[i] + m.dress[i] + m.hat[i] > 0.5 && (i / w | 0) < nose.y + 11 * px && Math.abs(i % w - nose.x) < 19 * px); for (let i = 0; i < n; i++) if (E[i]) { m.hat[i] = Math.min(1, m.hat[i] + m.top[i] + m.dress[i]); m.top[i] = m.dress[i] = 0 } } }
  return cut
}
const lerpx = (a, b, t) => a.x + (b.x - a.x) * t

/** 채운 자리와 진짜 배경이 만나는 선에서의 색 차이를 재어, 안쪽으로 갈수록 옅어지게 빼 줌 */
function sew(c, d, know, w, h) {
  const s = Math.max(1, Math.round(Math.max(w, h) / 220)), W = Math.ceil(w / s), H = Math.ceil(h / s), N = W * H, D = [0, 1, 2].map(() => new Float32Array(N)), fix = new Float32Array(N), ins = new Uint8Array(N), c0 = new Float32Array(N * 3), c1 = new Float32Array(N * 3), q0 = new Float32Array(N), q1 = new Float32Array(N)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = (y / s | 0) * W + (x / s | 0); if (know[i]) { q0[j]++; for (let k = 0; k < 3; k++) c0[j * 3 + k] += d[i * 4 + k] / 255 } else { q1[j]++; for (let k = 0; k < 3; k++) c1[j * 3 + k] += c[i * 3 + k] } }
  const avg = (C, Q, j, r) => { const x0 = j % W, y0 = j / W | 0, a = [0, 0, 0]; let t = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const X = x0 + u, Y = y0 + v; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const z = Y * W + X; t += Q[z]; for (let k = 0; k < 3; k++) a[k] += C[z * 3 + k] } return t ? a.map((v) => v / t) : null }
  for (let j = 0; j < N; j++) { ins[j] = q1[j] > 0 ? 1 : 0; if (q0[j] && q1[j]) { const A = avg(c0, q0, j, 1), B = avg(c1, q1, j, 1); if (A && B) { fix[j] = 1; for (let k = 0; k < 3; k++) D[k][j] = clamp(A[k] - B[k], -0.3, 0.3) } } }
  { const J = [], A = [], T = []; for (let j = 0; j < N; j++) { if (!ins[j] || fix[j]) continue; const x = j % W; let t = 0.012; const v = [x ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j >= W ? j - W : -1, j < N - W ? j + W : -1]; for (const z of v) if (z >= 0) t += 0.25; J.push(j); A.push(...v.map((z) => (z < 0 ? N : z))); T.push(t) } // 바깥 이웃은 늘 0인 자리(N)를 가리킴
    const Z = J.length, j0 = Int32Array.from(J), a4 = Int32Array.from(A), t0 = Float64Array.from(T), f = j0.length && j0[0] === 0 ? 1 : 0, Q = D.map((P) => { const q = new Float32Array(N + 1); q.set(P); return q })
    for (let it = 0; it < 260; it++) for (let z = it & 1 ? f : 0, e = z * 4; z < Z; z++, e += 4) { const j = j0[z], a = a4[e], b = a4[e + 1], c = a4[e + 2], g = a4[e + 3], t = t0[z]; for (let k = 0; k < 3; k++) { const P = Q[k]; P[j] = (P[a] + P[b] + P[c] + P[g]) * 0.25 / t } }
    for (let k = 0; k < 3; k++) D[k].set(Q[k].subarray(0, N)) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (know[i]) continue; const fx = clamp((x + 0.5) / s - 0.5, 0, W - 1), fy = clamp((y + 0.5) / s - 0.5, 0, H - 1), X = Math.min(W - 2, fx | 0), Y = Math.min(H - 2, fy | 0), u = fx - X, v = fy - Y; for (let k = 0; k < 3; k++) { const P = D[k], j = Y * W + X; c[i * 3 + k] = clamp(c[i * 3 + k] + (P[j] * (1 - u) + P[j + 1] * u) * (1 - v) + (P[j + W] * (1 - u) + P[j + W + 1] * u) * v) } }
}

/** 사람을 지운 원래 배경. 오래 걸리므로 원래 배경을 볼 때만 만들고 기억해 둠 */
export function scene(p) {
  if (p.plate) return p.plate; const { w, h, d } = p, n = w * h, { far, know, rough } = p.raw3; let f = rough; const bg = plane(n * 3)
  if (p.clean === undefined) { const hole = new Uint8Array(n); for (let i = 0; i < n; i++) hole[i] = know[i] ? 0 : 1; p.clean = inpaint(d, hole, f, w, h)
    if (p.clean) { // 둘레와 밝기가 이어지게: 큰 명암은 주변에서 번져 온 색을, 결은 가져온 조각을 따름
      const R = Math.max(3, p.px * 2.2), dp = box(box(Float32Array.from(hole), w, h, p.px * 3), w, h, p.px * 3), d1 = box(box(Float32Array.from(hole), w, h, p.px * 1.1), w, h, p.px * 1.1), two = (v) => box(box(v, w, h, R), w, h, R)
      for (let k = 0; k < 3; k++) { const a = plane(n), b = plane(n); for (let i = 0; i < n; i++) { a[i] = p.clean[i * 3 + k]; b[i] = hole[i] ? f[i * 3 + k] : d[i * 4 + k] / 255 } const A = two(a), Q = two(b); for (let i = 0; i < n; i++) if (hole[i]) p.clean[i * 3 + k] = clamp(a[i] + (Q[i] - A[i]) * (1 - 0.6 * smooth(0.7, 1, dp[i])))
        const r1 = Math.max(2, p.px * 0.6), one = (v) => box(box(v, w, h, r1), w, h, r1), c = plane(n); for (let i = 0; i < n; i++) c[i] = hole[i] ? p.clean[i * 3 + k] : b[i]; const C = one(c), D = one(b); for (let i = 0; i < n; i++) if (hole[i]) p.clean[i * 3 + k] = clamp(c[i] + (D[i] - C[i]) * (1 - smooth(0.55, 0.97, d1[i]))) } } } // 지운 자리는 흐린 색 대신 주변 배경 조각으로
  if (p.clean && !p.sewn) { p.sewn = true; sew(p.clean, d, know, w, h) }
  if (p.clean) f = p.clean
  for (let i = 0; i < n; i++) { const k = 1 - smooth(0.02, 0.3, far[i]); for (let c = 0; c < 3; c++) bg[i * 3 + c] = f[i * 3 + c] * (1 - k) + d[i * 4 + c] / 255 * k }
  p.raw3 = null; return (p.plate = bg)
}

/** 배경만 남긴 판과, 옷을 벗긴 자리의 살·옷감 채움 재료 */
export function readyPerson(p, backdrop) {
  const { w, h, d, m } = p, n = w * h
  const far = blur(p.person, w, h, Math.max(2, p.px * 1.5)), know = plane(n)
  for (let i = 0; i < n; i++) know[i] = far[i] < 0.02 ? 1 : 0
  const rough = fill(d, know, w, h), mix = (f) => { const bg = new Float32Array(n * 3); for (let i = 0, j = 0, q = 0; i < n; i++, j += 3, q += 4) { const k = 1 - smooth(0.02, 0.3, far[i]), u = 1 - k; bg[j] = f[j] * u + d[q] / 255 * k; bg[j + 1] = f[j + 1] * u + d[q + 1] / 255 * k; bg[j + 2] = f[j + 2] * u + d[q + 2] / 255 * k } return bg }
  p.plate0 = mix(rough); p.raw3 = { far, know, rough } // 단색 배경에서는 윤곽의 색을 가를 때만 쓰므로 번진 색으로 충분함
  const all = plane(n), sk = plane(n); for (let i = 0; i < n; i++) all[i] = m.skin[i] + m.arms[i] + m.legs[i]
  const inn = box(all, w, h, Math.max(2, p.px * 0.5)); for (let i = 0; i < n; i++) { const t = Math.max(0.06, p.tone[0] - p.tone[2]), q = (d[i * 4] - d[i * 4 + 2]) / 255; sk[i] = inn[i] > 0.96 && q > t * 0.35 ? 1 : 0 } // 살로 잘못 잡힌 흰 깃은 살색 재료에서 뺌
  p.skinFill = fill(d, sk, w, h)
  const bt = plane(n); let c = 0; for (let i = 0; i < n; i++) { bt[i] = m.bottom[i] > 0.97 ? 1 : 0; c += bt[i] }
  p.bottomFill = c > n * 0.002 ? fill(d, bt, w, h) : null
  // 원래 옷의 은은한 명암(주름, 빛 방향)
  const old = plane(n); for (let i = 0; i < n; i++) old[i] = m.top[i] + m.bottom[i] + m.dress[i] > 0.9 ? 1 : 0
  const r = p.px * 2.2, R = p.px * 9, g = plane(n); for (let i = 0; i < n; i++) g[i] = p.gray[i] * old[i]
  const a = box(g, w, h, r), aw = box(old, w, h, r), b = box(g, w, h, R), bw = box(old, w, h, R), sh = plane(n, 1)
  for (let i = 0; i < n; i++) if (aw[i] > 0.4 && bw[i] > 0.1) sh[i] = clamp((a[i] / aw[i]) / Math.max(0.08, b[i] / bw[i]), 0.82, 1.14)
  p.shade = box(sh, w, h, p.px)
  { let a0 = 0, a1 = 0, c = 0; for (let i = 0; i < n; i += 5) if (old[i]) { const v = Math.log(Math.max(0.03, p.gray[i])); a0 += v; a1 += v * v; c++ } const sd = c ? Math.sqrt(Math.max(0, a1 / c - (a0 / c) ** 2)) : 0; p.shadeK = 0.55 * (1 - smooth(0.3, 0.75, sd)) } // 원래 옷이 여러 색이거나 무늬가 크면 그 명암은 주름이 아니므로 쓰지 않음
  // 사진에서 보이는 몸통의 반너비(팔은 뺌): 키·몸무게로 어림한 몸이 사진보다 넓지 않게
  { const ax = (y) => lerpx(p.sh, p.hip, Math.max(0, Math.min(1, (y - p.sh.y) / Math.max(1, p.hip.y - p.sh.y)))), y0 = Math.round(p.sh.y + p.torso * 0.24), y1 = Math.min(h - 1, Math.round(p.hip.y + 2 * p.px)), raw = [], o = plane(h)
    for (let y = y0; y <= y1; y++) { const c = ax(y), e = [0, 0]; for (const k of [0, 1]) for (let q = 0; q < 40 * p.px; q++) { const x = Math.round(c + (k ? q : -q)); if (x < 0 || x >= w || p.person[y * w + x] < 0.5 || (q > 6 * p.px && m.arms[y * w + x] > 0.5)) break; e[k] = q } raw.push((e[0] + e[1]) / 2) }
    const r2 = Math.round(3 * p.px); for (let i = 0; i < raw.length; i++) { const v = raw.slice(Math.max(0, i - r2), i + r2 + 1).sort((a, b) => a - b); o[y0 + i] = v[v.length >> 1] } if (raw.length) { for (let y = 0; y < y0; y++) o[y] = o[y0]; for (let y = y1 + 1; y < h; y++) o[y] = o[y1] } p.half = o }
  // 사진 전체 밝기(어두운 실내면 옷도 어둡게)
  const v = []; for (let i = 0; i < n; i += 37) if (p.person[i] > 0.9) v.push(p.gray[i]); v.sort((x, y) => x - y)
  const t = p.tone[0] * 0.3 + p.tone[1] * 0.59 + p.tone[2] * 0.11
  // 사진 조명의 색: 배경과 살의 평균이 어느 쪽으로 치우쳤는지(따뜻한 실내등이면 옷도 살짝 따뜻하게)
  const wb = [0, 0, 0]; for (let i = 0; i < n; i += 23) if (p.gray[i] > 0.12 && p.gray[i] < 0.96) for (let k = 0; k < 3; k++) wb[k] += d[i * 4 + k]; const wm = (wb[0] + wb[1] + wb[2]) / 3 || 1; p.wb = wb.map((v) => clamp(1 + (v / wm - 1) * 0.2, 0.92, 1.08))
  p.expo = clamp(0.82 + (Math.max(v[(v.length * 0.98) | 0] ?? 1, t + 0.25) - 0.75) * 0.9, 0.72, 1.02)
  return p
}
