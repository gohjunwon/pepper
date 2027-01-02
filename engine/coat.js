// 걸거나 눕혀 찍은 겉옷 손질: 상품 사진의 빛과 그늘, 가장자리를 다른 옷과 어울리게 다듬음
import { box, clamp, lerp, plane, smooth } from './px.js'

const lum = (d, j) => d[j] + d[j + 1] + d[j + 2]
const span = (d, W, H) => { let x0 = W, x1 = -1, y0 = H, y1 = -1; for (let y = 0, i = 3; y < H; y++) for (let x = 0; x < W; x++, i += 4) if (d[i] > 0.02) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y } return x1 < 0 ? null : [y0, y1 + 1, x0, x1 + 1] }
const wider = ([a, b, c, e], r, W, H) => [Math.max(0, a - r), Math.min(H, b + r), Math.max(0, c - r), Math.min(W, e + r)]

/** 가장자리의 톱니와 잔물결을 펴고, 새로 덮인 자리는 둘레 옷감 색으로. r: 펴는 정도(px) */
export function edges(d, W, H, r) {
  const s = span(d, W, H); if (!s) return; const R = Math.max(1, r), A = wider(s, Math.ceil(R * 2 + 2), W, H), [ya, yb, xa, xb] = A, n = W * H, al = plane(n), ch = [plane(n), plane(n), plane(n)]
  for (let y = ya; y < yb; y++) for (let i = y * W + xa, e = y * W + xb; i < e; i++) { const a = d[i * 4 + 3]; al[i] = a; ch[0][i] = d[i * 4]; ch[1][i] = d[i * 4 + 1]; ch[2][i] = d[i * 4 + 2] }
  const b = box(box(al, W, H, R, A), W, H, R, A), q = ch.map((c) => box(box(c, W, H, R, A), W, H, R, A))
  for (let y = ya; y < yb; y++) for (let i = y * W + xa, e = y * W + xb; i < e; i++) { const v = b[i], a0 = al[i]; if (v < 0.01 || v > 0.995) continue; const a = smooth(0.24, 0.76, v), j = i * 4; if (Math.abs(a - a0) < 0.01) continue; const t = smooth(0.6, 0.97, a0); for (let k = 0; k < 3; k++) { const own = a0 > 0.02 ? d[j + k] / a0 : 0; d[j + k] = lerp(q[k][i] / v, own, t) * a } d[j + 3] = a }
}

/** 통째로 옮긴 겉옷: 그늘 선, 갈고리처럼 남은 깃 끝, 깃 사이의 새까만 틈, 벽에서 묻은 잿빛을 고름. yp: 겨드랑이 높이, nx: 목 가운데 */
export function settle(d, sv, W, H, px, { yp, ys, nx, nh }) {
  const s = span(d, W, H); if (!s) return; const A = wider(s, 4, W, H), [ya, yb, xa, xb] = A, n = W * H, each = (f) => { for (let y = ya; y < yb; y++) for (let i = y * W + xa, e = y * W + xb; i < e; i++) f(i, y) }
  { // 목 옆에 가늘게 남은 깃 끝
    const r = Math.max(2, Math.round(0.75 * px)), on = plane(n), B = [ya, Math.min(H, Math.round(ys + 4 * px)), Math.max(0, Math.round(nx - nh * 2.2)), Math.min(W, Math.round(nx + nh * 2.2))]; for (let y = B[0]; y < B[1]; y++) for (let x = B[2]; x < B[3]; x++) { const i = y * W + x; on[i] = d[i * 4 + 3] > 0.5 ? 1 : 0 }
    const B2 = wider(B, r * 2 + 1, W, H); for (let y = B2[0]; y < B2[1]; y++) for (let x = B2[2]; x < B2[3]; x++) if (y >= B[1] || x < B[2] || x >= B[3]) { const i = y * W + x; on[i] = d[i * 4 + 3] > 0.5 ? 1 : 0 }
    const c = box(on, W, H, r, B2); for (let y = B2[0]; y < B2[1]; y++) for (let x = B2[2]; x < B2[3]; x++) { const i = y * W + x; c[i] = c[i] > 0.985 ? 1 : 0 } const o = box(c, W, H, r + 1, B2); for (let y = B[0]; y < B[1]; y++) for (let x = B[2]; x < B[3]; x++) { const i = y * W + x, a = smooth(0, 0.02, o[i]); if (a < 1) for (let k = 0; k < 4; k++) d[i * 4 + k] *= a }
  }
  const S = []; for (let y = ya; y < yb; y += 3) for (let i = y * W + xa, e = y * W + xb; i < e; i += 5) if (d[i * 4 + 3] > 0.97) S.push([lum(d, i * 4), i * 4]); if (S.length < 80) return
  S.sort((a, b) => a[0] - b[0]); const mid = S.slice(S.length * 0.35 | 0, Math.ceil(S.length * 0.8)), md = [0, 1, 2].map((k) => mid.reduce((v, e) => v + d[e[1] + k], 0) / mid.length), ml = md[0] + md[1] + md[2]; if (ml < 0.2) return
  let dv = 0; for (const [l, j] of mid) for (let k = 0; k < 3; k++) dv += Math.abs(d[j + k] / l - md[k] / ml); const plain = dv / mid.length < 0.028 // 물 빠진 데님처럼 색이 여럿인 옷은 색을 건드리지 않음
  if (plain) each((i) => { const j = i * 4, a = d[j + 3]; if (a < 0.02) return; const l = lum(d, j); if (l < 0.03) return; let e = 0; for (let k = 0; k < 3; k++) e += Math.abs(d[j + k] / l - md[k] / ml); const t = 0.8 * smooth(0.012, 0.06, e) * (1 - smooth(0.2, 0.34, e)); if (t > 0.01) for (let k = 0; k < 3; k++) d[j + k] = lerp(d[j + k], md[k] / ml * l, t) })
  { // 깃이 갈라진 틈과 소매 옆 골의 새까만 그늘: 옷감이 접혀 생기는 그늘만큼만 밝힘. 아래쪽의 작은 검은 점(단추)은 그대로
    const lim = ml * 0.42, btn = new Uint8Array(n), id = new Uint8Array(n), dk = (i) => d[i * 4 + 3] > 0.9 && lum(d, i * 4) < lim; each((i0, y0) => { if (y0 < yp || id[i0] || !dk(i0)) return; const st = [i0], all = []; id[i0] = 1; while (st.length) { const i = st.pop(); all.push(i); for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < n && !id[j] && dk(j)) { id[j] = 1; st.push(j) } } if (all.length < 7 * px * px) for (const i of all) btn[i] = 1 })
    each((i, y) => { const j = i * 4, a = d[j + 3]; if (a < 0.02 || btn[i]) return; const l = lum(d, j) / a; if (l >= lim) return; const w = 0.66 * lerp(1, 0.4, smooth(yp - 2 * px, yp + 12 * px, y)), to = lerp(l, lim, w); for (let k = 0; k < 3; k++) d[j + k] = lerp(d[j + k] * to / Math.max(0.03, l), md[k] / ml * to * a, plain || l < 0.1 ? 0.85 : 0.4) }) }
  const M = plane(n)
  for (const k of [-1, 1]) { // 소매와 몸통 사이의 좁은 틈: 뒤로 돌아가는 몸통 옷감. 팔이 몸에서 떨어져 크게 벌어진 틈은 그대로 둠
    const G = []; for (let y = Math.max(ya, Math.round(yp - 6 * px)); y < yb; y++) { let e = k < 0 ? xa : xb - 1; while ((e - nx) * k > 0 && !(d[(y * W + e) * 4 + 3] > 0.9)) e -= k; if ((e - nx) * k <= 0 || !(sv[y * W + e] > 0.5)) continue // 바깥의 소매에서 안쪽으로 훑음
      let a = -1; for (let q = 1; q < 17 * px; q++) { const x = e - k * q; if ((x - nx) * k <= 0) break; const on = d[(y * W + x) * 4 + 3] > 0.9; if (!on && a < 0) a = x + k; else if (on && a >= 0) { G.push([y, x, Math.abs(a - x) - 1]); a = -1 } } }
    if (!G.length || G.map((g) => g[2]).sort((u, v) => u - v)[G.length * 0.9 | 0] > 5 * px) continue
    const C = new Map(); for (const [y, t] of G) { const c = [0, 0, 0]; let m = 0; for (let q = Math.round(0.5 * px); q <= Math.round(1.7 * px); q++) { const j = (y * W + t - k * q) * 4; if (d[j + 3] > 0.95) { m++; for (let z = 0; z < 3; z++) c[z] += d[j + z] } } if (m) C.set(y, c.map((v) => v / m)) }
    const R = Math.round(2.5 * px), col = (y) => { const v = []; for (let q = -R; q <= R; q++) { const c = C.get(y + q); if (c) v.push([c[0] + c[1] + c[2], c]) } if (!v.length) return null; v.sort((a, b) => a[0] - b[0]); const t = v.slice(v.length * 0.4 | 0, Math.ceil(v.length * 0.9)); return [0, 1, 2].map((z) => t.reduce((a, e) => a + e[1][z], 0) / t.length) }
    for (const [y, t, gap] of G) { if (gap < 1 || gap > 6 * px) continue; const c = col(y); if (!c) continue // 위아래로 고른 색, 소매 쪽으로 갈수록 그늘
      for (let q = -Math.round(0.4 * px); q <= gap + Math.round(0.3 * px); q++) { const i = y * W + t + k * q, j = i * 4, f = lerp(0.9, 0.66, smooth(0, Math.max(3, gap), q)), l = lum(d, j) / Math.max(0.02, d[j + 3]); if (d[j + 3] > 0.97 && (l > (c[0] + c[1] + c[2]) * 0.8 || q > gap)) continue; for (let z = 0; z < 3; z++) d[j + z] = c[z] * f; d[j + 3] = 1; M[i] = 1; if (gap > 2 && q > 0 && q <= gap) sv[i] = 0 } } }
  // 소매와 몸통 사이에 그은 듯한 검은 실금: 넓고 옅은 그늘로
  const jn = plane(n); let any = 0; each((i) => { if (d[i * 4 + 3] < 0.5) return; const a = sv[i] > 0.5; for (const j of [i + 1, i + W]) if (j < n && d[j * 4 + 3] > 0.5 && sv[j] > 0.5 !== a) { jn[i] = jn[j] = 1; any++ } }); if (!any) return
  const z = box(box(jn, W, H, 1.5 * px, A), W, H, 0.8 * px, A), al = plane(n), L = plane(n); each((i) => { al[i] = d[i * 4 + 3] > 0.9 ? 1 : 0; L[i] = al[i] ? lum(d, i * 4) : 0 }); const r = Math.max(2, 1.6 * px), lb = box(L, W, H, r, A), ab = box(al, W, H, r, A), src = d.slice(); let hit = 0
  const thin = plane(n); each((i) => { if (z[i] < 0.02 || !al[i] || ab[i] < 0.3) return; const m = lb[i] / ab[i]; if (L[i] < m * 0.82) { thin[i] = smooth(0.82, 0.6, L[i] / m) * smooth(0.02, 0.15, z[i]); hit++ } }); if (!hit) return
  const tw = box(thin, W, H, Math.max(1, 0.2 * px), A); each((i) => { const t = Math.max(thin[i], tw[i] * 0.8); if (t < 0.02 || !al[i]) return; const j = i * 4, m = lb[i] / ab[i], l = lum(src, j), to = m * 0.84; for (let k = 0; k < 3; k++) d[j + k] = lerp(d[j + k], plain ? md[k] / ml * to : src[j + k] * to / Math.max(0.03, l), t * (l < to ? 1 : 0)) })
  // 이음선은 거의 위아래로 나 있으므로 그 방향으로 고르게 해 톱니를 없앰
  each((i) => { if (jn[i]) M[i] = 1 }); const w = box(M, W, H, Math.max(1, 0.35 * px), A), s2 = d.slice(), R2 = Math.max(2, Math.round(1.2 * px)); each((i) => { const t = smooth(0.04, 0.3, w[i]) * 0.9; if (t < 0.02 || al[i] < 1) return; let c = 0; const u = [0, 0, 0]; for (let v = -R2; v <= R2; v++) for (let q = -1; q <= 1; q++) { const j = (i + v * W + q) * 4; if (j < 0 || j >= n * 4 || s2[j + 3] < 0.9) continue; const f = (1 - Math.abs(v) / (R2 + 1)) * (q ? 0.5 : 1); c += f; for (let k = 0; k < 3; k++) u[k] += s2[j + k] * f } if (c) for (let k = 0; k < 3; k++) d[i * 4 + k] = lerp(d[i * 4 + k], u[k] / c, t) })
}

/** 앞을 연 겉옷의 안쪽: 두 앞판 사이로 보이는 등판 안감. 다리 사이와 앞자락 옆에서 배경 대신 보임 */
export function lining(ol, cover, W, H, px, y0) {
  const d = ol.d, sv = ol.sv, o = new Float32Array(W * H * 4), c = [0, 0, 0]; let t = 0, open = 0, rows = 0
  for (let i = 0; i < W * H; i += 7) if (d[i * 4 + 3] > 0.97) { t++; for (let k = 0; k < 3; k++) c[k] += d[i * 4 + k] } if (t < 60) return null; for (let k = 0; k < 3; k++) c[k] = c[k] / t * 0.3 + 0.012
  const body = (i) => d[i * 4 + 3] > 0.5 && !(sv && sv[i] > 0.5), yb = Math.min(H - 1, Math.round(ol.hem - 1.4 * px)), E = []
  for (let y = Math.round(y0); y <= yb; y++) { let a = -1, b = -1, g = 0, g0 = -1; for (let x = 0; x < W; x++) if (body(y * W + x)) { if (b >= 0 && x - b - 1 > g) { g = x - b - 1; g0 = b } if (a < 0) a = x; b = x } rows++; if (g > 2 * px) { open++; E.push([y, g0, g0 + g + 1]) } } if (open < rows * 0.5) return null
  for (const [y, a, b] of E) { const f = smooth(yb + 0.5, yb - 1.5, y), g = lerp(0.85, 1.25, smooth(y0, yb, y)); for (let x = Math.max(0, a - Math.round(px)); x <= Math.min(W - 1, b + Math.round(px)); x++) { const i = y * W + x, u = (x - a) / Math.max(1, b - a) * 2 - 1, v = f * (1 - cover[i]); if (v < 0.01) continue; const s = g * (1 - 0.25 * u * u); for (let k = 0; k < 3; k++) o[i * 4 + k] = c[k] * s * v; o[i * 4 + 3] = v } }
  return o
}

/** 상품 사진에서 소매와 몸통을 가르는 짙은 골. 골 바깥은 소매, 안쪽은 몸통이 되도록 몸통 옆선을 골로 옮김. 골이 뚜렷하지 않으면 원래 옆선 */
export function valley(g) {
  const { w, tex, L, R } = g, out = [Float32Array.from(L), Float32Array.from(R)], H = g.hemY - g.pitA.y
  for (const k of [0, 1]) { const S = k ? g.slB : g.slA, pit = k ? g.pitB : g.pitA; if (!S) continue; const end = Math.min(g.hemY - 2, S.pts.at(-1).y + H * 0.02), E = k ? R : L, e1 = k ? -1 : 1, V = []
    for (let y = Math.round(pit.y - H * 0.06); y < end; y++) { const span = R[y] - L[y], r0 = Math.round(span * 0.02) + 2, r1 = Math.round(span * 0.075) + 2, v = []; for (let q = -r0; q <= r1; q++) { const j = (y * w + Math.round(E[y] + e1 * q)) * 4, a = tex[j + 3]; v.push(a < 0.6 ? 9 : (tex[j] + tex[j + 1] + tex[j + 2]) / a) } const ok = v.filter((x) => x < 9).sort((a, b) => a - b); if (ok.length < v.length * 0.5) continue; const md = ok[ok.length * 0.6 | 0]; let b = -1; for (let q = 0; q < v.length; q++) if (v[q] < md * 0.62 && (b < 0 || v[q] < v[b])) b = q; if (b >= 0) { let c = b; while (c + 1 < v.length && v[c + 1] < md * 0.7) c++; V.push([y, c - r0 + 2]) } }
    if (V.length < (end - pit.y) * 0.35) continue; const at = (y) => { const n = V.filter((q) => Math.abs(q[0] - y) < H * 0.035).map((q) => q[1]).sort((a, b) => a - b); return n.length > 2 ? n[n.length >> 1] : null }
    let last = null; for (let y = Math.round(pit.y - H * 0.06); y < end; y++) { const q = at(y) ?? last; if (q == null) continue; last = q; const f = smooth(pit.y - H * 0.06, pit.y, y); out[k][y] = E[y] + e1 * q * f } }
  return out
}
