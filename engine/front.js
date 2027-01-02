// 모델이 앞을 열고 입은 겉옷: 안에 입은 옷과 바지를 덜어 내, 내가 고른 옷이 그 자리에 보이게 함
import { box, clamp, plane, smooth } from './px.js'

/** d: 사진, al: 지금까지 찾은 겉옷(사람이 입은 다른 옷이 섞여 있을 수 있음), pose: 자세, low: 하의 영역. 앞이 열려 있으면 al에서 안쪽을 비우고, 비우기 전의 모양을 돌려줌. 닫혀 있거나 확실하지 않으면 null */
export function unzip(d, al, w, h, pose, low) {
  const [A, B] = pose[11].x < pose[12].x ? [pose[11], pose[12]] : [pose[12], pose[11]], sm = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, hm = { x: (pose[23].x + pose[24].x) / 2, y: (pose[23].y + pose[24].y) / 2 }, hw = (B.x - A.x) / 2, T = hm.y - sm.y; if (hw < 14 || T < hw * 0.9 || Math.abs(hm.x - sm.x) > hw * 0.6) return null // 옆으로 서거나 앉은 사진
  let y0 = h, y1 = 0; const a0 = Math.max(0, Math.round(sm.x - hw * 1.1)), a1 = Math.min(w - 1, Math.round(sm.x + hw * 1.1)); for (let y = 0; y < h; y++) { let c = 0; for (let x = a0; x <= a1; x++) if (al[y * w + x] > 0.5) c++; if (c > hw * 0.3) { y0 = Math.min(y0, y); y1 = y } } y0 = Math.max(y0, Math.round(sm.y - hw * 0.55)); const N = y1 - y0 + 1; if (N < T * 0.5) return null
  const ax = (y) => (y < hm.y ? sm.x + (hm.x - sm.x) * clamp((y - sm.y) / T, -0.3, 1) : hm.x), E = Math.round(hw * 0.94), step = Math.max(1, Math.round(N / 420)), R = Math.ceil(N / step), px = (x, y) => (y * w + clamp(Math.round(x), 0, w - 1))
  // 높이마다 겉옷의 색: 양옆 앞판에서 고른 몇 가지 색. 같은 색이 그늘지거나 밝아진 것도 겉옷으로 봄
  const bands = 9, M = []; for (let b = 0; b < bands; b++) { const yc = y0 + (b + 0.5) * N / bands, v = []; for (let y = Math.max(y0, Math.round(yc - N / bands)); y < Math.min(y1, yc + N / bands); y += 2) for (const k of [-1, 1]) for (let r = hw * 0.66; r < hw * 0.98; r += Math.max(1, hw / 40)) { const i = px(ax(y) + k * r, y); if (al[i] > 0.9 && low[i] < 0.4) v.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]) } M.push(v.length > 24 ? kinds(v) : null) }
  for (let b = 0; b < bands; b++) if (!M[b]) { let q = null; for (let r = 1; r < bands && !q; r++) q = M[b - r] ?? M[b + r] ?? null; M[b] = q } if (!M[0]) return null
  const dC = (i, b) => { const r = d[i * 4], g = d[i * 4 + 1], u = d[i * 4 + 2]; let m = 999; for (const c of M[b]) { const s = clamp((r * c[0] + g * c[1] + u * c[2]) / c[3], 0.5, 1.22), e = Math.max(Math.abs(r - c[0] * s), Math.abs(g - c[1] * s), Math.abs(u - c[2] * s)) + Math.abs(s - clamp(s, 0.72, 1.12)) * 70; if (e < m) m = e } return m }
  // 안쪽 옷과 바지의 색도 함께 견줌(카멜 코트 안의 베이지 바지처럼 비슷한 색일 때)
  const near = (L, i) => { const r = d[i * 4], g = d[i * 4 + 1], u = d[i * 4 + 2]; let m = 999; for (const c of L) { const s = clamp((r * c[0] + g * c[1] + u * c[2]) / c[3], 0.55, 1.15), e = Math.max(Math.abs(r - c[0] * s), Math.abs(g - c[1] * s), Math.abs(u - c[2] * s)); if (e < m) m = e } return m }, seed = (ya, yb, r0, f) => { const v = []; for (let y = Math.max(y0, Math.round(ya)); y < Math.min(h, yb); y += 2) for (let r = -r0; r <= r0; r += Math.max(1, hw / 30)) { const i = px(ax(y) + r, y); if (f(i, y)) v.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]) } return v.length > 40 ? kinds(v) : null }, bd = (y) => clamp((y - y0) * bands / N | 0, 0, bands - 1)
  const IN = seed(sm.y + T * 0.1, sm.y + T * 0.8, hw * 0.14, (i, y) => al[i] > 0.6 && dC(i, bd(y)) > 20), pants = (() => { let c = 0; for (let i = 0; i < w * h; i += 5) if (low[i] > 0.7) c++; return c * 5 > w * h * 0.03 })(), LOW = pants && apart(seed(hm.y + T * 0.1, h, hw * 0.9, (i) => low[i] > 0.85), M), dist = (i, b, y) => { const c = dC(i, b); if (c < 6) return c; let m = 999; if (IN && y < hm.y + T * 0.25) m = near(IN, i); if (LOW && y > hm.y - T * 0.25) m = Math.min(m, near(LOW, i)); return m < c * 0.75 ? Math.max(c, 30) : c }
  // 가운데가 겉옷과 다른 색인 높이가 충분해야 앞이 열린 옷
  const mid = []; for (let q = 0; q < R; q++) { const y = y0 + q * step, b = Math.min(bands - 1, (y - y0) * bands / N | 0), v = []; for (let r = -hw * 0.1; r <= hw * 0.1; r += Math.max(1, hw / 30)) { const i = px(ax(y) + r, y); v.push(al[i] < 0.4 || (pants && low[i] > 0.6) ? 60 : dist(i, b, y)) } v.sort((m, n) => m - n); mid.push(v[v.length >> 1]) }
  const chest = mid.slice(Math.round(R * 0.06), Math.round(R * 0.06 + T * 0.6 / step)), on = (v) => v.filter((x) => x > 20).length / Math.max(1, v.length); if (on(chest) < 0.45 || on(mid) < 0.25) return null
  // 좌우 앞단: 안쪽에는 겉옷 색이, 바깥쪽에는 다른 색이 가장 적게 남는 자리를 위아래로 매끈하게 이어 감
  const K = E + 1, out = []
  for (const k of [-1, 1]) {
    const V = new Float32Array(R * K), P = new Int16Array(R * K); for (let q = 0; q < R; q++) { const y = y0 + q * step, b = Math.min(bands - 1, (y - y0) * bands / N | 0), c = ax(y), co = new Float32Array(K), ot = new Float32Array(K); let far = K - 1; while (far > 0 && al[px(c + k * far, y)] < 0.5) far--; for (let r = 0; r <= far; r++) { const i = px(c + k * r, y), e = al[i] < 0.4 ? 60 : Math.max(dist(i, b, y), pants && low[i] > 0.7 ? 26 : 0); co[r] = clamp(1 - e / 26); ot[r] = clamp((e - 11) / 24) } let s = 0; for (let r = 0; r < K; r++) s += ot[r]; let m = 0; for (let r = 0; r < K; r++) { V[q * K + r] = s + m; s -= ot[r]; m += co[r] } }
    const G = Math.max(3, Math.round(2.4 * step)), lam = 0.55; let C = V.slice(0, K); for (let q = 1; q < R; q++) { const n = new Float32Array(K); for (let r = 0; r < K; r++) { let b = 1e9, j = r; for (let g = -G; g <= G; g++) { const z = r + g; if (z < 0 || z >= K) continue; const v = C[z] + Math.abs(g) * lam; if (v < b) { b = v; j = z } } n[r] = b + V[q * K + r]; P[q * K + r] = j } C = n }
    let r = 0; for (let z = 1; z < K; z++) if (C[z] < C[r]) r = z; const e = new Float32Array(R); for (let q = R - 1; q >= 0; q--) { e[q] = r; r = P[q * K + r] } out.push(e)
  }
  const sm3 = (e) => { const o = new Float32Array(R), z = Math.max(1, Math.round(hw * 0.035 / step)); for (let q = 0; q < R; q++) { let s = 0, c = 0; for (let t = -z; t <= z; t++) if (q + t >= 0 && q + t < R) { s += e[q + t]; c++ } o[q] = s / c } return o }, F = out.map((e0) => { const e = e0.slice(), q0 = clamp(Math.round((hm.y - T * 0.25 - y0) / step), 0, R - 1), q1 = clamp(Math.round((hm.y - y0) / step), 0, R - 1), v = [...e.slice(q0)].sort((a, b) => a - b), md = v[v.length >> 1] ?? 0; if (R - q1 > 8 && md > hw * 0.12) for (let q = q1; q < R; q++) e[q] = Math.max(e[q], md - hw * 0.07); return sm3(e) }) // 허리 아래 앞자락은 곧게 떨어지므로, 안으로 불룩 나온 데는 비슷한 색의 바지로 봄
  let wide = 0; for (let q = 0; q < R; q++) wide += F[0][q] + F[1][q]; wide /= R * hw * 2; if (wide < 0.06 || wide > 0.9) return null
  const geo = al.slice(), z = Math.max(1, hw * 0.012), soft = plane(w * h); for (let y = y0; y <= y1; y++) { const q = Math.min(R - 1, (y - y0) / step), j = q | 0, f = q - j, c = ax(y), e = F.map((v) => v[j] * (1 - f) + v[Math.min(R - 1, j + 1)] * f), x0 = Math.max(0, Math.floor(c - e[0] - 3)), x1 = Math.min(w - 1, Math.ceil(c + e[1] + 3)); if (e[0] + e[1] < hw * 0.03) continue
    for (let x = x0; x <= x1; x++) { const r = x - c, v = smooth(-z, z + 0.6, r < 0 ? -r - e[0] : r - e[1]), i = y * w + x; if (v < 1) { if (geo[i] < 1 && v < 0.5) geo[i] = 1; soft[i] = 1 - v } } }
  for (let i = 0; i < w * h; i++) if (soft[i]) al[i] *= 1 - soft[i]
  // 밑단 아래와 옆으로 비어져 나온 바지 조각
  const lo = box(low, w, h, Math.max(1, hw * 0.015)); for (let y = Math.round(hm.y); y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (al[i] && lo[i] > 0.5) { const b = clamp((y - y0) * bands / N | 0, 0, bands - 1); al[i] *= 1 - smooth(0.5, 0.85, lo[i]) * smooth(12, 24, dist(i, b, y)) * (pants ? 1 : 0) } }
  if (LOW) for (let x = a0; x <= a1; x++) { let y = h - 1; while (y > hm.y && al[y * w + x] < 0.5) y--; const e = y; let keep = 0, last = -1; for (; y > hm.y + T * 0.15 && e - y < T * 0.16 && keep < 4; y--) { const i = y * w + x; if (al[i] < 0.5) continue; const c = dC(i, bd(y)); if (c > 7 && near(LOW, i) < c * 0.8) { keep = 0; last = y } else keep++ } if (last > 0) for (let q = last; q <= e + 2 && q < h; q++) al[q * w + x] = 0 } // 밑단 아래로 이어진 바지: 줄마다 아래에서 위로, 겉옷 색이 나올 때까지
  return geo
}

/** 모델의 손이 앞자락 옆을 가린 자리: 손 아래로 보이는 옆선을 위로 이어 옷으로 메움. veil에 적힌 자리는 둘레 옷감 색으로 칠해짐 */
export function flank(al, arms, veil, geo, w, h, pose) {
  const sy = (pose[11].y + pose[12].y) / 2, hy = (pose[23].y + pose[24].y) / 2, T = hy - sy, hw = Math.abs(pose[11].x - pose[12].x) / 2, c = (pose[23].x + pose[24].x) / 2; if (T < 20 || hw < 14) return
  const ya = Math.max(0, Math.round(hy - T * 0.35)), yb = Math.min(h - 2, Math.round(hy + T * 0.75))
  for (const k of [-1, 1]) {
    const V = new Float32Array(h).fill(-1), on = new Uint8Array(h); for (let y = ya; y < Math.min(h, yb + T * 0.5); y++) { let e = -1; for (let r = 0; r < hw * 2.2; r++) { const x = Math.round(c + k * r); if (x < 0 || x >= w) break; if (al[y * w + x] > 0.5) e = x } V[y] = e; if (e >= 0) { let n = 0; for (let q = 1; q < hw * 0.14; q++) { const x = e + k * q; if (x >= 0 && x < w && arms[y * w + x] > 0.5) n++ } on[y] = n > 1 ? 1 : 0 } }
    let b = -1; for (let y = yb; y > ya; y--) if (on[y]) { b = y; break } if (b < 0) continue; const P = []; for (let y = b + Math.round(T * 0.03); y < b + T * 0.4 && y < h; y++) if (V[y] >= 0 && !on[y]) P.push([y, V[y]]); if (P.length < T * 0.12) continue
    const S = []; for (let i = 0; i < P.length; i += 2) for (let j = i + Math.round(P.length * 0.3); j < P.length; j += 3) S.push((P[j][1] - P[i][1]) / (P[j][0] - P[i][0])); if (S.length < 6) continue; S.sort((a, e) => a - e); const m = clamp(S[S.length >> 1], -0.35, 0.35), I = P.map((q) => q[1] - m * q[0]).sort((a, e) => a - e)[P.length >> 1]
    for (let y = b + Math.round(T * 0.03), miss = 0; y >= ya && miss < T * 0.05; y--) { const t = I + m * y, v = V[y]; if (v < 0 || (v - t) * k > hw * 0.06) break; if (!on[y]) miss++; else miss = 0; for (let x = v + k; (t - x) * k >= 0; x += k) { const i = y * w + x; if (x < 0 || x >= w) break; al[i] = 1; veil[i] = 1; if (geo) geo[i] = 1 } }
  }
}

/** 바지 색이 겉옷 색과 뚜렷이 다를 때만 씀(검은 바지와 먹색 재킷은 그늘 때문에 서로 헷갈림) */
function apart(L, M) { if (!L) return null; const a = L[0], b = M.flat(); if (Math.max(a[0], a[1], a[2]) < 60) return null; for (const c of b) { const s = clamp((a[0] * c[0] + a[1] * c[1] + a[2] * c[2]) / c[3], 0.6, 1.2); if (Math.max(Math.abs(a[0] - c[0] * s), Math.abs(a[1] - c[1] * s), Math.abs(a[2] - c[2] * s)) < 11) return null } return L }

/** 색 묶음: 가까운 색끼리 모아 많은 순서로 최대 다섯 */
function kinds(v) {
  const H = new Map(); for (const c of v) { const k = (c[0] >> 4) * 256 + (c[1] >> 4) * 16 + (c[2] >> 4), e = H.get(k) ?? [0, 0, 0, 0]; e[0]++; for (let z = 0; z < 3; z++) e[z + 1] += c[z]; H.set(k, e) }
  const L = [...H.values()].sort((a, b) => b[0] - a[0]), o = []; for (const e of L) { const c = [e[1] / e[0], e[2] / e[0], e[3] / e[0]], s = o.find((q) => Math.max(Math.abs(q[0] - c[0]), Math.abs(q[1] - c[1]), Math.abs(q[2] - c[2])) < 26); if (s) s[4] += e[0]; else o.push([...c, 0, e[0]]) }
  const t = v.length; return o.filter((q) => q[4] > t * 0.05).slice(0, 5).map((q) => { q[3] = q[0] ** 2 + q[1] ** 2 + q[2] ** 2 || 1; return q })
}
