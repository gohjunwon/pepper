// 전신 사진 읽기: 자세 점 + 부위 마스크 → 몸의 좌표계(1cm가 몇 픽셀인지, 어깨선, 허리, 다리)
import { inpaint } from './inpaint.js'
import { blur, box, clamp, fill, guided, lum, plane, resizePlane, smooth } from './px.js'

export const G = { bg: [0], hat: [1], hair: [2], glasses: [3], top: [4, 17], bottom: [5, 6, 8], dress: [7], shoes: [9, 10], skin: [11], legs: [12, 13], arms: [14, 15], bag: [16] }

/** 부위 나누기 결과(0~1)를 묶음별로 만들고 사진 윤곽에 맞춰 다듬음 */
export function groups(prob, pw, ph, box_, w, h, gray, want = Object.keys(G)) {
  const o = {}, [bx, by, bw, bh] = box_
  for (const k of want) {
    const s = new Float32Array(pw * ph)
    for (const c of G[k]) for (let i = 0; i < s.length; i++) s[i] += prob[c * pw * ph + i]
    const z = resizePlane(s, pw, ph, bw, bh), full = plane(w * h, k === 'bg' ? 1 : 0)
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const X = x + bx, Y = y + by; if (X >= 0 && Y >= 0 && X < w && Y < h) full[Y * w + X] = z[y * bw + x] }
    const r = Math.max(2, Math.round(Math.min(bw, bh) / 130))
    const g = guided(gray, full, w, h, r, 4e-4)
    for (let i = 0; i < g.length; i++) g[i] = smooth(0.28, 0.72, g[i])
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
  for (let y = h - 1; y > 0; y--) { let c = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (m.shoes[i] + m.legs[i] + m.bottom[i] > 0.6) c++ } if (c > w * 0.008) { bot = y; break } }
  const sh = mid(a.sh, b.sh), hip = mid(a.hip, b.hip), an = mid(a.an, b.an)
  const full = Math.min(a.an.v, b.an.v) > 0.45 && an.y < h * 0.995 && bot > an.y
  const torso = Math.hypot(sh.x - hip.x, sh.y - hip.y)
  const heel = full ? Math.max(a.heel.y, b.heel.y, an.y + torso * 0.12) : 0
  const s1 = (heel - top) / (cm + 1.5), s2 = torso / (cm * 0.288)
  const px = full ? s1 : s2 // 1cm = px 픽셀
  const nose = P[0], mouth = mid(P[9], P[10]), chin = { x: mouth.x + (mouth.x - nose.x) * 0.9, y: mouth.y + (mouth.y - nose.y) * 1.25 }
  const person = plane(n); for (let i = 0; i < n; i++) person[i] = 1 - m.bg[i]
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
  const warn = []
  if (!full) warn.push('발끝까지 나오지 않은 사진이라 길이는 어림값입니다.')
  if (Math.abs(a.sh.x - b.sh.x) < torso * 0.45) warn.push('몸이 옆으로 돌아가 있습니다. 정면 사진이 가장 자연스럽습니다.')
  if (Math.min(a.wr.x - hip.x, 0) > -shW * 0.25 || Math.max(b.wr.x - hip.x, 0) < shW * 0.25) warn.push('팔이 몸 앞이나 뒤에 있습니다. 팔을 살짝 벌린 사진이면 소매가 더 자연스럽습니다.')
  return { w, h, d, gray, m, person, a, b, sh, hip, an, full, px, cm, top, bot: Math.max(bot, heel), heel: heel || bot, chin, nose, mouth, neck, tipA, tipB, shW, torso, crotch, tone, warn }
}
const lerpx = (a, b, t) => a.x + (b.x - a.x) * t

/** 배경만 남긴 판과, 옷을 벗긴 자리의 살·옷감 채움 재료 */
export function readyPerson(p, backdrop) {
  const { w, h, d, m } = p, n = w * h
  const far = blur(p.person, w, h, Math.max(2, p.px * 1.5)), know = plane(n)
  for (let i = 0; i < n; i++) know[i] = far[i] < 0.02 ? 1 : 0
  let f = fill(d, know, w, h); const bg = plane(n * 3)
  if (p.clean === undefined) { const hole = new Uint8Array(n); for (let i = 0; i < n; i++) hole[i] = know[i] ? 0 : 1; p.clean = inpaint(d, hole, f, w, h)
    if (p.clean) { // 둘레와 밝기가 이어지게: 큰 명암은 주변에서 번져 온 색을, 결은 가져온 조각을 따름
      const R = Math.max(3, p.px * 2.2), dp = box(box(Float32Array.from(hole), w, h, p.px * 3), w, h, p.px * 3), d1 = box(box(Float32Array.from(hole), w, h, p.px * 1.1), w, h, p.px * 1.1), two = (v) => box(box(v, w, h, R), w, h, R)
      for (let k = 0; k < 3; k++) { const a = plane(n), b = plane(n); for (let i = 0; i < n; i++) { a[i] = p.clean[i * 3 + k]; b[i] = hole[i] ? f[i * 3 + k] : d[i * 4 + k] / 255 } const A = two(a), Q = two(b); for (let i = 0; i < n; i++) if (hole[i]) p.clean[i * 3 + k] = clamp(a[i] + (Q[i] - A[i]) * (1 - 0.6 * smooth(0.7, 1, dp[i])))
        const r1 = Math.max(2, p.px * 0.6), one = (v) => box(box(v, w, h, r1), w, h, r1), c = plane(n); for (let i = 0; i < n; i++) c[i] = hole[i] ? p.clean[i * 3 + k] : b[i]; const C = one(c), D = one(b); for (let i = 0; i < n; i++) if (hole[i]) p.clean[i * 3 + k] = clamp(c[i] + (D[i] - C[i]) * (1 - smooth(0.55, 0.97, d1[i]))) } } } // 지운 자리는 흐린 색 대신 주변 배경 조각으로
  if (p.clean) f = p.clean
  for (let i = 0; i < n; i++) { const k = 1 - smooth(0.02, 0.3, far[i]); for (let c = 0; c < 3; c++) bg[i * 3 + c] = f[i * 3 + c] * (1 - k) + d[i * 4 + c] / 255 * k }
  p.plate = bg
  const all = plane(n), sk = plane(n); for (let i = 0; i < n; i++) all[i] = m.skin[i] + m.arms[i] + m.legs[i]
  const inn = box(all, w, h, Math.max(2, p.px * 0.5)); for (let i = 0; i < n; i++) sk[i] = inn[i] > 0.96 ? 1 : 0
  p.skinFill = fill(d, sk, w, h)
  const bt = plane(n); let c = 0; for (let i = 0; i < n; i++) { bt[i] = m.bottom[i] > 0.97 ? 1 : 0; c += bt[i] }
  p.bottomFill = c > n * 0.002 ? fill(d, bt, w, h) : null
  // 원래 옷의 은은한 명암(주름, 빛 방향)
  const old = plane(n); for (let i = 0; i < n; i++) old[i] = m.top[i] + m.bottom[i] + m.dress[i] > 0.9 ? 1 : 0
  const r = p.px * 2.2, R = p.px * 9, g = plane(n); for (let i = 0; i < n; i++) g[i] = p.gray[i] * old[i]
  const a = box(g, w, h, r), aw = box(old, w, h, r), b = box(g, w, h, R), bw = box(old, w, h, R), sh = plane(n, 1)
  for (let i = 0; i < n; i++) if (aw[i] > 0.4 && bw[i] > 0.1) sh[i] = clamp((a[i] / aw[i]) / Math.max(0.08, b[i] / bw[i]), 0.82, 1.14)
  p.shade = box(sh, w, h, p.px)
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
