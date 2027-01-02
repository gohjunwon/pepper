// 옷을 실제 치수(cm)로 몸에 맞춰 옮기고, 경계(목선·머리카락·밑단·소매)를 자연스럽게 이어 붙임
import { blur, box, clamp, drawMesh, fill, keepBig, lerp, plane, smooth } from './px.js'
import { carve } from './garment.js'
import { VIS, edge, fitOf, floor, half as wideOf, inseam as innerSide, limbK, shoulderK, waist } from './fit.js'
import { armTrust, limbs, posOf, sideOf } from './limb.js'
import { scene } from './person.js'
import { edges, lining, settle, valley } from './coat.js'
import { differs, flesh, front, headOver, lay, melt, mend, neckFill, touch, wipe } from './paint.js'

const flip = (z) => z

function poly(pts) { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)); return { pts, L, len: L.at(-1) } }
function at(P, s) { // 선을 따라 s만큼 간 점과 부드러운 법선
  const { pts, L } = P; let i = 0; while (i < pts.length - 2 && s > L[i + 1]) i++
  const a = pts[i], b = pts[i + 1], l = L[i + 1] - L[i] || 1, t = (s - L[i]) / l, dir = (j) => { const p = pts[j], q = pts[j + 1], m = Math.hypot(q.x - p.x, q.y - p.y) || 1; return [(q.x - p.x) / m, (q.y - p.y) / m] }
  let d = dir(i); const R = Math.min(l, P.len) * 0.35
  if (i + 1 < pts.length - 1 && L[i + 1] - s < R) { const e = dir(i + 1), k = 0.5 * (1 - (L[i + 1] - s) / R); d = [lerp(d[0], e[0], k), lerp(d[1], e[1], k)] } else if (i > 0 && s - L[i] < R) { const e = dir(i - 1), k = 0.5 * (1 - (s - L[i]) / R); d = [lerp(d[0], e[0], k), lerp(d[1], e[1], k)] }
  const m = Math.hypot(d[0], d[1]) || 1; d = [d[0] / m, d[1] / m]
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, nx: -d[1], ny: d[0] }
}
function near(P, x, y) { // 가장 가까운 선 위의 위치 s와 옆 거리 d
  let best = [1e9, 0, 0]; const { pts, L } = P
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1; let t = ((x - a.x) * dx + (y - a.y) * dy) / l2
    t = clamp(t, i ? 0 : -9, i === pts.length - 2 ? 9 : 1); const px = a.x + dx * t, py = a.y + dy * t, D = Math.hypot(x - px, y - py), sg = (x - a.x) * -dy + (y - a.y) * dx >= 0 ? 1 : -1
    if (D < best[0]) best = [D, L[i] + t * Math.sqrt(l2), D * sg]
  }
  return best
}

/** 어깨(0) → 손목(1) → 손(1.3)에서 이 점의 위치 */
function armAt(p, x, y) { let b = 1e9, f = 0; for (const S of [p.a, p.b]) for (const [k, u, v] of [[0, S.sh, S.el], [1, S.el, S.wr]]) { const dx = v.x - u.x, dy = v.y - u.y, t = clamp(((x - u.x) * dx + (y - u.y) * dy) / (dx * dx + dy * dy || 1)), q = Math.hypot(x - u.x - dx * t, y - u.y - dy * t); if (q < b) { b = q; f = k ? (t > 0.94 ? 1.3 : 0.5 + t * 0.5) : t * 0.5 } } return f }
const layer = (n, name, over = {}) => ({ name, d: new Float32Array(n * 4), ...over })

/** 몸통 옆선: 추정 치수와 사진에서 보이는 몸 폭을 함께 씀 */
export function bodyHalf(p, B) {
  const y1 = p.sh.y + (p.hip.y - p.sh.y) * 0.26, y2 = p.sh.y + (p.hip.y - p.sh.y) * 0.72, y3 = p.hip.y - 1 * p.px
  const c = B.chest * VIS * p.px, w = B.waist * VIS * p.px, h = B.hip * VIS * 1.04 * p.px
  const est = (y) => (y < y2 ? lerp(c, w, smooth(y1, y2, y)) : lerp(w, h, smooth(y2, y3, y))), ph = p.half
  return ph ? (y) => { const e = est(y), v = ph[clamp(Math.round(y), 0, p.h - 1)]; return v > 0 ? clamp(v, e * 0.84, e) : e } : est // 사진에서 보이는 몸이 더 좁으면 그 폭을 따름
}
export const axis = (p) => { const dx = (p.hip.x - p.sh.x) / Math.max(1, p.hip.y - p.sh.y); return (y) => (y < p.hip.y ? p.sh.x + dx * (y - p.sh.y) : p.hip.x + dx * 0.25 * (y - p.hip.y)) }

const SPLIT = new Map() // 최근에 입힌 옷의 몸통·소매 그림
function warpTop(p, g, sz, B, o, W, H) {
  const px = p.px, n = W * H, ax = axis(p), body = bodyHalf(p, B), F = o.fit, kd = o.kind, wd = o.wide
  const swS = Math.max(8, g.tipB.x - g.tipA.x), shT = p.tipB.x - p.tipA.x
  const contour = (x) => { let y = Math.round(Math.min(p.chin.y + px * 2, p.sh.y)); x = clamp(Math.round(x), 0, W - 1); while (y < p.sh.y + px * 6 && (p.sil ?? p.person)[y * W + x] < 0.5) y++; return y }
  const hsT = (() => { const a = contour(p.neck.x - p.neck.half * 1.25), b = contour(p.neck.x + p.neck.half * 1.25), top = p.sh.y - px * 9; return clamp((a + b) / 2, top, p.sh.y - px * 1.5) })() - 0.4 * px + o.dy * px
  const hsD = clamp((contour(p.neck.x + p.neck.half * 1.4) - contour(p.neck.x - p.neck.half * 1.4)) / 2, -2 * px, 2 * px), hsAt = (q) => hsT + hsD * q // 고개나 어깨가 기울면 목 양옆 높이도 다름
  const len = sz.length * px * 0.985 * o.len, vs = len / Math.max(10, g.hemY - g.hsp), hA = g.hspA ?? g.hsp, hB = g.hspB ?? g.hsp, eA = g.hemA ?? g.hemY, eB = g.hemB ?? g.hemY, vA = len / Math.max(10, eA - hA), vB = len / Math.max(10, eB - hB), tn = g.turn ?? 0
  // 어깨: 몸보다 넓은 만큼은 팔 쪽으로 흘러내림
  const half = sz.shoulder / 2 * px * o.wide * shoulderK(F), bs = shT / 2, extra = Math.max(0, half - bs - 1 * px), Ash = half <= bs + px ? Math.max(half, bs * 0.94) : bs + px + extra * 0.4
  const bC = body(p.sh.y + (p.hip.y - p.sh.y) * 0.3), chestA = Math.max(wideOf(F, kd, sz.chest / 2, px, bC, wd), floor(F, kd, bC, px, 1.03))
  const pitS = (g.pitA.y + g.pitB.y) / 2, halfAt = (y) => { y = clamp(Math.round(y), 0, g.h - 1); return Math.max(4, (g.R[y] - g.L[y]) / 2) }
  const pitH = halfAt(pitS + (g.hemY - pitS) * 0.08), hemK = sz.hem ? clamp(wideOf(F, kd, sz.hem / 2, px, body(p.hip.y), wd) / (chestA * halfAt(g.hemY - 3) / pitH), 0.75, 1.5) : 1
  const slopeS = [(g.tipA.y - g.neckA.y) * vA, (g.tipB.y - g.neckB.y) * vB], xM = ax(p.sh.y)
  const slopeT = [[p.a, -1], [p.b, 1]].map(([S, k]) => clamp(Math.max(contour(S.sh.x + k * px), S.sh.y - 4.6 * px) - hsAt(k), 3.4 * px, 11 * px)), pitT = (pitS - g.hsp) * vs
  let strap = null
  const T = (x, y) => {
    const yi = clamp(Math.round(y), 0, g.h - 1), c = (g.L[yi] + g.R[yi]) / 2, hs = Math.max(4, (g.R[yi] - g.L[yi]) / 2), u0 = (x - c) / hs, uc = clamp(u0, -1.2, 1.2), u = tn ? (uc - tn) / (1 - tn * uc) + u0 - uc : u0, sd = smooth(-0.5, 0.5, u) // 몸을 튼 사진은 앞 중심과 좌우 높이를 바로 세움
    let Y = hsT + lerp((y - hA) * vA, (y - hB) * vB, sd)
    const t = Y - hsT, k = u < 0 ? 0 : 1; Y += hsD * (sd * 2 - 1) * (1 - smooth(pitT * 0.25, pitT * 1.5, t))
    Y += (slopeT[k] - slopeS[k]) * clamp(Math.abs(u), 0, 1.15) * (1 - smooth(pitT * 0.25, pitT * 1.5, t))
    if (strap) Y += strap[k] * (1 - smooth(0, pitT * 0.95, t))
    const f = smooth(0, 1, t / Math.max(1, pitT)) // 어깨 → 겨드랑이
    let A = t < pitT ? lerp(Ash, chestA, f) : chestA * lerp(1, hs / pitH, smooth(0, len * 0.16, t - pitT)) * lerp(1, hemK, clamp((t - pitT) / Math.max(1, len - pitT)))
    A = lerp(A, Math.max(A * waist(F, o.name, (Y - p.sh.y) / (p.hip.y - p.sh.y)), floor(F, kd, body(Y), px, g.slot === 'outer' ? 1.1 : 1.035)), smooth(pitT * 0.5, pitT * 1.1, t))
    let q = u; if (!g.worn) { const s = Math.sin(clamp(u, -1, 1) * Math.PI / 2) + (Math.abs(u) > 1 ? (u - Math.sign(u)) * 0.6 : 0); q = lerp(u, s, f * 0.85) }
    const cx = lerp(xM, p.neck.x, 0.5 * (1 - clamp(t / Math.max(1, pitT)))) * 0 + ax(Y) + (p.neck.x - xM) * 0.35 * (1 - clamp(t / Math.max(1, pitT))) + o.dx * px
    return { x: cx + q * A, y: Y, u, f }
  }
  // 소매: 진동선에서 끝단까지를 단면으로 잘라, 펴 놓은 옷의 단면을 팔의 같은 자리 단면으로 하나씩 옮김
  const BL0 = limbs(p, B)
  if (!g.slA && !g.slB && !g.worn) strap = [[g.neckA, g.tipA], [g.neckB, g.tipB]].map(([n0, t0]) => { let s = 0, c = 0; for (const q of [0.25, 0.5, 0.75]) { const x = Math.round(lerp(n0.x, t0.x, q)); let y = g.bb[1]; while (y < g.pitA.y && g.al[y * g.w + clamp(x, 0, g.w - 1)] < 0.5) y++; if (y >= g.pitA.y) continue; const a = T(x, y); s += contour(a.x) - 0.5 * px - a.y; c++ } return c ? clamp(s / c, -6 * px, 16 * px) : 0 })
  const mk = (s, tip, pit, P, hm) => {
    if (!s) return null
    const sd = P === p.a ? 0 : 1, kk = sd ? 1 : -1, a = T(tip.x, tip.y), b = T(pit.x, pit.y), st = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, wy = BL0.armsWay[sd].P, tp = (t) => { let i = 0; while (i < wy.length - 2 && t > wy[i + 1].t) i++; const u = (t - wy[i].t) / Math.max(1e-6, wy[i + 1].t - wy[i].t); return { x: lerp(wy[i].x, wy[i + 1].x, u), y: lerp(wy[i].y, wy[i + 1].y, u) } }, el = tp(0.5), wr = tp(1), pts = s.pts.slice()
    if (hm && Math.abs(hm.cut) < hm.half * 1.5) { const E = pts.at(-1); pts[pts.length - 1] = { x: E.x + hm.u[0] * hm.cut + hm.nr[0] * hm.mid, y: E.y + hm.u[1] * hm.cut + hm.nr[1] * hm.mid } } // 끝점을 끝단의 한가운데로
    pts[0] = { x: (tip.x + pit.x) / 2, y: (tip.y + pit.y) / 2 }
    const S = poly(pts), A0 = poly([st, el, wr]), hand = 3.5 * px, d = Math.hypot(wr.x - el.x, wr.y - el.y) || 1, end = { x: wr.x + (wr.x - el.x) / d * hand, y: wr.y + (wr.y - el.y) / d * hand }
    const along = Math.max(0, ((st.x - a.x) * (el.x - st.x) + (st.y - a.y) * (el.y - st.y)) / (Math.hypot(el.x - st.x, el.y - st.y) || 1)); let L = Math.max(5 * px, (sz.sleeve - extra * 0.6 / px) * px * o.len - along)
    { const u1 = Math.hypot(P.el.x - P.sh.x, P.el.y - P.sh.y) / (p.cm * 0.165 * px), u2 = Math.hypot(P.wr.x - P.el.x, P.wr.y - P.el.y) / (p.cm * 0.143 * px), q = L / (p.cm * 0.165 * px); L *= clamp(q < 1 ? u1 : (u1 + (q - 1) * u2) / q, 0.45, 1) } // 팔이 앞으로 나와 짧게 찍혔으면 소매도 그만큼
    L = Math.min(L, S.len * vs * 1.9); if (sz.sleeve > 14 && S.len < Math.hypot(tip.x - pit.x, tip.y - pit.y) * 1.7 && el.y > st.y + 6 * px) L = Math.max(L, Math.min(L + 4.5 * px, (b.y + 0.3 * px - st.y) * Math.hypot(el.x - st.x, el.y - st.y) / (el.y - st.y))) /* 반팔 끝단이 겨드랑이보다 위에서 끝나 몸통이 소매 밑으로 삐져나오지 않게 */; const over = L > A0.len + hand; L = Math.min(L, A0.len + hand)
    const A = poly([st, el, end]), short = S.len < Math.hypot(tip.x - pit.x, tip.y - pit.y) * 1.7, sl = (Q, s0, D) => { const c = at(Q, s0), q = D[0] * c.nx + D[1] * c.ny; return [clamp((D[0] * c.ny - D[1] * c.nx) / (Math.abs(q) < 1e-3 ? 1e-3 : q), -1.6, 1.6), q < 0 ? -1 : 1] } // 단면의 기울기와 바깥쪽 방향
    const [s0, gS] = sl(S, 0, [tip.x - pit.x, tip.y - pit.y]), s1 = hm ? sl(S, S.len, [hm.A.x - hm.B.x, hm.A.y - hm.B.y])[0] : 0, [t0, gT] = sl(A, 0, [a.x - b.x, a.y - b.y]), t1 = 0.06 * gT
    const mix = (u0, u1, f) => (short ? lerp(u0, u1, smooth(0, 1, f)) : f < 0.4 ? lerp(u0, 0, smooth(0, 0.4, f)) : lerp(0, u1, smooth(0.72, 1, f)))
    const dirOf = (Q, q, t, gg) => { const c = at(Q, q), x = gg * (c.nx + t * c.ny), y = gg * (c.ny - t * c.nx), m = Math.hypot(x, y) || 1; return [c.x, c.y, x / m, y / m] }
    const inBody = (X, Y) => Y > pit.y + 1 && (sd ? X < g.R[Y] - 1 : X > g.L[Y] + 1)
    const raySrc = (c, sg, max) => { let e = 0; for (let r = 1; r < max; r++) { const X = Math.round(c[0] + c[2] * r * sg), Y = Math.round(c[1] + c[3] * r * sg); if (X < 0 || Y < 0 || X >= g.w || Y >= g.h || g.al[Y * g.w + X] < 0.5 || (sg < 0 && !g.worn && inBody(X, Y))) break; e = r } return e }
    const rayArm = (c, sg) => { let e = 0; for (let r = 1; r < 11 * px; r++) { const X = Math.round(c[0] + c[2] * r * sg), Y = Math.round(c[1] + c[3] * r * sg); if (X < 0 || Y < 0 || X >= W || Y >= H) break; const i = Y * W + X; if (BL0.arms[i * 4 + 3] < 0.5 || BL0.armsAt[i] < 0 || sideOf(BL0.armsAt[i]) !== sd) { if (r > 2 * px) break } else e = r } return e }
    const N = 24, half0 = Math.hypot(tip.x - pit.x, tip.y - pit.y) / 2, halfT = Math.hypot(a.x - b.x, a.y - b.y) / 2, E = []
    for (let j = 0; j <= N; j++) { const f = j / N, c = dirOf(S, f * S.len, mix(s0, s1, f), gS), q = smooth(0.02, short ? 0.35 : 0.14, f); let lo = raySrc(c, -1, half0 * 2.2), hi = raySrc(c, 1, half0 * 2.2); const mn = Math.max(3, Math.min(lo || hi, hi || lo)); if (g.worn) lo = Math.min(lo || mn, Math.max(mn, hi) * 1.25); E.push([c, lerp(half0, lo || mn, q), Math.max(hi || mn, half0 * (1 - q))]) }
    if (!g.worn) { const lum = (x, y) => { const X = Math.round(x), Y = Math.round(y); if (X < 0 || Y < 0 || X >= g.w || Y >= g.h) return -1; const i = (Y * g.w + X) * 4; return g.tex[i + 3] < 0.5 ? -1 : g.tex[i] + g.tex[i + 1] + g.tex[i + 2] }, v = E.map(([c, lo], j) => { if (j < N * 0.18 || lo < 6) return NaN; const q = []; for (let r = 0; r < lo; r++) q.push(lum(c[0] - c[2] * r, c[1] - c[3] * r)); const ref = [...q.slice(0, Math.ceil(lo * 0.4))].sort((a, b) => a - b), m = ref[ref.length >> 1]; if (!(m > 0.25)) return NaN; for (let r = Math.ceil(lo * 0.3); r < lo; r++) if (q[r] < m * 0.58 && q.slice(r, r + 3).every((z) => z < m * 0.66)) return Math.max(2, r - 1) / lo; return 1 }), ok = v.filter((x) => x === x), cut = ok.filter((x) => x < 0.97); if (cut.length > ok.length * 0.5) { const s = [...cut].sort((a, b) => a - b), m = s[s.length >> 1]; if (s[s.length * 0.8 | 0] - s[s.length * 0.2 | 0] < 0.32) E.forEach((e, j) => { { const w = v.slice(Math.max(0, j - 2), j + 3).filter((x) => x < 0.97).sort((a, b) => a - b); e[1] *= lerp(1, w.length ? w[w.length >> 1] : m, smooth(0.06, 0.3, j / N)) } }) } } // 소매 안쪽에 드리운 그늘 골까지만 소매
    const med = (k) => { const v = E.map((e) => e[k]); E.forEach((e, j) => { if (j > 1 && j < N) { const t = [v[j - 1], v[j], v[Math.min(N, j + 1)], v[j - 2], v[Math.min(N, j + 2)]].sort((x, y) => x - y); e[k] = (t[1] + t[2] + t[3]) / 3 } }) }; med(1); med(2)
    const nT = halfT * 2, tail = E.slice(Math.floor(N * (short ? 0.75 : 0.5)), N - 1).map((e) => e[1] + e[2]).sort((x, y) => x - y), hwE = (tail[tail.length >> 1] ?? half0) / 2, sc = L / S.len
    const k0 = clamp(nT / Math.max(4, half0 * 2), 0.15, 6), kw = g.worn ? clamp(chestA / pitH, sc * 0.75, sc * 1.35) : clamp((len / (g.hemY - g.hsp)) * 0.78 * limbK(F), 0.3, 4), armW = (L / A.len < 0.62 ? 0.056 : 0.047) * (B.chest || 95) * px, k1 = Math.max(kw, Math.min(kw * (g.worn ? 1.7 : 1.45), armW / Math.max(3, hwE)))
    const V = [], T3 = [], Cn = 13, up = el.y > st.y + 3 * px, rows = [-0.22, -0.11, ...Array.from({ length: N + 1 }, (_, j) => j / N), 1 + Math.max(4, S.len * 0.03) / S.len]
    const Et = E.map((_, j) => { const f = j / N, c = dirOf(A, f * L, mix(t0, t1, f), gT), k = lerp(k0, k1, smooth(0, short ? 0.8 : 0.45, f)), q = smooth(0.12, 0.4, f), m = 0.45 * px; return [c, Math.max(E[j][1] * k, (rayArm(c, -1) + m) * q), Math.max(E[j][2] * k, (rayArm(c, 1) + m) * smooth(0, 0.14, f))] })
    const whole = g.slot === 'outer' && !g.worn && !short; if (whole) { const W0 = E.slice(Math.floor(N * 0.3), N).map((e) => e[1] + e[2]).sort((x, y) => x - y), w = W0[W0.length >> 1] / 2, kc = Math.max(kw, Math.min(kw * 1.35, 5.3 * px / Math.max(3, w))); Et.forEach((e, j) => { const k = lerp(clamp(k0, kc * 0.8, kc * 1.25), kc, smooth(0, 0.35, j / N)); e[1] = E[j][1] * k; e[2] = E[j][2] * k }) }
    if (up && !whole) { const lim = (/패딩|푸퍼|다운|점퍼|puffer|padd/i.test(o.name ?? '') ? 5.5 : g.slot === 'outer' ? 3 : 1.7) * px * Math.max(1, wd); Et.forEach((e, j) => { const q = smooth(0.15, 0.45, j / N), r = Math.max(rayArm(e[0], 1), 3.6 * px), ex = Math.max(0, e[2] - r - lim) * q; if (ex > 0) { e[2] -= ex; e[1] = Math.max(e[1], Math.min(e[1] + ex * 0.45, rayArm(e[0], -1) + 4.5 * px)) } }) } // 늘어뜨린 팔에서는 천이 팔 바깥면에 기대고, 남는 폭은 안쪽으로 처짐
    for (const k of [1, 2]) { const v = Et.map((e) => e[k]); Et.forEach((e, j) => { if (j && j < N) e[k] = Math.max(v[j], (v[j - 1] + v[j] + v[j + 1]) / 3) }) }
    for (const f of rows) { const fc = clamp(f), j = Math.min(N - 1, Math.floor(fc * N)), r = fc * N - j, cs = dirOf(S, f * S.len, mix(s0, s1, fc), gS), ct = dirOf(A, f * L, mix(t0, t1, fc), gT), es = [1, 2].map((k) => lerp(E[j][k], E[j + 1][k], r)), et = [1, 2].map((k) => lerp(Et[j][k], Et[j + 1][k], r))
      for (let i = 0; i < Cn; i++) { const u = i / (Cn - 1) * 2 - 1, z = u < 0 ? 0 : 1, m = 2.5 / Math.max(4, es[z]), w = u * (1 + m), x = cs[0] + cs[2] * w * es[z], y = cs[1] + cs[3] * w * es[z], t = T(x, y), q = smooth(0, lerp(0.24, 0.13, clamp(u * 1.4)), f); let X = lerp(t.x, ct[0] + ct[2] * w * et[z], q), Y = lerp(t.y, ct[1] + ct[3] * w * et[z], q)
        if (up && f > 0) { const ox = (X - a.x) * kk + 2.5 * px; if (ox > 0) Y = Math.max(Y, a.y - 0.9 * px + ox * 0.36 + ox * ox / (14 * px)) }
        V.push(X, Y, x, y, clamp(lerp(lerp(1, edge(F, t.u, g.worn, g.worn ? 1 : 1 - 0.16 * Math.abs(t.u) ** 3), t.f), !g.worn || F.cyl ? edge(F, u, g.worn, 1 - 0.12 * clamp(Math.abs(u) * et[z] / (7 * px)) ** 2) : 1, smooth(0, 0.3, f)), 0.55, 1)) } }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < Cn - 1; i++) { const q = j * Cn + i; T3.push([q, q + 1, q + Cn], [q + 1, q + Cn + 1, q + Cn]) }
    // 포즈용: 같은 소매를 어깨 관절에서 끝단까지 팔 전체 폭으로 곧게 편 것(몸통 조각이 섞이지 않음)
    const V2 = []; if (o.keep) { const A2 = poly([{ x: P.sh.x, y: P.sh.y }, el, end]), e1 = at(A, L), L2 = clamp(near(A2, e1.x, e1.y)[1], 4 * px, A2.len), s0b = -4 * px, W2 = Et.map((e, j) => { const s = lerp(s0b, L2, j / N), c = dirOf(A2, Math.max(0, s), 0, gT); return Math.max((e[1] + e[2]) / 2, (rayArm(c, 1) + rayArm(c, -1)) / 2 + 0.5 * px, s < 9 * px ? 5 * px : 0) }), cap0 = (W2[Math.round(N * (short ? 0.95 : 0.4))] || W2[N >> 1]) * (short ? 1.02 : 1.1), W3 = W2.map((v) => Math.min(v, Math.max(cap0, 4.6 * px))).map((_, j, Wc) => { let s = 0, c = 0; for (let q = -2; q <= 2; q++) { s += Wc[clamp(j + q, 0, N)]; c++ } return s / c })
      for (const f of rows) { const fc = clamp(f), j = Math.min(N - 1, Math.floor(fc * N)), r = fc * N - j, cs = dirOf(S, Math.max(0, f) * S.len, mix(s0, s1, fc), gS), sT = lerp(s0b, L2, Math.max(-0.02, f)), ct = dirOf(A2, sT, t1 * smooth(0.7, 1, fc), gT), w = lerp(W3[j], W3[j + 1], r); for (let i = 0; i < Cn; i++) { const u = i / (Cn - 1) * 2 - 1, e = lerp(E[j][u < 0 ? 1 : 2], E[j + 1][u < 0 ? 1 : 2], r), m = 1 - 1.2 / Math.max(5, e); V2.push(ct[0] + ct[2] * u * w, ct[1] + ct[3] * u * w, cs[0] + cs[2] * u * e * m, cs[1] + cs[3] * u * e * m, 1 - 0.1 * u * u) } } }
    const hw = (f) => { const v = clamp(f) * N, j = Math.min(N - 1, v | 0); return lerp(Math.min(E[j][1], E[j][2]), Math.min(E[j + 1][1], E[j + 1][2]), v - j) }
    let past = null; if (short && hm) { const ex = hm.A.x - hm.B.x, ey = hm.A.y - hm.B.y, l = Math.hypot(ex, ey) || 1, sg = (ey * hm.u[0] - ex * hm.u[1]) < 0 ? -1 : 1; past = (x, y) => ((x - hm.B.x) * ey - (y - hm.B.y) * ex) / l * sg } // 반팔 끝단 선을 넘어선 거리: 그 너머는 소매가 아니라 몸통 옆구리
    return { S, A, L, over, hw, past, whole, V: new Float32Array(V), V2: new Float32Array(V2), T: T3 }
  }
  const sa = mk(g.slA, g.tipA, g.pitA, p.a, g.hemSA), sb = mk(g.slB, g.tipB, g.pitB, p.b, g.hemSB)
  const whole = (!sa || sa.whole) && (!sb || sb.whole) && !!(sa || sb)
  const had = SPLIT.get(g), sp = had?.neck === o.neck ? had : { neck: o.neck, tex: carve(g, o.neck) }, tex = sp.tex, step = Math.max(5, Math.round((g.bb[3] - g.bb[1]) / 64)), X0 = g.bb[0] - step, Y0 = g.bb[1] - step, C = Math.ceil((g.bb[2] - X0) / step) + 2, Rr = Math.ceil((g.bb[3] - Y0) / step) + 2
  // 진동선 바깥과 겨드랑이 아래 옆선 바깥은 소매, 나머지는 몸통. 진동선 둘레는 둘 다 같은 자리로 옮겨져 이어짐
  const upOf = (x, y, k) => { const tp = k < 0 ? g.tipA : g.tipB, pt = k < 0 ? g.pitA : g.pitB, D = Math.hypot(pt.x - tp.x, pt.y - tp.y) || 1, nx = Math.abs(pt.y - tp.y) / D * k, ny = Math.abs(pt.x - tp.x) / D * (pt.x * k > tp.x * k ? -1 : 1); return [((x - tp.x) * nx + (Math.min(y, pt.y) - tp.y) * ny) / D, D] }
  const pyA = g.pitA.y, pyB = g.pitB.y, mesh = () => {
    const V = new Float32Array(C * Rr * 5), T3 = []
    for (let j = 0; j < Rr; j++) for (let i = 0; i < C; i++) { const x = X0 + i * step, y = Y0 + j * step, a = T(x, y); V.set([a.x, a.y, x, y, clamp(lerp(1, edge(F, a.u, g.worn, g.worn ? 1 : 1 - 0.16 * Math.abs(a.u) ** 3), a.f), 0.55, 1)], (j * C + i) * 5) }
    for (let j = 0; j < Rr - 1; j++) for (let i = 0; i < C - 1; i++) { const q = j * C + i, v = [q, q + 1, q + C, q + C + 1]; for (const t of [[v[0], v[1], v[2]], [v[1], v[3], v[2]]]) { let mx = 0; for (const [e, f] of [[0, 1], [1, 2], [2, 0]]) mx = Math.max(mx, Math.hypot(V[t[e] * 5] - V[t[f] * 5], V[t[e] * 5 + 1] - V[t[f] * 5 + 1])); if (mx < step * Math.max(vs, chestA / pitH, 0.2) * 4.5) T3.push(t) } }
    return [V, T3]
  }
  const tb = sp.tb ?? tex.slice(), ts = sp.ts ?? tex.slice(); if (!sp.tb) { // 몸통과 소매 가르기는 옷에만 달려 있어 한 번 한 것을 다시 씀
  const [gL, gR] = whole ? valley(g) : [g.L, g.R]
  for (let y = g.bb[1]; y <= g.bb[3]; y++) for (let x = g.bb[0]; x <= g.bb[2]; x++) {
    const i = (y * g.w + x) * 4; if (!tex[i + 3]) continue
    if (g.endY && y > g.endY) { ts[i] = ts[i + 1] = ts[i + 2] = ts[i + 3] = 0; continue }
    let r2 = 1, own = 0; const L = gL[y], R = gR[y], lf = x < (L + R) / 2, S = lf ? sa : sb; if (!S) { ts[i] = ts[i + 1] = ts[i + 2] = ts[i + 3] = 0; continue }
    const [up, D] = upOf(x, y, lf ? -1 : 1), py = lf ? pyA : pyB, z0 = smooth(py - 0.06 * D, py + 2, y), out = lf ? clamp(L - x - 1.5) : clamp(x - R - 1.5), hm = (lf ? eA : eB) + 4, sd2 = (R - L) * (g.worn ? 0.02 : 0.2), low = y > hm && (lf ? x < L + sd2 : x > R - sd2)
    const q = lerp(1 - smooth(0.04, 0.12, up), low ? 0 : 1 - out, z0), r = lerp(smooth(-0.12, -0.03, up), low ? 1 : lf ? 1 - clamp(x - L + 0.5) : 1 - clamp(R - x + 0.5), z0)
    if (g.worn && g.spx && y > py + 4 * g.spx) { const [, e, dd] = near(S.S, x, y); r2 = 1 - smooth(S.S.len - 0.5 * g.spx, S.S.len + 0.4 * g.spx, e); own = e > S.S.len * 0.4 && (lf ? x < L + (R - L) * 0.09 : x > R - (R - L) * 0.09) ? 1 - smooth(0.82, 1, Math.abs(dd) / S.hw(e / S.S.len)) : 0 } // 소매 끝 너머에 묻은 손 조각을 빼고, 몸통 옆선 안으로 들어온 소매는 소매로
    const gone = S.past && y > py - 2 && (lf ? x > L - (R - L) * 0.12 : x < R + (R - L) * 0.12) ? smooth(1, 3, S.past(x, y)) : 0
    for (let z = 0; z < 4; z++) { tb[i + z] *= Math.max(q * (1 - own), gone); ts[i + z] *= Math.max(r, own) * r2 * (1 - gone) }
  }
  { // 같은 옷감인데 빛을 달리 받아 소매만 희거나 잿빛이면 몸통 색에 맞춤(배색 소매는 그대로)
    const avg = (T, lf, k) => { const v = []; for (let y = g.bb[1]; y <= g.bb[3]; y += 2) for (let x = g.bb[0]; x <= g.bb[2]; x += 2) { const i = (y * g.w + x) * 4; if (T[i + 3] < 0.97 || (lf != null && (x < (g.L[y] + g.R[y]) / 2) !== lf)) continue; v.push([T[i] + T[i + 1] + T[i + 2], i]) } if (v.length < 60) return null; v.sort((a, b) => a[0] - b[0]); const q = v.slice(v.length * 0.3 | 0, Math.ceil(v.length * 0.8)); return [0, 1, 2].map((z) => q.reduce((s, e) => s + T[e[1] + z], 0) / q.length) }, B = avg(tb), SV = [avg(ts, true), avg(ts, false)], RT = SV.map((v) => (v && B ? (v[0] + v[1] + v[2] + 0.02) / (B[0] + B[1] + B[2] + 0.02) : 1)); if (B) for (const lf of [true, false]) { const Sv = SV[lf ? 0 : 1], oth = RT[lf ? 1 : 0], wide0 = oth > 0.82 && oth < 1.22; if (!Sv) continue; const lb = B[0] + B[1] + B[2] + 0.02, ls = Sv[0] + Sv[1] + Sv[2] + 0.02, dc = Math.max(...[0, 1, 2].map((z) => Math.abs(B[z] - Sv[z] * lb / ls))) * (Math.max(...B) < 0.35 ? 0.7 : 1); if (ls / lb < (wide0 ? 0.22 : 0.74) || ls / lb > (wide0 ? 1.9 : 1.34) || dc > 0.06) continue; // 한쪽 소매만 어두우면 그늘, 양쪽이 똑같이 다르면 배색
        const G = [0, 1, 2].map((z) => lerp(1, clamp(B[z] / Math.max(0.01, Sv[z]), 0.55, 3.4), 0.78)); for (let y = g.bb[1]; y <= g.bb[3]; y++) { const c = (g.L[y] + g.R[y]) / 2, y2 = y; for (let x = g.bb[0]; x <= g.bb[2]; x++) { if ((x < c) !== lf) continue; const i = (y2 * g.w + x) * 4; if (!ts[i + 3]) continue; const [up, D] = upOf(x, y, lf ? -1 : 1), w = Math.max(smooth(0, 0.45, up), y > (lf ? pyA : pyB) ? smooth(0, D * 0.3, y - (lf ? pyA : pyB)) : 0); for (let z = 0; z < 3; z++) ts[i + z] = Math.min(ts[i + 3], ts[i + z] * lerp(1, G[z], w)) } } } }
  sp.tb = tb; sp.ts = ts; SPLIT.delete(g); SPLIT.set(g, sp); if (SPLIT.size > 5) SPLIT.delete(SPLIT.keys().next().value) }
  const ts2 = !o.keep ? null : (sp.ts2 ??= (() => { const ts2 = ts.slice(); const st = []; for (let y = g.bb[1]; y <= g.bb[3]; y++) for (let x = g.bb[0]; x <= g.bb[2]; x++) { const i = y * g.w + x; if (tex[i * 4 + 3] > 0.5 && ts2[i * 4 + 3] < 0.6) { const lf = x < (g.L[y] + g.R[y]) / 2, [up] = upOf(x, y, lf ? -1 : 1); if (up > -0.3 && y < (lf ? pyA : pyB) + (g.hemY - g.hsp) * 0.05) st.push(i) } } if (st.length && st.length < g.w * g.h * 0.2) spread(ts2, g.w, g.h, st); return ts2 })()) // 진동선 안쪽 좁은 띠까지 소매 색을 넓혀 가장자리가 비지 않게
  let sfl = []; const rim = [], lt = layer(n, g.slot, { part: 'torso', sleeves: [sa, sb].map((q) => (q ? q.L / q.A.len : 0)), hem: hsT + len, hs: hsT })
  const [V1, M1] = mesh(); drawMesh(lt.d, W, H, tb, g.w, g.h, V1, M1)
  if (!o.noSleeve && (sa || sb)) { lt.sv = plane(n); if (o.keep) lt.sl = lt.sv }
  const sleeves = [0, 1].map((k) => { const q = k ? sb : sa; if (!q || o.noSleeve) return null; const s = new Float32Array(n * 4); drawMesh(s, W, H, ts, g.w, g.h, q.V, q.T); return s }); if (o.keep) lt.svd = [0, 1].map((k) => { const q = k ? sb : sa; if (!q || o.noSleeve) return null; const s = new Float32Array(n * 4); drawMesh(s, W, H, ts2, g.w, g.h, q.V2, q.T); return s })
  // 소매가 실제로 팔을 덮은 데까지를 재어, 맨팔은 그 아래에서만 나오게 함
  const aF = (i) => { const A = BL0.armsAt[i]; if (A < 0) return -1; const t = posOf(A); return t < 0.5 ? t : 0.5 + (t - 0.5) * 0.84 }
  sleeves.forEach((s, k) => { if (!s) return; const c = new Float32Array(64), t = new Float32Array(64); for (let i = 0; i < n; i++) { if (BL0.arms[i * 4 + 3] < 0.5) continue; const f = aF(i); if (f < 0 || sideOf(BL0.armsAt[i]) !== k) continue; const b = Math.min(63, f * 50 | 0); t[b]++; if (s[i * 4 + 3] + (f < lt.sleeves[k] - 0.03 ? lt.d[i * 4 + 3] : 0) > 0.5) c[b]++ } let e = -1; for (let b = 3; b < 56; b++) if (t[b] > 2 && c[b] > t[b] * 0.55) e = b; else if (e >= 0 && b - e > 3) break; if (e >= 0 && lt.sleeves[k] < 0.96) lt.sleeves[k] = clamp(Math.max((e + 1) / 50, lt.sleeves[k] * 0.7), 0, lt.sleeves[k] + 0.12) })
  const inHand = (i) => [p.a, p.b].some((S) => Math.hypot(i % W - lerp(S.wr.x, S.hand.x, 1.15), (i / W | 0) - lerp(S.wr.y, S.hand.y, 1.15)) < 8 * px) // 가슴이나 어깨께로 든 손은 옷 앞에
  if (!o.model) for (let i = 0; i < n; i++) { let a = (p.mh ?? p.m).arms[i]; if (a > 0.02 && lt.d[i * 4 + 3] > 0) { if ((sa || sb) && !inHand(i)) { const k = i % W < ax(i / W | 0) ? 0 : 1, f = BL0.armsAt[i] >= 0 ? aF(i) : armAt(p, i % W, i / W | 0), v = lt.sleeves[BL0.armsAt[i] >= 0 ? sideOf(BL0.armsAt[i]) : k]; a *= smooth(Math.max(0.12, v - 0.06), Math.max(0.2, v + 0.01), f) } } else continue; for (let k = 0; k < 4; k++) lt.d[i * 4 + k] *= 1 - a }
  for (const s of sleeves) if (s) for (let i = 0; i < n; i++) { const a = s[i * 4 + 3]; if (!a) continue; lt.sv[i] = Math.max(lt.sv[i], a); for (let k = 0; k < 4; k++) lt.d[i * 4 + k] = s[i * 4 + k] + lt.d[i * 4 + k] * (1 - a) } // 소매가 덮은 자리를 따로 기억(팔과 몸통 사이 그림자, 포즈)
  if (!o.noSleeve && !o.keep && !o.model) for (let i = 0; i < n; i++) { const a = smooth(0.3, 0.8, (p.mh ?? p.m).arms[i]); if (a > 0.01 && lt.d[i * 4 + 3] > 0 && inHand(i) && !BL0.armsWay.every((w) => w.hid)) for (let k = 0; k < 4; k++) lt.d[i * 4 + k] *= 1 - a }
  if (!o.noSleeve && (sa || sb) && !whole) { const st = []; for (let i = 0; i < n; i++) if (BL0.arms[i * 4 + 3] > 0.3 && lt.d[i * 4 + 3] < 0.6) { const f = aF(i), v = lt.sleeves[sideOf(BL0.armsAt[i])]; if (f > 0.02 && f < v - 0.035) st.push(i) } sfl = st; sleeveFill(lt.d, W, H, st, sleeves, BL0, aF, sideOf, px) } // 어깨와 소매 사이로 팔이 비치지 않게 옷감으로 메움
  plug(lt.d, W, H, 16 * px * px)
  if (!o.noSleeve && (sa || sb) && !whole) { // 겨드랑이에 묻어 온 상품 사진의 새까만 그늘 조각: 소매와 몸통 어느 쪽보다도 훨씬 어두운 작은 덩어리만 둘레 옷감으로
    const lum = (i) => lt.d[i * 4] + lt.d[i * 4 + 1] + lt.d[i * 4 + 2], A = [], B2 = []; for (let i = 0; i < n; i += 5) if (lt.d[i * 4 + 3] > 0.97) (lt.sv && lt.sv[i] > 0.5 ? A : B2).push(lum(i)); const md = (v) => { v.sort((a, b) => a - b); return v.length > 30 ? v[v.length * 0.4 | 0] : 9 }, lim = Math.min(md(A), md(B2)) * 0.5, dark = (v) => lim > 0.45 && v.filter((l) => l < lim).length > v.length * 0.07 // 줄무늬처럼 어두운 색이 옷 전체에 있으면 그늘이 아니라 무늬
    if (lim < 3 && lim > 0.06 && !dark(A) && !dark(B2)) for (const pt of [g.pitA, g.pitB]) { const c = T(pt.x, pt.y), R = 9 * px, x0 = Math.max(1, Math.round(c.x - R)), x1 = Math.min(W - 2, Math.round(c.x + R)), y0 = Math.max(1, Math.round(c.y - R)), y1 = Math.min(H - 2, Math.round(c.y + R)), st = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (lt.d[i * 4 + 3] > 0.3 && lum(i) / lt.d[i * 4 + 3] < lim && Math.hypot(x - c.x, y - c.y) < R) st.push(i) }
      if (st.length < 4 || st.length > 46 * px * px) continue; const M = plane(n); for (const i of st) M[i] = 1; const b = box(M, W, H, Math.max(1, 0.35 * px)), all = []; for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) { const i = y * W + x; if (b[i] > 0.12 && lt.d[i * 4 + 3] > 0.3) all.push(i) } for (const i of all) for (let v = 0; v < 4; v++) lt.d[i * 4 + v] = 0; spread(lt.d, W, H, all, 0.998) } }
  for (const [S, k] of [[p.a, -1], [p.b, 1]]) if (lt.sleeves[k < 0 ? 0 : 1] < 0.05 && !o.noSleeve) { const r = Math.abs(S.sh.x - p.neck.x) + 1.6 * px; for (let y = Math.max(0, Math.round(S.sh.y - 9 * px)); y < Math.min(H, S.sh.y + 9 * px); y++) for (let q = Math.floor(r - 1); q < r + 14 * px; q++) { const x = Math.round(p.neck.x + k * q), i = y * W + x; if (x < 0 || x >= W || !lt.d[i * 4 + 3]) continue; const a = 1 - smooth(r - 0.8, r + 0.8, q + 0.35 * Math.max(0, y - S.sh.y)); for (let z = 0; z < 4; z++) lt.d[i * 4 + z] *= a } } // 민소매의 어깨 천은 어깨 끝을 넘지 않음
  if (!o.noSleeve) for (const [q, S, k] of [[sa, p.a, -1], [sb, p.b, 1]]) { // 어깨 바깥으로 날개처럼 뻗은 소매 모서리는 팔을 따라 둥글게. 품이 넉넉한 옷은 그만큼 더 남김
    const s = lt.sleeves[k < 0 ? 0 : 1]; if (!q || s < 0.12) continue; const dx = S.el.x - S.sh.x, dy = S.el.y - S.sh.y, l2 = dx * dx + dy * dy || 1, lim = (/패딩|푸퍼|다운|점퍼|puffer|padd/i.test(o.name ?? '') ? 5.5 : g.slot === 'outer' ? 3 : 1.9) * Math.max(1, wd), X0 = Math.max(0, Math.round(Math.min(S.sh.x, S.el.x) - 18 * px)), X1 = Math.min(W - 1, Math.max(S.sh.x, S.el.x) + 18 * px), Y0 = Math.max(0, Math.round(S.sh.y - 9 * px)), Y1 = Math.min(H - 1, S.el.y)
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = y * W + x; if (!lt.d[i * 4 + 3]) continue; const ux = x - S.sh.x, uy = y - S.sh.y, t = clamp((ux * dx + uy * dy) / l2), side = (ux * dy - uy * dx) * k; if (side < 0 || ux * k < 0) continue; const r = (lerp(5, 4.1, t) + lim * lerp(0.55, 1.15, smooth(0, 0.5, t))) * px, a = (1 - smooth(r - 0.8, r + 0.8, Math.hypot(ux - dx * t, uy - dy * t))), f = lerp(a, 1, smooth(0.82, 0.98, t)); if (f < 1) for (let z = 0; z < 4; z++) lt.d[i * 4 + z] *= f } }
  if (!o.noSleeve) for (const [q, S, k] of [[sa, p.a, -1], [sb, p.b, 1]]) { // 어깨와 소매 사이가 계단처럼 꺼지지 않게, 어깨 끝에서 위팔까지 바깥선을 볼록하게 이음
    if (!q || lt.sleeves[k < 0 ? 0 : 1] < 0.12) continue; const y0 = Math.max(0, Math.round(S.sh.y - 9 * px)), y1 = Math.min(H - 1, Math.round(S.sh.y + Math.min(Math.max(17 * px, (S.el.y - S.sh.y) * 1.12), q.L * 0.9))), e = new Float32Array(y1 - y0 + 1).fill(-1), c = p.neck.x; let pk = 0
    for (let y = y0; y <= y1; y++) for (let r = 34 * px | 0; r > 4 * px; r--) { const x = Math.round(c + k * r); if (x >= 0 && x < W && lt.d[(y * W + x) * 4 + 3] > 0.5) { e[y - y0] = r; break } }
    const r0 = Math.abs(S.sh.x - c) - 2.2 * px, hull = []; for (let j = 0; j < e.length; j++) { if (e[j] < r0 && !hull.length) continue; if (e[j] < 0) continue; const P = [j, e[j]]; while (hull.length > 1) { const [u, v] = hull.slice(-2); if ((v[1] - u[1]) * (P[0] - u[0]) <= (P[1] - u[1]) * (v[0] - u[0])) hull.pop(); else break } hull.push(P) } if (hull.length < 2) continue
    const st = []; for (let j = 0; j < e.length; j++) if (e[j] > r0 - 3 * px) for (let z = Math.round(r0 - 5 * px); z < e[j]; z++) { const x = Math.round(c + k * z), i = (y0 + j) * W + x; if (x >= 0 && x < W && lt.d[i * 4 + 3] < 0.8 && lt.d[Math.max(0, i - Math.round(1.5 * px) * W) * 4 + 3] > 0.5) { for (let v = 0; v < 4; v++) lt.d[i * 4 + v] = 0; st.push(i) } }
    for (const i of sfl) if ((i % W < c ? -1 : 1) === k && aF(i) < 0.22) { for (let v = 0; v < 4; v++) lt.d[i * 4 + v] = 0; st.push(i) }
    for (let a = 0; a < hull.length - 1; a++) for (let j = hull[a][0]; j < hull[a + 1][0]; j++) { const r = lerp(hull[a][1], hull[a + 1][1], (j - hull[a][0]) / (hull[a + 1][0] - hull[a][0])), g1 = r - e[j]; if (g1 < 1 || g1 > 7 * px) continue; for (let z = Math.max(0, Math.floor(e[j]) - 1); z <= r; z++) { const x = Math.round(c + k * z), i = (y0 + j) * W + x; if (x >= 0 && x < W && lt.d[i * 4 + 3] < 0.9) { for (let v = 0; v < 4; v++) lt.d[i * 4 + v] = 0; st.push(i); rim.push(i); if (lt.sv) lt.sv[i] = 1 } } }
    if (st.length) { const M = plane(n); for (const i of st) M[i] = 1; spread(lt.d, W, H, st, 0.998); const R = Math.max(1, Math.round(0.8 * px)), b = box(M, W, H, 0.8 * px), src = lt.d.slice(); for (let y = Math.max(R, y0); y < y1 + R && y < H - R; y++) for (let x = R; x < W - R; x++) { const i = y * W + x; if (b[i] < 0.04 || src[i * 4 + 3] < 0.9) continue; const a = [0, 0, 0]; let m = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const j = i + v * W + u; if (src[j * 4 + 3] < 0.95) continue; m++; for (let z = 0; z < 3; z++) a[z] += src[j * 4 + z] } if (m) for (let z = 0; z < 3; z++) lt.d[i * 4 + z] = lerp(lt.d[i * 4 + z], a[z] / m, smooth(0.04, 0.4, b[i])) } } }
  if (lt.sv && !whole) mend(lt.d, lt.sv, sfl, rim, [sa && T(g.pitA.x, g.pitA.y), sb && T(g.pitB.x, g.pitB.y)].filter(Boolean), (i) => { const A = BL0.armsAt[i], S = (A < 0 ? i % W > p.neck.x : sideOf(A)) ? p.b : p.a, [u, v] = (A < 0 ? (i / W | 0) < S.el.y : posOf(A) < 0.5) ? [S.sh, S.el] : [S.el, S.wr], l = Math.hypot(v.x - u.x, v.y - u.y) || 1; return [(v.y - u.y) / l, (u.x - v.x) / l] }, W, H, px)
  if (lt.sv && (sa || sb) && !(whole && o.model)) for (let i = 0; i < n; i++) { const A = BL0.armsAt[i]; if (A < 0 || lt.d[i * 4 + 3] < 0.5 || lt.sv[i] > 0.99) continue; const f = aF(i), v = lt.sleeves[sideOf(A)]; if (v > 0.12 && f > 0.12 && f < v - 0.02) lt.sv[i] = Math.max(lt.sv[i], smooth(0.12, 0.18, f) * smooth(0.1, 0.5, BL0.arms[i * 4 + 3])) } // 소매가 덮은 팔 자리는 모두 소매로 적어, 그 위에 맨팔이나 그늘이 다시 그려지지 않게 함
  if (lt.sv && whole) settle(lt.d, lt.sv, W, H, px, { yp: hsT + pitT, ys: p.sh.y, nx: p.neck.x, nh: p.neck.half })
  drape(lt, p, g, o, W, H)
  if (whole) lt.whole = true
  if (!o.noSleeve && (sa || sb)) for (const [S, k] of [[p.a, -1], [p.b, 1]]) if (lt.sleeves[k < 0 ? 0 : 1] > 0.08 && S.wr.y > S.sh.y + 20 * px) trim(lt.d, lt.sv, W, H, px, p.neck.x, k, S.sh.y - 7 * px, S.hand.y, { min: 3 * px, win: 7.5, allow: 0.2, sil: lt.sleeves[k < 0 ? 0 : 1] < 0.62 ? p.sil ?? p.person : null })
  if (o.model && lt.sv && !o.noSleeve) for (const k of [0, 1]) if (lt.sleeves[k] > 0.08 && lt.sleeves[k] < 0.62) { let y0 = 0; for (let y = Math.round(p.sh.y); y < Math.min(H, p.hip.y); y++) { for (let x = k ? Math.round(p.neck.x) : 0, e = k ? W : Math.round(p.neck.x); x < e; x++) if (lt.sv[y * W + x] > 0.5 && lt.d[(y * W + x) * 4 + 3] > 0.5) { y0 = y; break } } if (y0) trim(lt.d, lt.sv, W, H, px, p.neck.x, k ? 1 : -1, y0 + 1, p.hip.y, { min: 3 * px, win: 9, allow: 0.3 }) } // 반팔 밑으로 몸통 옆선에서 튀어나온 조각
  return { layers: [lt], hem: hsT + len, sleeve: sa || sb ? (sa ?? sb).over ? 'long' : 'ok' : null, vs }
}

/** 바깥 윤곽에서 짧게 튀어나온 조각(소매 모서리, 밑단 끝의 뾰족한 천)을 둘레 선에 맞춰 잘라 냄. k: 왼쪽 -1, 오른쪽 1 */
function trim(d, sv, W, H, px, cx, k, ya, yb, { win = 4.6, allow = 0.35, min = 0, sil = null } = {}) { // sil: 몸. 몸보다 안쪽까지는 자르지 않음
  ya = Math.max(0, Math.round(ya)); yb = Math.min(H - 1, Math.round(yb)); const n = yb - ya + 1, w = Math.max(3, Math.round(win * px)); if (n < w + 2) return
  const e = new Float32Array(n).fill(-1); for (let j = 0; j < n; j++) for (let r = Math.round(36 * px); r > min; r--) { const x = Math.round(cx + k * r); if (x >= 0 && x < W && d[((ya + j) * W + x) * 4 + 3] > 0.5) { e[j] = r; break } }
  let a = 0, b = n - 1; while (a < n && e[a] < 0) a++; while (b > a && e[b] < 0) b--; if (b - a < w) return
  const lo = new Float32Array(n).fill(-1); for (let j = a; j + w - 1 <= b; j++) { let m = 1e9; for (let q = j; q < j + w; q++) m = Math.min(m, e[q]); lo[j] = m }
  for (let j = a + w; j <= b; j++) { let m = -1; for (let q = Math.max(a, j - w + 1); q <= j; q++) m = Math.max(m, lo[q]); if (m < 0 || e[j] <= m + allow * px) continue; let lim = m + allow * px * 0.5; if (sil) { let r = Math.round(e[j] + 3); while (r > lim && !(sil[(ya + j) * W + clamp(Math.round(cx + k * r), 0, W - 1)] > 0.5)) r--; lim = Math.max(lim, r + 0.5 * px) } for (let r = Math.floor(lim - 1); r <= e[j] + 4; r++) { const x = Math.round(cx + k * r); if (x < 0 || x >= W) break; const i = (ya + j) * W + x, f = 1 - smooth(lim - 0.8, lim + 0.8, r); for (let z = 0; z < 4; z++) d[i * 4 + z] *= f; if (sv) sv[i] *= f } }
}
/** 어깨선이 네모나게 뜨지 않게, 옷 윗선을 목 옆에서 팔까지 몸의 어깨 윤곽(옷 두께만큼 위)에 내려앉힘. 아래로 갈수록 덜 움직여 무늬가 꺾이지 않음 */
function drape(lt, p, g, o, W, H) {
  const px = p.px, sil = p.sil ?? p.person, nm = o.name ?? '', hood = /후드|후디|hood/i.test(nm), thick = (/패딩|푸퍼|다운|puffer|padd/i.test(nm) ? 2.6 : g.slot === 'outer' ? 1.3 : hood || /니트|스웨터|맨투맨|스웨트|knit|sweat/i.test(nm) ? 0.8 : 0.45) * px, y0 = Math.max(0, Math.round(p.chin.y)), yEnd = Math.min(H - 1, Math.round(p.sh.y + 16 * px)), nh = p.neck.half, near = nh * (hood ? 2 : 1.3), D = 21 * px
  for (const [S, k] of [[p.a, -1], [p.b, 1]]) {
    const R = Math.round(Math.abs(S.sh.x - p.neck.x) + 15 * px), yb = new Float32Array(R).fill(-1), yg = new Float32Array(R).fill(-1); let out = 0
    for (let r = Math.round(nh * 0.9); r < R; r++) { const x = Math.round(p.neck.x + k * r); if (x < 1 || x > W - 2) break; for (let y = y0; y < yEnd; y++) if (sil[y * W + x] > 0.5) { yb[r] = y; out = r; break } for (let y = Math.max(0, y0 - Math.round(6 * px)); y < yEnd; y++) if (lt.d[(y * W + x) * 4 + 3] > 0.5) { yg[r] = y; break } }
    if (!out) continue
    // 몸의 어깨선: 안쪽에서 바깥으로 내려가기만 하고, 몸이 끝난 바깥은 같은 기울기로 이어 감
    let y = -1; const line = new Float32Array(R); for (let r = Math.round(nh * 0.9); r < R; r++) { if (yb[r] >= 0 && r <= out) y = y < 0 ? yb[r] : clamp(yb[r], y - 0.2, y + 1.5); else y += 1.5; line[r] = y }
    const s0 = new Float32Array(R); for (let r = Math.round(nh * 0.9); r < R; r++) if (yg[r] >= 0) s0[r] = clamp(line[r] - thick - yg[r], 0, 9 * px) * smooth(near, near + 3.2 * px, r)
    const w = Math.max(1, Math.round(1.1 * px)), sh = new Float32Array(R); for (let r = 0; r < R; r++) { let a = 0, c = 0; for (let q = -w; q <= w; q++) if (r + q >= 0 && r + q < R && yg[r + q] >= 0) { a += s0[r + q]; c++ } sh[r] = c ? a / c : 0 }
    const C = new Float32Array(H * 5)
    for (let r = 0; r < R; r++) {
      const m = sh[r]; if (m < 0.4 || yg[r] < 0) continue; const x = Math.round(p.neck.x + k * r), t0 = Math.max(0, Math.floor(yg[r]) - 3), t1 = Math.min(H - 2, Math.ceil(yg[r] + D + m + 2)); for (let y = t0; y <= t1 + 1; y++) { const i = y * W + x; for (let z = 0; z < 4; z++) C[y * 5 + z] = lt.d[i * 4 + z]; C[y * 5 + 4] = lt.sv ? lt.sv[i] : 0 }
      let q = t0; const go = (v) => v + m * (1 - smooth(0, 1, (v - yg[r]) / D)) // 원래 자리 → 옮긴 자리
      for (let y = t0; y <= t1; y++) { const i = y * W + x; if (y < go(t0)) { for (let z = 0; z < 4; z++) lt.d[i * 4 + z] = 0; if (lt.sv) lt.sv[i] = 0; continue } while (q < t1 && go(q + 1) <= y) q++; const a = go(q), f = clamp((y - a) / Math.max(1e-3, go(q + 1) - a)); for (let z = 0; z < 4; z++) lt.d[i * 4 + z] = lerp(C[q * 5 + z], C[q * 5 + 5 + z], f); if (lt.sv) lt.sv[i] = lerp(C[q * 5 + 4], C[q * 5 + 9], f) }
    }
  }
}
const box1 = (s, i, W, H) => { let a = 0; for (const j of [i, i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < s.length) a = Math.max(a, s[j]); return a }

/** 소매가 덮지 못한 팔 자리를, 같은 높이 소매의 밝은 쪽 색으로 메우고 경계를 풀어 줌 */
function sleeveFill(d, W, H, st, sleeves, BL, aF, side, px) {
  if (!st.length) return; const N = 50, bin = [0, 1].map(() => Array.from({ length: N }, () => []))
  for (let i = 0; i < W * H; i++) { const A = BL.armsAt[i]; if (A < 0 || BL.arms[i * 4 + 3] < 0.5) continue; const k = side(A), s = sleeves[k]; if (!s || s[i * 4 + 3] < 0.95) continue; const b = Math.min(N - 1, aF(i) * N | 0); if (b >= 0) bin[k][b].push([s[i * 4] + s[i * 4 + 1] + s[i * 4 + 2], i]) }
  const col = bin.map((B, k) => { const c = B.map((v) => { if (v.length < 8) return null; v.sort((a, b) => a[0] - b[0]); const q = v.slice(v.length * 0.45 | 0, Math.ceil(v.length * 0.85)); return [0, 1, 2].map((z) => q.reduce((s, e) => s + sleeves[k][e[1] * 4 + z], 0) / q.length) }); return c.map((_, j) => { const s = [0, 0, 0]; let w = 0; for (let r = 0; r < N && (r < 4 || !w); r++) for (const z of r ? [j - r, j + r] : [j]) if (c[z]) { w++; for (let y = 0; y < 3; y++) s[y] += c[z][y] } return w ? s.map((v) => v / w) : null }) }).map((c, k) => { const all = bin[k].flat(); if (all.length < 20) return c; all.sort((a, b) => a[0] - b[0]); const q = all.slice(all.length * 0.45 | 0, Math.ceil(all.length * 0.8)), m = [0, 1, 2].map((z) => q.reduce((s, e) => s + sleeves[k][e[1] * 4 + z], 0) / q.length), lm = m[0] + m[1] + m[2]; return c.map((v) => { if (!v) return m; const l = v[0] + v[1] + v[2], t = clamp(l / lm, 0.9, 1.06) / Math.max(0.05, l / lm), f = Math.abs(t - 1) > 0.02 ? 0.65 : 0.3; return v.map((e, z) => lerp(e * t, m[z] * clamp(l / lm, 0.9, 1.06), f)) }) })
  const M = plane(W * H), miss = []; for (const i of st) { const k = side(BL.armsAt[i]), c = col[k]?.[Math.min(N - 1, Math.max(0, aF(i) * N | 0))]; if (!c) { miss.push(i); continue } const g = clamp((BL.arms[i * 4] + BL.arms[i * 4 + 1] + BL.arms[i * 4 + 2]) / 1.9, 0.72, 1.04), a = d[i * 4 + 3]; for (let z = 0; z < 3; z++) d[i * 4 + z] += c[z] * g * (1 - a); d[i * 4 + 3] = 1; M[i] = 1 }
  if (miss.length) spread(d, W, H, miss)
  const b = box(M, W, H, 0.7 * px), R = Math.max(1, Math.round(0.9 * px)), src = d.slice(); for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) { const i = y * W + x, t = 1 - Math.abs(b[i] - 0.5) * 2; if (b[i] < 0.03 || t < 0.1 || src[i * 4 + 3] < 0.98) continue; const a = [0, 0, 0]; let c = 0; for (let v = -R; v <= R; v += 1) for (let u = -R; u <= R; u += 1) { const j = i + v * W + u; if (src[j * 4 + 3] < 0.98) continue; c++; for (let z = 0; z < 3; z++) a[z] += src[j * 4 + z] } if (c) for (let z = 0; z < 3; z++) d[i * 4 + z] = lerp(d[i * 4 + z], a[z] / c, smooth(0.1, 0.6, t)) }
}

/** 긴소매의 윗부분: 상품 사진에서 진동선 둘레에 깃과 그늘이 섞이므로, 바로 아래 소매 옷감을 거울처럼 접어 올려 어깨까지 깨끗하게 이음 */
function shoulderCap(o, W, H, S, px) {
  const ax = S.el.x - S.sh.x, ay = S.el.y - S.sh.y, l1 = Math.hypot(ax, ay) || 1, ux = ax / l1, uy = ay / l1, bx = S.wr.x - S.el.x, by = S.wr.y - S.el.y, l2 = Math.hypot(bx, by) || 1, vx = bx / l2, vy = by / l2, T0 = 0.72, half = (t) => { const e = [0, 0], up = t < 1, cx = up ? S.sh.x + ax * t : S.el.x + bx * (t - 1), cy = up ? S.sh.y + ay * t : S.el.y + by * (t - 1), dx = up ? ux : vx, dy = up ? uy : vy; for (const q of [0, 1]) { let m = 0; for (let r = 0; r < 12 * px; r++) { const X = Math.round(cx + (q ? dy : -dy) * r), Y = Math.round(cy + (q ? -dx : dx) * r); if (X < 0 || Y < 0 || X >= W || Y >= H) break; if (o[(Y * W + X) * 4 + 3] > 0.5) { e[q] = r; m = 0 } else if (++m > px) break } } return e }
  const med = (t) => { const a = [], b = []; for (let d = -0.08; d <= 0.08; d += 0.04) { const e = half(t + d); a.push(e[0]); b.push(e[1]) } a.sort((x, y) => x - y); b.sort((x, y) => x - y); return [a[2], b[2]] }, H0 = med(T0); if (Math.min(...H0) < 1.5 * px) return
  // 윗부분이 이미 깨끗하면(빈틈이나 짙은 그늘 골이 없으면) 그대로 두고 모양만 다듬음
  const smp = (t0, t1) => { const v = []; for (let t = t0; t < t1; t += 0.03) for (let l = -0.75; l <= 0.75; l += 0.15) { const e = H0[l < 0 ? 0 : 1] * Math.abs(l), s = Math.sign(l), X = Math.round(t < 1 ? S.sh.x + ax * t + uy * e * s : S.el.x + bx * (t - 1) + vy * e * s), Y = Math.round(t < 1 ? S.sh.y + ay * t - ux * e * s : S.el.y + by * (t - 1) - vx * e * s), i = (Y * W + X) * 4; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; v.push(o[i + 3] < 0.7 ? -1 : o[i] + o[i + 1] + o[i + 2]) } return v }, lowV = smp(0.75, 1.4).filter((v) => v >= 0).sort((a, b) => a - b), mL = lowV[lowV.length >> 1] ?? 1, upV = smp(0.02, 0.6), p10 = lowV[lowV.length * 0.1 | 0] ?? 0, badV = upV.filter((v) => v < 0 || v < Math.min(p10 * 0.8, mL * 0.6)).length / Math.max(1, upV.length), K = smooth(0.05, 0.1, badV)
  const at = []; for (let j = 0; j <= 20; j++) at.push(med(T0 + j / 20 * 0.95)); const src = o.slice(), c0 = (H0[1] - H0[0]) / 2, h0 = (H0[0] + H0[1]) / 2, x0 = Math.min(S.sh.x, S.el.x) - 13 * px, x1 = Math.max(S.sh.x, S.el.x) + 13 * px, y0 = Math.min(S.sh.y, S.el.y) - 13 * px, y1 = Math.max(S.sh.y, S.el.y) + 13 * px
  const ms = plane(W * H); for (let y = Math.max(0, y0 | 0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x++) { const t = ((x - S.sh.x) * ux + (y - S.sh.y) * uy) / l1, lat = Math.abs((x - S.sh.x) * uy - (y - S.sh.y) * ux), i = y * W + x; if (t > -0.05 && t < T0 && lat < Math.max(...H0) * 0.8 && src[i * 4 + 3] < 0.9) ms[i] = 1 } const mb = box(box(ms, W, H, 1.6 * px), W, H, 1.6 * px) // 메운 자리와 원래 옷감이 만나는 곳을 넓게 풀어 단이 지지 않게
  for (let y = Math.max(0, y0 | 0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x++) { const qx = x - S.sh.x, qy = y - S.sh.y, t = (qx * ux + qy * uy) / l1, lat = qx * uy - qy * ux; if (t > T0 || t < -0.2 || Math.abs(lat) > 12 * px) continue; const i = (y * W + x) * 4, h = h0 * lerp(1.1, 1, smooth(0, T0, t)) * (t < 0 ? Math.sqrt(Math.max(0, 1 - (t * l1 / h0) ** 2)) : 1), c = c0 * smooth(0, T0, t), u = (lat - c) / Math.max(1, h), a = 1 - smooth(h - 0.8, h + 0.8, Math.abs(lat - c)), w = 1 - smooth(T0 - 0.2, T0, t)
    const t2 = T0 + (T0 - t) * 0.98, e = at[Math.min(20, Math.round((t2 - T0) / 0.95 * 20))], l = (e[1] - e[0]) / 2 + clamp(u, -0.94, 0.94) * (e[0] + e[1]) / 2, X = t2 < 1 ? S.sh.x + ax * t2 + uy * l : S.el.x + bx * (t2 - 1) + vy * l, Y = t2 < 1 ? S.sh.y + ay * t2 - ux * l : S.el.y + by * (t2 - 1) - vx * l, X0 = clamp(Math.floor(X), 0, W - 2), Y0 = clamp(Math.floor(Y), 0, H - 2), fx = clamp(X - X0), fy = clamp(Y - Y0), s = [0, 0, 0, 0]; for (const [p, q, f] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const j = ((Y0 + q) * W + X0 + p) * 4; for (let z = 0; z < 4; z++) s[z] += src[j + z] * f }
    if (s[3] < 0.5 || (K < 0.02 && src[i + 3] > 0.9)) { if (w > 0.5) for (let z = 0; z < 4; z++) o[i + z] *= a; continue } const k2 = Math.max(src[i + 3] > 0.9 ? K : 1, smooth(0.03, 0.4, mb[i >> 2])); for (let z = 0; z < 4; z++) o[i + z] = lerp(src[i + z] * (w > 0.5 ? a : 1), z < 3 ? s[z] / s[3] * a : a, w * k2) }
  // 몸쪽 그늘이 짙게 찍힌 소매: 같은 높이 바깥쪽 옷감을 비춰 고르게(팔이 몸에서 떨어져도 그늘이 얼룩으로 남지 않음)
  const cur = o.slice(), lu = plane(W * H), al = plane(W * H), ya = Math.max(0, Math.min(S.sh.y, S.wr.y) - 10 * px | 0), yb = Math.min(H, Math.max(S.wr.y, S.el.y) + 4 * px), xa = Math.max(0, Math.min(S.sh.x, S.el.x, S.wr.x) - 13 * px | 0), xb = Math.min(W, Math.max(S.sh.x, S.el.x, S.wr.x) + 13 * px); for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const i = y * W + x, a = cur[i * 4 + 3]; if (a > 0.9) { lu[i] = (cur[i * 4] + cur[i * 4 + 1] + cur[i * 4 + 2]) / 3; al[i] = 1 } } const lb = box(lu, W, H, 1.1 * px), ab = box(al, W, H, 1.1 * px), L = (i) => lb[i] / Math.max(0.01, ab[i]), mem = new Map()
  const hf = (t) => { const j = Math.round(t * 40); let v = mem.get(j); if (!v) { const e = []; for (let q = -2; q <= 2; q++) e.push(half(clamp(j / 40 + q * 0.03, 0, 1.96))); v = [0, 1].map((k) => e.map((z) => z[k]).sort((m, n) => m - n)[2]); mem.set(j, v) } return v }
  for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const i = y * W + x; if (cur[i * 4 + 3] < 0.05) continue; const t1 = ((x - S.sh.x) * ux + (y - S.sh.y) * uy) / l1, t3 = ((x - S.el.x) * vx + (y - S.el.y) * vy) / l2, up = t1 < 1 && (t3 <= 0 || t1 < 0.97), t = up ? t1 : 1 + t3; if (t < -0.15 || t > 1.9) continue; const O = up ? S.sh : S.el, dx = up ? ux : vx, dy = up ? uy : vy, lat = (x - O.x) * dy - (y - O.y) * dx, e = hf(clamp(t, 0, 1.96)), c = (e[1] - e[0]) / 2, h = (e[0] + e[1]) / 2; if (h < 1.5 * px) continue; const u = (lat - c) / h; if (Math.abs(u) < 0.08 || Math.abs(u) > 1.2) continue
    const l2b = c - clamp(u, -0.9, 0.9) * h, X = Math.round(x + (l2b - lat) * dy), Y = Math.round(y - (l2b - lat) * dx), j = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || cur[j * 4 + 3] < 0.95) continue; const r = L(i) / Math.max(0.02, L(j)), g = (1 - smooth(0.72, 0.9, r)) * smooth(0.05, 0.3, Math.abs(u)); if (g < 0.01) continue; const a = cur[i * 4 + 3]; for (let z = 0; z < 3; z++) o[i * 4 + z] = lerp(cur[i * 4 + z], cur[j * 4 + z] / cur[j * 4 + 3] * a * 0.97, g) }
}

/** 둘레의 옷감 색을 안쪽으로 번지게 해 채움 */
function spread(d, W, H, st, dim = 0.99) {
  const q = new Set(st); while (q.size) { const done = []; for (const i of q) { let c = 0, r = 0, g = 0, b = 0; for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (j >= 0 && j < W * H && !q.has(j) && d[j * 4 + 3] > 0.5) { const a = d[j * 4 + 3]; c++; r += d[j * 4] / a; g += d[j * 4 + 1] / a; b += d[j * 4 + 2] / a } if (c) done.push([i, r / c, g / c, b / c]) } if (!done.length) break; for (const [i, a, b, c] of done) { q.delete(i); d[i * 4] = a * dim; d[i * 4 + 1] = b * dim; d[i * 4 + 2] = c * dim; d[i * 4 + 3] = 1 } }
}

/** 옷 안쪽에 뚫린 작은 구멍을 둘레 색으로 메움(바깥이나 앞섶과 이어진 틈은 그대로) */
function plug(d, W, H, max) {
  const n = W * H, seen = new Uint8Array(n), st = []
  for (let s = 0; s < n; s++) { if (seen[s] || d[s * 4 + 3] >= 0.6) continue; st.length = 0; st.push(s); seen[s] = 1; let out = false
    for (let p = 0; p < st.length; p++) { const i = st[p], x = i % W; if (x === 0 || x === W - 1 || i < W || i >= n - W) out = true; for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < n && !seen[j] && d[j * 4 + 3] < 0.6) { seen[j] = 1; st.push(j) } }
    if (out || st.length > max) continue
    spread(d, W, H, st)
  }
}

function warpBottom(p, g, sz, B, o, W, H) {
  const px = p.px, n = W * H, body = bodyHalf(p, B), ax = axis(p), F = o.fit, wd = o.wide
  sz = { rise: 26, thigh: 30, hem: 20, ...sz }; const rise = sz.rise * 0.8, low = Math.max(0, sz.rise - 29) * 0.35, cr = p.crotch.y + (low + o.dy) * px, wy = cr - (rise + low * 0.2) * px
  const ground = p.heel - 0.4 * px, insS = (g.hemA + g.hemB) / 2 - g.crotch
  const total = sz.length * px * o.len, inseam = Math.max(3 * px, total - sz.rise * px)
  const w2 = Math.max(wideOf(F, 'waist', sz.waist / 2, px, body(wy), wd), floor(F, 'waist', body(wy), px, 1.02)), h2 = Math.max(wideOf(F, 'hip', sz.hip / 2, px, body(p.hip.y), wd), floor(F, 'hip', body(p.hip.y), px, 1.03))
  const cx = (y) => ax(y) + o.dx * px, stack = cr + inseam > ground
  const yi = (y) => clamp(Math.round(y), 0, g.h - 1)
  let map
  if (!g.legs) {
    const ws = Math.max(5, (g.OB[yi(g.waistY + 4)] - g.OA[yi(g.waistY + 4)]) / 2), L = Math.min(total, ground - wy), Hs = Math.max(8, (g.hemA + g.hemB) / 2 - g.waistY)
    map = (x, y) => { const q = yi(y), a = g.OA[q], b = g.OB[q], u = (x - (a + b) / 2) / Math.max(4, (b - a) / 2), Y = wy + (y - g.waistY) / Hs * L; let A = w2 * (b - a) / 2 / ws; A = Math.max(A, body(Math.min(Y, p.hip.y)) * 1.03); return { x: cx(Math.min(Y, p.hip.y + 8 * px)) + (g.worn ? u : lerp(u, Math.sin(clamp(u, -1, 1) * Math.PI / 2), 0.6)) * A, y: Y, u, s: edge(F, u, g.worn, 1) } }
  } else {
    const legX = (S, y, k) => { const hx = cx(cr) + k * h2 * 0.5, a = [[cr, hx], [S.kn.y, S.kn.x], [S.an.y, S.an.x], [S.an.y + 30 * px, S.an.x]]; if (y <= cr) return hx; for (let i = 0; i < 3; i++) if (y <= a[i + 1][0]) { const t = (y - a[i][0]) / Math.max(1, a[i + 1][0] - a[i][0]); return lerp(a[i][1], a[i + 1][1], t) } return S.an.x }
    const bT = B.hip * 0.595 * VIS * px * (F.base ? body(p.hip.y) / (B.hip * VIS * 1.04 * px) : 1), th = Math.max(wideOf(F, 'thigh', sz.thigh, px, bT, wd), F.base ? floor(F, 'thigh', bT, px, 1) : bT * wd * (1 + F.slim)), hm = Math.max(wideOf(F, 'hem', sz.hem, px, 0, wd), 3.6 * px * wd)
    const srcHalf = (k, y) => { const q = yi(y); return Math.max(3, (k < 0 ? g.IA[q] - g.OA[q] : g.OB[q] - g.IB[q]) / 2) }
    map = (x, y, k) => {
      const q = yi(y), out = k < 0 ? g.OA[q] : g.OB[q], inn = k < 0 ? g.IA[q] : g.IB[q], w = Math.max(3, Math.abs(out - inn)), f = (x - inn) * k / w // 안쪽 0 → 바깥 1
      if (y <= g.crotch) {
        const t = (y - g.waistY) / Math.max(4, g.crotch - g.waistY), Y = lerp(wy, cr, t), A = lerp(w2, h2, smooth(0, 0.75, t)), s = lerp(Math.sin(clamp(f, 0, 1) * Math.PI / 2) + Math.max(0, f - 1) + Math.min(0, f), f, g.worn ? 1 : 0.35)
        return { x: cx(Y) + k * s * A, y: Y, s: edge(F, clamp(f, 0, 1.2), g.worn, g.worn ? 1 : 1 - 0.14 * clamp(f) ** 3) * innerSide(F, f, (Y - cr) / Math.max(1, ground - cr)) }
      }
      const hemS = k < 0 ? g.hemA : g.hemB, t = (y - g.crotch) / Math.max(4, hemS - g.crotch); let Y = cr + t * inseam
      if (stack) Y = Math.min(ground + 1.2 * px, cr + (ground - cr) * (t < 1 ? t ** 0.96 : t))
      const S = k < 0 ? p.a : p.b, c = legX(S, Y, k), kneeT = 0.5, hw = t < kneeT ? lerp(th, lerp(th, hm, 0.62), t / kneeT) : lerp(lerp(th, hm, 0.62), hm, clamp((t - kneeT) / (1 - kneeT)))
      let a = c - k * hw, b = c + k * hw; const j = smooth(0, 0.16, t); a = lerp(cx(cr), a, j); b = lerp(cx(cr) + k * h2, b, smooth(0, 0.3, t)); { const own = (c - cx(Y)) * k, lb = lerp(own - hw, -0.3 * px, smooth(0.1, 0.55, own / hw)); if ((a - cx(Y)) * k < lb) a = cx(Y) + k * lb } // 다리를 꼬지 않았으면 안쪽 선은 가운데를 넘지 않음
      const u = f * 2 - 1, r = g.worn ? f : lerp(f, (Math.sin(clamp(u, -1, 1) * Math.PI / 2) + 1) / 2, 0.5 * j) + (f > 1 ? f - 1 : f < 0 ? f : 0) * (g.worn ? 0 : 0.5)
      return { x: lerp(a, b, r), y: Y, s: edge(F, u < 0 ? u * j : u, g.worn, g.worn ? 1 : 1 - 0.13 * Math.abs(clamp(u, -1, 1)) ** 3) * innerSide(F, f, t) }
    }
  }
  const step = Math.max(4, Math.round((g.bb[3] - g.bb[1]) / 80)), tex = g.tex, L = layer(n, g.slot, { part: 'bottom' })
  const mid = (y) => (g.IA[yi(y)] + g.IB[yi(y)]) / 2
  for (const k of g.legs ? (p.a.an.y > p.b.an.y ? [1, -1] : [-1, 1]) : [0]) { // 앞에 있는 다리(발이 더 아래)를 나중에
    const C = 15, Y0 = g.bb[1] - step, Rr = Math.ceil((g.bb[3] - Y0) / step) + 2, V = new Float32Array(C * Rr * 5), T = []
    for (let j = 0; j < Rr; j++) for (let i = 0; i < C; i++) {
      const y = Y0 + j * step, q = yi(y); let x
      if (!k) { const a = g.OA[q], b = g.OB[q]; x = lerp(a - 6, b + 6, i / (C - 1)) } else { const inn = y <= g.crotch ? mid(y) : k < 0 ? g.IA[q] + 2 : g.IB[q] - 2, out = k < 0 ? g.OA[q] - 6 : g.OB[q] + 6; x = lerp(inn, out, i / (C - 1)) }
      const m = map(x, y, k); V.set([m.x, m.y, x, y, m.s ?? 1], (j * C + i) * 5)
      if (j < Rr - 1 && i < C - 1) { const z = j * C + i; T.push([z, z + 1, z + C], [z + 1, z + C + 1, z + C]) }
    }
    drawMesh(L.d, W, H, tex, g.w, g.h, V, T)
  }
  if (g.legs) { const yb = Math.min(ground, cr + inseam) + 7 * px; for (const k of [-1, 1]) trim(L.d, null, W, H, px, cx(cr), k, cr + (ground - cr) * 0.25, yb, { min: 2 * px, win: 6, sil: p.sil ?? p.person }) }
  return { layers: [L], hem: g.legs ? Math.min(ground, cr + inseam) : wy + total, stack: g.legs && inseam > ground - cr + 1.5 * px, waist: wy }
}

/** 네모난 소품을 제자리에 놓음 */
function place(g, W, H, name, { x, y, w, h, rot = 0, mir = 1, ay = 0.5 }, bb = g.bb) {
  const L = layer(W * H, name), bw = bb[2] - bb[0] + 1, bh = bb[3] - bb[1] + 1; const s = w ? w / bw : h / bh, sy = w && h ? h / bh : s, c = Math.cos(rot), q = Math.sin(rot), V = [], T = []
  const N = 6; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = bb[0] - 2 + (bw + 3) * i / N, v = bb[1] - 2 + (bh + 3) * j / N, dx = (u - bb[0] - bw / 2) * s * mir, dy = (v - bb[1] - bh * ay) * sy; V.push(x + dx * c - dy * q, y + dx * q + dy * c, u, v, 1); if (i < N && j < N) { const z = j * (N + 1) + i; T.push([z, z + 1, z + N + 1], [z + 1, z + N + 2, z + N + 1]) } }
  drawMesh(L.d, W, H, g.tex, g.w, g.h, V, T); return L
}

function parts(g) { // 신발 두 짝 나누기
  const { w, al } = g, [x0, y0, x1, y1] = g.bb, col = []
  for (let x = x0; x <= x1; x++) { let c = 0; for (let y = y0; y <= y1; y++) if (al[y * w + x] > 0.5) c++; col.push(c) }
  let best = null, s = -1; const L = col.length
  for (let i = Math.floor(L * 0.25); i < L * 0.75; i++) { if (col[i] <= (y1 - y0) * 0.02) { if (s < 0) s = i } else if (s >= 0) { if (!best || i - s > best[1] - best[0]) best = [s, i]; s = -1 } }
  const fit = (a, b) => { let t = y1, m = y0; for (let x = a; x <= b; x++) for (let y = y0; y <= y1; y++) if (al[y * w + x] > 0.5) { if (y < t) t = y; if (y > m) m = y } return [a, t, b, m] }
  if (!best && (y1 - y0) / (x1 - x0) > 0.72) { let m = 1e9, k = L >> 1; for (let i = Math.floor(L * 0.4); i < L * 0.6; i++) if (col[i] < m) { m = col[i]; k = i } best = [k, k + 1] }
  if (best) return [fit(x0, x0 + best[0] - 1), fit(x0 + best[1], x1)]
  const h3 = (a, b) => { let s = 0, c = 0; for (let x = a; x < b; x++) { s += col[x - x0]; c++ } return s / c }, th = (x1 - x0) / 3 | 0
  return [g.bb, g.bb, h3(x0, x0 + th) > h3(x1 - th, x1) ? 1 : -1] // 굽이 왼쪽이면 앞코는 오른쪽
}

/** 주머니에 손을 넣은 사진: 손으로 잡힌 자리에 섞인 옛 바지 조각을 손에서 뺌 */
function handMask(p) {
  if (p.mh) return p.mh; const { w: W, h: H, d, m, px, tone } = p, arms = m.arms.slice(), t = Math.max(0.05, tone[0] - tone[2])
  for (const S of [p.a, p.b]) { const R = 11 * px, cx = lerp(S.wr.x, S.hand.x, 0.7), cy = lerp(S.wr.y, S.hand.y, 0.7); for (let y = Math.max(0, cy - R | 0); y < Math.min(H, cy + R); y++) for (let x = Math.max(0, cx - R | 0); x < Math.min(W, cx + R); x++) { const i = y * W + x; if (arms[i] < 0.02 || Math.hypot(x - cx, y - cy) > R) continue; const l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765, lt = (tone[0] + tone[1] + tone[2]) / 3; arms[i] *= smooth(0.22, 0.45, (d[i * 4] - d[i * 4 + 2]) / 255 / t / Math.max(0.35, Math.min(1, l / lt))) } }
  return (p.mh = { ...m, arms })
}

/** 그려 넣은 살(S)이 진짜 살(K)과 만나는 곳의 색 차이를 그려 넣은 쪽으로 번지게 함 */
function sewSkin(out, S, K, W, H, px, { lo, hi, Y0, Y1 }) {
  const s = Math.max(1, Math.round(px * 0.45)), w = Math.ceil(W / s), h = Math.ceil(H / s), N = w * h, q0 = new Float32Array(N), q1 = new Float32Array(N), c0 = new Float32Array(N * 3), c1 = new Float32Array(N * 3), D = new Float32Array(N * 3), fix = new Uint8Array(N), ins = []
  for (let y = Y0; y < Y1; y++) { const q = (y / s | 0) * w, k0 = y * W; for (let i = lo[y], e = hi[y]; i < e; i++) { const a = S[i] > 0.85; if (!a && !(K[i] > 0.5)) continue; const j = q + ((i - k0) / s | 0), C = a ? c1 : c0, z = j * 3, o = i * 3; if (a) q1[j]++; else q0[j]++; C[z] += out[o]; C[z + 1] += out[o + 1]; C[z + 2] += out[o + 2] } }
  const avg = (C, Q, j, r) => { const x0 = j % w, y0 = j / w | 0, a = [0, 0, 0]; let t = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const X = x0 + u, Y = y0 + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const z = Y * w + X; t += Q[z]; for (let k = 0; k < 3; k++) a[k] += C[z * 3 + k] } return t > s * s * 1.2 ? a.map((v) => v / t) : null }
  let any = 0; for (let j = 0; j < N; j++) if (q1[j]) { ins.push(j); let nb = 0; const x0 = j % w, y0 = j / w | 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x0 + u, Y = y0 + v; if (X >= 0 && Y >= 0 && X < w && Y < h) nb += q0[Y * w + X] } if (nb < s) continue; const A = avg(c0, q0, j, 3), B = avg(c1, q1, j, 2); if (A && B) { const la = A[0] + A[1] + A[2], lb = B[0] + B[1] + B[2]; if (la < lb * 0.55 || la > lb * 1.4 || A[2] > A[0] * 1.02) continue; fix[j] = 1; any++; for (let k = 0; k < 3; k++) D[j * 3 + k] = clamp(A[k] - B[k], -0.18, 0.13) } }
  if (!any) return
  { const J = ins.filter((j) => !fix[j]), Z = J.length, a4 = new Int32Array(Z * 4), t0 = new Float64Array(Z), E = new Float32Array(N * 3 + 3); E.set(D); J.forEach((j, z) => { const x = j % w; let t = 0.0016; [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w].forEach((v, e) => { const ok = v >= 0 && v < N && q1[v]; if (ok) t += 0.25; a4[z * 4 + e] = (ok ? v : N) * 3 }); t0[z] = t }) // 바깥 이웃은 늘 0인 자리(N)를 가리킴
    const j3 = Int32Array.from(J, (j) => j * 3); for (let it = 0; it < 320; it++) for (let c = 0; c < Z; c++) { const z = it & 1 ? c : Z - 1 - c, j = j3[z], e = z * 4, a = a4[e], b = a4[e + 1], g = a4[e + 2], h1 = a4[e + 3], t = t0[z]; E[j] = (E[a] + E[b] + E[g] + E[h1]) * 0.25 / t; E[j + 1] = (E[a + 1] + E[b + 1] + E[g + 1] + E[h1 + 1]) * 0.25 / t; E[j + 2] = (E[a + 2] + E[b + 2] + E[g + 2] + E[h1 + 2]) * 0.25 / t }
    D.set(E.subarray(0, N * 3)) }
  const Q = new Float32Array(N), sm = D.slice(); for (const j of ins) Q[j] = 1; for (const j of ins) { const x0 = j % w, y0 = j / w | 0; for (let k = 0; k < 3; k++) { let a = 0, t = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x0 + u, Y = y0 + v; if (X >= 0 && Y >= 0 && X < w && Y < h && Q[Y * w + X]) { a += D[(Y * w + X) * 3 + k]; t++ } } sm[j * 3 + k] = a / t } }
  for (let y = Y0; y < Y1; y++) { const fy = (y + 0.5) / s - 0.5, Y = Math.floor(fy), v = fy - Y; for (let i = lo[y], e = hi[y]; i < e; i++) { if (S[i] < 0.02) continue; const fx = (i - y * W + 0.5) / s - 0.5, X = Math.floor(fx), u = fx - X; let t = 0, r = 0, g = 0, b = 0
    for (let c = 0; c < 4; c++) { const xx = X + (c & 1), yy = Y + (c >> 1); if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const z = yy * w + xx; if (!Q[z]) continue; const f = c === 0 ? (1 - u) * (1 - v) : c === 1 ? u * (1 - v) : c === 2 ? (1 - u) * v : u * v; t += f; r += sm[z * 3] * f; g += sm[z * 3 + 1] * f; b += sm[z * 3 + 2] * f }
    if (t > 0) { const o = i * 3, k = S[i]; out[o] = clamp(out[o] + r / t * k); out[o + 1] = clamp(out[o + 1] + g / t * k); out[o + 2] = clamp(out[o + 2] + b / t * k) } } }
}

/** 사람·팔다리·옷이 있는 범위를 줄마다 [시작, 끝)으로 잰 뒤 둘레를 넉넉히 넓힘. 그 밖은 배경 그대로라 계산하지 않음 */
function reach(p, BL, L, W, H, mats = []) {
  const own = (p.rows ??= (() => { const a = new Int32Array(H).fill(W), b = new Int32Array(H).fill(-1), P = [p.person, ...Object.keys(p.m).filter((k) => k !== 'bg').map((k) => p.m[k])]; for (const q of P) widen(a, b, q, 1, 0, W, H); return [a, b] })())
  const a = own[0].slice(), b = own[1].slice(), R = Math.ceil(7 * p.px) + 2, lo = new Int32Array(H), hi = new Int32Array(H); let Y0 = H, Y1 = 0
  for (const q of [BL.armsAt, BL.legsAt]) for (let y = 0; y < H; y++) { const k = y * W; for (let x = 0; x < a[y]; x++) if (q[k + x] >= 0) { a[y] = x; break } for (let x = W - 1; x > b[y]; x--) if (q[k + x] >= 0) { b[y] = x; break } }
  for (const l of L) { widen(a, b, l.d, 4, 3, W, H); if (l.sl) widen(a, b, l.sl, 1, 0, W, H); for (const s of l.svd ?? []) if (s) widen(a, b, s, 4, 3, W, H) }
  for (const [y0, y1, x0, x1] of mats) for (let y = y0; y < y1; y++) { a[y] = Math.min(a[y], x0); b[y] = Math.max(b[y], Math.ceil(x1)) }
  for (let y = 0; y < H; y++) { let u = W, v = -1; for (let q = Math.max(0, y - R), e = Math.min(H - 1, y + R); q <= e; q++) { if (a[q] < u) u = a[q]; if (b[q] > v) v = b[q] } if (v < 0) { lo[y] = hi[y] = y * W; continue } lo[y] = y * W + Math.max(0, u - R); hi[y] = y * W + Math.min(W, v + R + 1); Y0 = Math.min(Y0, y); Y1 = y + 1 }
  return [Y0, Y1, lo, hi]
}
const wide = (lo, hi, Y0, Y1, W) => { let a = W, b = 0; for (let y = Y0; y < Y1; y++) { a = Math.min(a, lo[y] - y * W); b = Math.max(b, hi[y] - y * W) } return a < b ? [a, b] : [0, W] }
function widen(a, b, q, s, o, W, H) { for (let y = 0; y < H; y++) { const k = y * W; for (let x = 0; x < a[y]; x++) if (q[(k + x) * s + o] > 0) { a[y] = x; break } for (let x = W - 1; x > b[y]; x--) if (q[(k + x) * s + o] > 0) { b[y] = x; break } } }

export function compose(p, items, B, opt, log = {}) {
  if (opt.plate) { const pl = scene(p), o = new Uint8ClampedArray(p.w * p.h * 4); for (let i = 0; i < p.w * p.h; i++) { for (let k = 0; k < 3; k++) o[i * 4 + k] = pl[i * 3 + k] * 255; o[i * 4 + 3] = 255 } return { d: o, info: {}, cover: p.person } }
  const { w: W, h: H, d } = p, m = handMask(p), n = W * H, px = p.px, get = (s) => items.find((i) => i.slot === s)
  const foto = (d.f01 ??= (() => { const f = new Float32Array(n * 3); for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { f[k] = d[j] / 255; f[k + 1] = d[j + 1] / 255; f[k + 2] = d[j + 2] / 255 } return f })())
  const back = opt.backdrop ? studio(W, H, opt.backdrop, p) : scene(p), info = {}, base = opt.backdrop ? back : foto, out = base.slice()
  const cover = p.person.slice() // 사람+옷이 있는 곳(그림자는 여기에만)
  const top = get('top'), outer = get('outer'), dress = get('dress'), bottom = get('bottom') ?? get('skirt'), shoes = get('shoes'), hat = get('hat'), socks = get('socks')
  const newTop = top || dress || (outer && m.top.some((v) => v > 0.9) && opt.dropOld), newBottom = bottom || dress
  const FT = fitOf(opt.fit)
  { // 지금 설정과 예전 계산의 화면 폭(cm, 전체 폭)
    const b = bodyHalf(p, B), F0 = { ...FT, proj: false, base: false, slim: 0 }, bC = b(p.sh.y + (p.hip.y - p.sh.y) * 0.3), bE = B.chest * VIS * px, hE = B.hip * VIS * 1.04 * px, row = {}, put = (k, now, old) => { row[k] = { now: Math.round(now * 20 / px) / 10, old: Math.round(old * 20 / px) / 10 } }
    for (const it of [outer, top ?? dress].filter(Boolean)) if (it.sz?.chest) { const k = it.slot === 'top' && outer ? 'inner' : it.slot, w = it.adj?.wide ?? 1; put(it.slot === 'outer' ? 'outer' : 'top', Math.max(wideOf(FT, k, it.sz.chest / 2, px, bC, w), floor(FT, k, bC, px, 1.03)), Math.max(wideOf(F0, k, it.sz.chest / 2, px, bE, w), bE * (it.slot === 'outer' ? 1.1 : 1.035))) }
    const bt = bottom; if (bt?.sz && bt.slot === 'bottom') { const s = { thigh: 30, hem: 20, hip: 100, ...bt.sz }, w = bt.adj?.wide ?? 1, t0 = B.hip * 0.595 * VIS * px, t1 = t0 * (FT.base ? b(p.hip.y) / hE : 1); put('hip', Math.max(wideOf(FT, 'hip', s.hip / 2, px, b(p.hip.y), w), floor(FT, 'hip', b(p.hip.y), px, 1.03)), Math.max(wideOf(F0, 'hip', s.hip / 2, px, hE, w), hE * 1.03)); put('thigh', Math.max(wideOf(FT, 'thigh', s.thigh, px, t1, w), FT.base ? floor(FT, 'thigh', t1, px, 1) : t1 * (1 + FT.slim)), Math.max(wideOf(F0, 'thigh', s.thigh, px, t0, w), t0)); put('hem', wideOf(FT, 'hem', s.hem, px, 0, w), wideOf(F0, 'hem', s.hem, px, 0, w)) }
    info.fit = row }
  // 2) 옷 만들기
  const L = [], add = (z, r, it) => { for (const l of r.layers ?? [r]) { l.z = z + (l.part === 'sleeve' ? 0.5 : 0); l.it = it; L.push(l) } }
  const o = (it) => ({ dx: 0, dy: 0, wide: 1, len: 1, neck: 0, ...(it.adj ?? {}), keep: opt.keep, model: !!opt.model && !opt.keep, noSleeve: opt.bare, fit: FT, name: it.name, kind: it.slot === 'top' && outer ? 'inner' : it.slot })
  if (bottom) { const r = warpBottom(p, bottom.g, bottom.sz, B, o(bottom), W, H); add(opt.tuck ? 30 : 10, r, bottom); info.bottom = { hem: r.hem, stack: r.stack } }
  if (dress) { const r = warpTop(p, dress.g, dress.sz, B, o(dress), W, H); add(20, r, dress); info.dress = { hem: r.hem } }
  let oArm = 0 // 겉옷 소매가 팔을 덮는 정도(0 조끼 → 1 손목). 짧으면 안쪽 옷의 소매를 살림
  if (outer) { const r = warpTop(p, outer.g, outer.sz, B, o(outer), W, H); oArm = Math.max(0, ...r.layers[0].sleeves); add(40, r, outer); info.outer = { hem: r.hem, sleeve: r.sleeve } }
  if (top) { const r = warpTop(p, top.g, top.sz, B, { ...o(top), noSleeve: opt.bare || oArm > 0.7 }, W, H); add(20, r, top); info.top = { hem: r.hem, sleeve: r.sleeve } }
  const BL = limbs(p, B); let [Y0, Y1, lo, hi] = reach(p, BL, L, W, H) // 여기서부터는 사람과 옷이 있는 둘레만 계산함
  const L0 = L.length, mats = []; let area = [Y0, Y1, ...wide(lo, hi, Y0, Y1, W)]; const bx = (s, r) => box(s, W, H, r, area), bx2 = (s, r) => bx(bx(s, r), r)
  // 1) 바뀌는 옷을 벗김: 목·팔·다리는 살, 나머지는 배경으로
  const seg = (a, b, x, y) => { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)); return [Math.hypot(x - a.x - dx * t, y - a.y - dy * t), t] }
  const arms = [[p.a.sh, p.a.el, 5.0, 4.1], [p.a.el, p.a.wr, 4.0, 2.7], [p.b.sh, p.b.el, 5.0, 4.1], [p.b.el, p.b.wr, 4.0, 2.7]]
  /** 가려졌던 살: [보이는 정도, 팔다리 그림에서의 자리] */
  const limb = (isArm, i) => { const D = isArm ? BL.arms : BL.legs; let e = D[i * 4 + 3]; if (e < 0.004) return 0; if (isArm) { const A = BL.armsAt[i], t = posOf(A), v = slv[sideOf(A)], f = t < 0.5 ? t : 0.5 + (t - 0.5) * 0.84; e *= v > 0 && !capS[sideOf(A)] ? smooth(v - 0.14, v - 0.05, f) : Math.max(smooth(-0.02, 0.05, t), smooth(0.3, 0.8, p.person[i])) } return e }
  const handy = (x, y) => [p.a, p.b].some((S) => Math.hypot(x - S.hand.x, y - S.hand.y) < 7 * px || Math.hypot(x - S.wr.x, y - S.wr.y) < 5 * px)
  const waistY = p.crotch.y - 24 * px, body = bodyHalf(p, B), ax = axis(p), neckY = p.sh.y + 3 * px
  const paint = (i, c, a) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(out[i * 3 + k], c[k], a) }
  const tone = p.tone, noSkin = plane(n), legHem = info.bottom ? info.bottom.hem : info.dress ? info.dress.hem : 0
  if (opt.backdrop && !p.solid) { // 배경을 지울 때 떨어져 남는 작은 조각은 빼고 인물 덩어리만
    const s = (p.solid = Float32Array.from(p.person)), lb = new Int32Array(n), ar = [0]; for (let i0 = 0; i0 < n; i0++) { if (lb[i0] || s[i0] < 0.06) continue; const st = [i0]; lb[i0] = ar.length; let c = 0; while (st.length) { const i = st.pop(), x = i % W; c++; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && !lb[j] && s[j] >= 0.06) { lb[j] = lb[i]; st.push(j) } } ar.push(c) } const mx = Math.max(...ar); for (let i = 0; i < n; i++) if (ar[lb[i]] < mx * 0.02) s[i] = 0
    const ht = p.hairTone, pl = p.plate0, near = ht && box(s, W, H, 1.6 * px); if (ht) for (let i = 0; i < n; i++) { if (m.hair[i] < 0.03 || s[i] < 0.01 || near[i] > 0.985 || near[i] < 0.02) continue; const j = i * 3; let u = 0, v = 0; for (let k = 0; k < 3; k++) { const e = ht[k] - pl[j + k]; u += (d[i * 4 + k] / 255 - pl[j + k]) * e; v += e * e } if (v < 0.05) continue; const a = smooth(0.06, 0.8, u / v), w = smooth(0.03, 0.4, m.hair[i]) * (1 - smooth(0.9, 0.985, near[i])); if (a < s[i]) s[i] = lerp(s[i], a, w) } } // 머리카락 가장자리에 묻은 옛 배경은 색으로 가려 덜어 냄
  if (opt.backdrop) { const so = p.solid, pl = p.plate0; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const a = so[i], j = i * 3; if (!a) continue; const u = 1 - a; if (u > 0.002) { const q = Math.max(a, 0.15); for (let k = 0; k < 3; k++) out[j + k] = lerp(back[j + k], clamp((foto[j + k] - pl[j + k] * u) / q), a) } else { out[j] = foto[j]; out[j + 1] = foto[j + 1]; out[j + 2] = foto[j + 2] } } }
  const raw0 = opt.model && newTop ? out.slice() : null // 배경만 바꾼 모델 사진 그대로
  const grow = (s) => { const q = bx(s, Math.max(2, px * 0.95)); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) q[i] = Math.max(s[i], smooth(0.02, 0.2, q[i])); return q }
  const rim = (() => { // 새 윗옷의 위쪽 선
    const T = L.filter((l) => l.part === 'torso'); if (!T.length) return null; const e = new Float32Array(W).fill(1e9); for (let x = 0; x < W; x++) for (let y = Math.max(0, Math.round(p.chin.y - 2 * px)); y < p.sh.y + 14 * px && y < H; y++) if (T.some((l) => l.d[(y * W + x) * 4 + 3] > 0.5)) { e[x] = y; break }
    const pt = [-1, 1].map((k) => { let b = null; for (let q = p.neck.half * 0.75; q < p.shW * 0.5; q++) { const x = Math.round(p.neck.x + k * q); if (x >= 0 && x < W && e[x] < 1e8 && (!b || e[x] < b.y - 0.15 * px)) b = { q, y: e[x] } } return b }); return { e, pt, sv: [0, 1].map((k) => Math.max(0, ...T.map((l) => l.sleeves[k] || 0))) }
  })()
  const bareAt = (x, y) => { if (!rim) return 1; const P = rim.pt[x < p.neck.x ? 0 : 1], q = Math.abs(x - p.neck.x); if (!P || rim.sv[x < p.neck.x ? 0 : 1] < 0.08 || y > rim.e[x] + px) return 1; /* 민소매 쪽 어깨는 그대로 */ if (q > P.q && y > P.y - 2 * px) return q > P.q + 0.4 * px ? 1 - smooth(P.y - 1.6 * px, P.y - 0.6 * px, y) : 1; const a = p.neck.half + 0.5 * px; if (q <= a) return 1; if (q > P.q + 0.5 * px) return 0; return smooth(-0.6 * px, 0.6 * px, y - (P.y - 0.4 * px - 5 * px * (1 - clamp((q - a) / Math.max(1, P.q - a))) ** 2.4)) }
  // 1-가) 지우기: 바뀌는 옷과 그 테두리를 배경으로. 1-나) 드러나는 살 그리기: 목·몸통·팔·다리를 진짜 살과 이어지게
  const covT = L.filter((l) => l.part === 'torso'), slv = [0, 1].map((k) => (opt.bare ? 9 : Math.max(0, ...covT.map((l) => l.sleeves[k])))), lab = new Uint8Array(n), LAB = { bottom: 1, skirt: 1, top: 2, dress: 3, outer: 4, shoes: 5, socks: 6, muffler: 7 }
  const capS = [p.a, p.b].map((S, k) => { const v = slv[k]; if (v <= 0) return true; if (v > 0.62) return false; const g = k ? 1 : -1, dx = S.el.x - S.sh.x, dy = S.el.y - S.sh.y, l = Math.hypot(dx, dy) || 1, nx = Math.abs(dy) / l * g, ny = -dx / l * g * Math.sign(dy || 1); let c = 0, t = 0; for (let f = 0.02; f < v - 0.06; f += 0.02) { const x = Math.round(S.sh.x + dx * f * 2 + nx * 4 * px), y = Math.round(S.sh.y + dy * f * 2 + ny * 4 * px); if (x < 0 || y < 0 || x >= W || y >= H) continue; t++; for (const q of covT) if (q.d[(y * W + x) * 4 + 3] > 0.5) { c++; break } } return c < t * 0.75 || t < 2 }) // 끈이나 캡 소매처럼 어깨 바깥을 덮지 않는 옷: 어깨 살을 끝까지 그림
  const gone = plane(n), oldTop = plane(n), oldLow = plane(n), armF = plane(n, -1), legUp = legHem > p.crotch.y + 10 * px
  for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const A = BL.armsAt[i]; if (A >= 0) { const t = posOf(A); armF[i] = t < 0.5 ? t : 0.5 + (t - 0.5) * 0.84 } }
  const keepIt = (i) => clamp(m.hair[i] + m.hat[i] * (hat ? 0 : 1) + (newBottom ? 0 : m.bottom[i]) + (newTop ? 0 : m.top[i]) + (newTop || newBottom ? 0 : m.dress[i]) + m.glasses[i])
  if (newTop) { const near0 = bx(m.top, Math.max(2, 0.8 * px)); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const x = i % W, y = i / W | 0; if (opt.model) { noSkin[i] = smooth(0.3, 0.6, m.top[i]); oldTop[i] = Math.max(clamp(m.top[i]), clamp(p.person[i] - smooth(0.5, 0.9, m.skin[i]) * (1 - noSkin[i]) - m.hair[i])); continue } /* 체형 모델은 민소매 차림이라 살색은 모두 진짜 살 */ if (p.veil && y < p.sh.y + 2 * px && Math.abs(x - p.neck.x) < lerp(14, 8.5, smooth(p.chin.y, p.sh.y, y)) * px) { noSkin[i] = 1; continue } oldTop[i] = clamp(m.top[i] + m.dress[i] + m.bag[i]); if (y > p.mouth.y + 1.5 * px && y < neckY + 9 * px && Math.abs(x - p.neck.x) < p.neck.half + 5 * px) { const c = 1 - smooth(0.35, 0.6, (d[i * 4] - d[i * 4 + 2]) / 255 / Math.max(0.06, tone[0] - tone[2])); const l0 = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2], l1 = (p.skinFill[i * 3] + p.skinFill[i * 3 + 1] + p.skinFill[i * 3 + 2]) * 255, e0 = smooth(0.02, 0.2, near0[i]) * (1 - smooth(0.9, 0.98, l0 / Math.max(30, l1)) * (1 - smooth(p.chin.y + 1.5 * px, p.chin.y + 3 * px, y))); const face = Math.abs(x - p.chin.x) > 6.2 * px ? 0 : near0[i] < 0.06 && m.skin[i] + m.hair[i] > 0.7 ? 1 - smooth(p.chin.y + 1 * px, p.chin.y + 3.5 * px, y) : m.skin[i] + m.hair[i] > 0.5 && y < p.chin.y - 0.5 * px ? 1 - smooth(0.25, 0.6, near0[i]) : 0; noSkin[i] = Math.max(c, e0) * (1 - face); // 수염이나 그늘진 턱은 옷으로 보지 않음
      oldTop[i] = Math.max(oldTop[i], clamp(p.person[i] - smooth(0.6, 0.98, m.skin[i]) * (1 - noSkin[i]) - m.hair[i])) } } }
  if (newBottom) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const y = i / W | 0, x = i % W; oldLow[i] = clamp(m.bottom[i] + m.dress[i] + m.bag[i]); if (y > p.hip.y - 8 * px && y < p.an.y) oldLow[i] = Math.max(oldLow[i], clamp(p.person[i] - m.skin[i] - m.arms[i] - m.hair[i] - m.legs[i] - m.shoes[i] - (newTop ? 0 : m.top[i]) - (handy(x, y) ? 1 : 0))) }
  const all = plane(n); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) all[i] = Math.max(oldTop[i], oldLow[i])
  const G1 = grow(all), ring = bx2(all, Math.max(2, 1.7 * px)), cuff = bx(all, Math.max(2, 1 * px)), realA = plane(n), realL = plane(n)
  const gA = newTop ? grow(grow(m.arms)) : null, gL = legUp ? grow(m.legs) : null
  const trust = newTop && !opt.bare ? armTrust(p, BL) : null
  const grS = grow(m.shoes), ankY = (x) => (Math.abs(x - p.a.an.x) < Math.abs(x - p.b.an.x) ? p.a.an.y : p.b.an.y), legPaint = plane(n), fake = plane(n), noHand = BL.armsWay.map((w) => w.hid && newTop)
  const C = { W, H, p, px, m, d, BL, slv, capS, lo, hi, Y0, Y1, G1, ring, cuff, gA, gL, grS, gone, realA, realL, noSkin, trust, noHand, out, back, cover, oldTop, armF, fake, legPaint, hat, newTop, newBottom, legUp, legHem, dress, shoes, bare: opt.bare, waistY, ax, body, bareAt }
  wipe(C)
  const nkA = new Float32Array(H).fill(-1e9), nkB = new Float32Array(H).fill(1e9) // 진짜 목이 보이면 그려 넣는 목도 그 폭을 넘지 않게
  const jaw = new Float32Array(W).fill(-1) // 얼굴과 머리카락의 아래 끝: 목은 여기서부터 이어짐
  if (newTop) { const y1 = Math.round(p.sh.y - 2.5 * px), e = [], x0 = Math.max(0, p.neck.x - 9 * px | 0), x1 = Math.min(W, p.neck.x + 9 * px); for (let y = Math.round(p.chin.y + 0.6 * px); y < y1; y++) { let a = -1, b = -1, c = 0; for (let x = x0; x < x1; x++) { const i = y * W + x; if (m.skin[i] > 0.6 && noSkin[i] < 0.4) { if (a < 0) a = x; b = x; c++ } } if (c > 5.5 * px) e.push([y, a, b]) }
    let a = p.neck.x - p.neck.half - 0.5 * px, b = p.neck.x + p.neck.half + 0.5 * px, yv = Math.min(y1, p.chin.y + 2 * px); if (e.length > 1.2 * px) { const T = e.slice(-Math.max(3, Math.round(1.6 * px))), md = (k) => T.map((q) => q[k]).sort((u, v) => u - v)[T.length >> 1], lo = p.neck.half * 0.72, c = clamp((md(1) + md(2)) / 2, p.neck.x - 2.5 * px, p.neck.x + 2.5 * px); a = Math.max(md(1) - 0.3 * px, c - 7.3 * px); b = Math.min(md(2) + 0.3 * px, c + 7.3 * px); if (b - a < lo * 2) { a = c - lo; b = c + lo } yv = Math.min(y1, T.at(-1)[0]) }
    for (let y = 0; y < p.sh.y + 2 * px; y++) { const t = smooth(yv - px, p.sh.y + 0.3 * px, y), q = t ** 2.6; nkA[y] = lerp(a, p.neck.x - p.shW / 2, q); nkB[y] = lerp(b, p.neck.x + p.shW / 2, q) }
    { const ex = [new Float32Array(H), new Float32Array(H)]; for (let y = Math.max(0, Math.round(p.mouth.y)); y < p.sh.y + 2 * px; y++) for (const k of [0, 1]) { const x0 = Math.round(k ? nkB[y] : nkA[y]), g = k ? 1 : -1; for (let q = 0; q < 2.4 * px; q++) { const x = x0 + g * q; if (x < 0 || x >= W) break; if (m.hair[y * W + x] > 0.4) { ex[k][y] = q + 0.8 * px; break } } } // 목과 긴 머리 사이의 좁은 틈은 목으로 메움
      for (const k of [0, 1]) { const s = ex[k].slice(), R = Math.round(1.6 * px); for (let y = R; y < H - R; y++) { let v = 0; for (let q = -R; q <= R; q++) v += ex[k][y + q]; s[y] = v / (2 * R + 1) } for (let y = 0; y < H; y++) if (s[y] > 0) { if (k) nkB[y] += s[y]; else nkA[y] -= s[y] } } }
    for (let y = Math.max(0, Math.round(p.mouth.y)); y < p.chin.y + 7 * px && y < H; y++) { const k = 1 - smooth(p.chin.y + 2 * px, p.chin.y + 7 * px, y); nkA[y] = Math.min(nkA[y], lerp(nkA[y], p.chin.x - 3.6 * px, k)); nkB[y] = Math.max(nkB[y], lerp(nkB[y], p.chin.x + 3.6 * px, k)) } // 고개를 돌려 턱이 목 옆으로 나온 쪽
    for (let x = x0; x < x1; x++) for (let y = Math.min(H - 1, Math.round(p.chin.y + 2.5 * px)); y > p.nose.y - 8 * px; y--) { const i = y * W + x; if (m.hair[i] + m.hat[i] > 0.5 || (m.skin[i] > 0.6 && noSkin[i] < 0.4)) { jaw[x] = y; break } } }
  flesh(Object.assign(C, { nkA, nkB, jaw, foto, hairy: newTop ? bx(m.hair, 0.8 * px) : null }))
  if (newTop || newBottom) { // 그려 넣은 살의 색을 이어지는 진짜 살에 맞춤
    const K = plane(n), F = plane(n); for (let y = Y0; y < Y1; y++) { const my = p.mouth.y + 2 * px; for (let i = lo[y], e = hi[y]; i < e; i++) { const f = fake[i], g = clamp(gone[i] * 4); if (f > 0.5) F[i] = 1; if (g < 1) { const v = Math.max(realA[i], realL[i], i / W > my ? m.skin[i] * (1 - noSkin[i]) : 0); if (v > 0.9) K[i] = (1 - g) * (1 - f) * smooth(0.9, 0.99, v) } } }
    sewSkin(out, fake, K, W, H, px, C); melt(C, K, bx(F, Math.max(1, 0.4 * px))) }
  if (newTop && !opt.bare) for (const k of [0, 1]) { // 팔은 새 옷의 몸통 앞에 놓임(등 뒤로 감춘 팔은 빼고)
    const S = k ? p.b : p.a, v = noHand[k] ? Math.min(slv[k], 0.93) : slv[k]; if (v > 0.8 && !noHand[k]) continue; let seen = 0, tot = 0; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const X = Math.round(lerp(S.wr.x, S.hand.x, 0.7) + x * 0.5 * px), Y = Math.round(lerp(S.wr.y, S.hand.y, 0.7) + y * 0.5 * px); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; tot++; if (m.arms[Y * W + X] > 0.5) seen++ }
    if (seen < tot * 0.12 && Math.abs(S.wr.x - ax(S.wr.y)) < body(clamp(S.wr.y, p.sh.y, p.hip.y)) - 2 * px) continue
    if (!raw0 || opt.keep) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const A = BL.armsAt[i]; if (A < 0 || sideOf(A) !== k) continue; const a = limb(true, i) * (1 - m.hair[i]) * (v > 0 ? smooth(v - 0.045, v + 0.01, armF[i]) : 1); if (a < 0.01) continue; for (const l of covT) { const u = l.sv ? 1 - l.sv[i] : 1; for (let z = 0; z < 4; z++) l.d[i * 4 + z] *= 1 - a * u } }
  }
  if (newTop && rim) for (let y = Math.max(0, p.chin.y | 0); y < p.sh.y + 4 * px; y++) for (let x = Math.max(0, p.neck.x - p.shW * 0.62 | 0); x < Math.min(W, p.neck.x + p.shW * 0.62); x++) { const i = y * W + x, q = Math.abs(x - p.neck.x); if (q < p.neck.half * 0.5 || y > rim.e[x]) continue; const P = rim.pt[x < p.neck.x ? 0 : 1], real = smooth(0.5, 0.9, m.skin[i]) * (1 - noSkin[i]), a = lerp(1 - bareAt(x, y), P && q > P.q + 0.3 * px && rim.sv[x < p.neck.x ? 0 : 1] > 0.08 ? smooth(P.y - 1.8 * px, P.y - 0.8 * px, y) : 0, real) * (1 - m.hair[i]) * smooth(0.05, 0.5, p.person[i]); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } }
  if (opt.model && newTop && rim) { // 체형 모델의 목과 어깨 살은 사진 그대로. 모델이 입은 민소매의 끈과 목선 자리는 이어지는 살로 메움
    const so = opt.backdrop ? p.solid ?? p.person : p.person, pl = p.plate0, x0 = Math.max(0, Math.round(p.neck.x - p.shW * 0.62)), x1 = Math.min(W, Math.round(p.neck.x + p.shW * 0.62)), y0 = Math.max(0, Math.round(p.mouth.y)), y1 = Math.min(H, Math.round(p.sh.y + 14 * px)), w = x1 - x0, h = y1 - y0
    const S = (p.neckSkin ??= (() => { const c = new Uint8ClampedArray(w * h * 4), k = plane(w * h), tp = box(m.top, W, H, Math.max(1, 0.5 * px)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y + y0) * W + x + x0, j = y * w + x; for (let z = 0; z < 4; z++) c[j * 4 + z] = d[i * 4 + z]; k[j] = m.skin[i] > 0.9 && tp[i] < 0.02 && p.person[i] > 0.97 && m.hair[i] < 0.05 ? 1 : 0 } const f = fill(c, k, w, h); const a = plane(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = so[(y + y0) * W + x + x0]; return { f, k: box(k, w, h, 1), a: box(a, w, h, 1) } })())
    for (let y = y0; y < Math.min(y1, p.sh.y + 12 * px); y++) for (let x = x0; x < x1; x++) { if (y > rim.e[x] + 1.5 * px) continue; const P = rim.pt[x < p.neck.x ? 0 : 1], q = Math.abs(x - p.neck.x), i = y * W + x, e = (y - y0) * w + x - x0, j = i * 3, a = (1 - m.hair[i]) * (P ? 1 - smooth(P.q, P.q + 0.5 * px, q) : 1); if (a < 0.01) continue
      const v = Math.min(smooth(0.3, 0.8, S.a[e]), smooth(0, 0.5, so[i])), u = 1 - so[i], t = smooth(0.55, 0.95, S.k[e]) * smooth(0.85, 0.99, so[i]), b = Math.max(so[i], 0.15), c = [0, 1, 2].map((z) => lerp(back[j + z], lerp(S.f[e * 3 + z], clamp((foto[j + z] - (pl ? pl[j + z] : back[j + z]) * u) / b), t), v)); paint(i, c, a * (y > p.chin.y - 2 * px || m.skin[i] > 0.5 || so[i] < 0.985 ? 1 : 0)); cover[i] = Math.max(cover[i] * (1 - a), a * v) } }
  // 발: 신었든 맨발이든, 발목 아래에서 사람으로 보이는 곳(가까운 발목 쪽으로 나눔)
  const feet = shoes ? [p.a, p.b].map((S, z) => { const O = z ? p.a : p.b, M = plane(n); let x0 = W, x1 = 0, y1 = 0, c = 0, bare = 0, sx = 0, sc = 0; const ya = Math.max(0, Math.round(S.an.y - 1.5 * px))
    for (let y = ya; y < H; y++) for (let x = Math.max(0, S.an.x - 20 * px | 0); x < Math.min(W, S.an.x + 20 * px); x++) { const i = y * W + x; if (p.person[i] < 0.5 || Math.hypot(x - S.an.x, (y - S.an.y) * 0.6) > Math.hypot(x - O.an.x, (y - O.an.y) * 0.6) || (m.bottom[i] + m.dress[i] > 0.6 && y < S.an.y + 3 * px)) continue; M[i] = 1; c++; if (m.shoes[i] < 0.5) bare++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    for (let y = Math.round(y1 - 4 * px); y <= y1; y++) for (let x = x0; x <= x1; x++) if (y >= 0 && M[y * W + x]) { sx += x; sc++ } return { M, x0, x1, y1, c, bare: bare > c * 0.5, cx: sc ? sx / sc : S.toe.x, ya } }) : null
  if (feet) { const M = plane(n); for (const f of feet) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (f.M[i]) M[i] = 1; const G = grow(M), N = bx(bx(M, 2 * px), 1.6 * px), c0 = Math.min(p.a.an.y, p.b.an.y); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const y = i / W | 0; if (y < c0 - 2 * px) continue; const a = Math.max(G[i], smooth(0.02, 0.3, N[i]) * smooth(c0, c0 + 4 * px, y)) * (1 - clamp(m.bottom[i] * (newBottom ? 0 : 1))); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } } }
  if (shoes) { const M = grow(m.shoes); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const a = M[i] * (1 - legPaint[i] * (1 - smooth(-2.5 * px, -0.5 * px, (i / W | 0) - ankY(i % W)))) * (1 - clamp(m.bottom[i] * (newBottom ? 0 : 1) + m.legs[i])); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } } }
  if (shoes && newBottom) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const a0 = BL.legs[i * 4 + 3]; if (a0 < 0.01) continue; const y = i / W | 0, q = y - ankY(i % W); if (q < -9 * px || q > 5 * px || y < legHem - 2 * px) continue; const a = a0 * (1 - smooth(3.5 * px, 5 * px, q)) * smooth(-9 * px, -7 * px, q) * smooth(legHem - 2 * px, legHem, y); if (a > 0.01) { paint(i, [BL.legs[i * 4], BL.legs[i * 4 + 1], BL.legs[i * 4 + 2]], a); cover[i] = Math.max(cover[i], a) } }
  if (!shoes && newBottom) for (const S of [p.a, p.b]) { // 긴 바지에 가려 신발이 안 보이던 발: 수수한 단화를 그려 맨발 그루터기로 남지 않게 함
    const c0 = [0, 0, 0]; let c = 0; for (let y = Math.max(0, S.an.y - 2 * px | 0); y < Math.min(H, S.an.y + 14 * px); y++) for (let x = Math.max(0, S.an.x - 11 * px | 0); x < Math.min(W, S.an.x + 11 * px); x++) { const i = y * W + x; if ((m.shoes[i] > 0.6 || (y > S.an.y + 3.5 * px && m.legs[i] + m.skin[i] > 0.8)) && ankY(x) === S.an.y && Math.abs(x - lerp(S.an.x, S.toe.x, clamp((y - S.an.y) / Math.max(1, S.toe.y - S.an.y)))) < 6.5 * px) { c++; for (let z = 0; z < 3; z++) c0[z] += d[i * 4 + z] / 255 } } if (c > 7 * px * px || Math.max(S.toe.y, S.an.y + 7 * px) < legHem) continue
    const col = c > 3 * px * px ? c0.map((v) => v / c) : [0.15, 0.145, 0.15], k = S === p.a ? -1 : 1, tip = { x: S.an.x + clamp(S.toe.x - S.an.x, -7 * px, 7 * px) + k * 1 * px, y: Math.min(H - 2, Math.max(S.toe.y, S.an.y + 7.5 * px) + 1 * px) }, tx = tip.x - S.an.x, ty = tip.y - S.an.y, l = Math.hypot(tx, ty)
    for (let y = Math.max(0, S.an.y + 1.5 * px | 0); y < Math.min(H, S.an.y + 13 * px); y++) for (let x = Math.max(0, S.an.x - 9 * px | 0); x < Math.min(W, S.an.x + 9 * px); x++) { const i = y * W + x, a = Math.max(BL.legs[i * 4 + 3] * (BL.legsAt[i] >= 0 && sideOf(BL.legsAt[i]) === (S === p.a ? 0 : 1) ? 1 : 0), m.legs[i] * (ankY(x) === S.an.y ? 1 : 0)) * smooth(S.an.y + 1.5 * px, S.an.y + 2.5 * px, y); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } }
    for (let y = Math.max(0, S.an.y | 0); y < Math.min(H, tip.y + px); y++) for (let x = Math.max(0, S.an.x - 14 * px | 0); x < Math.min(W, S.an.x + 14 * px); x++) { const u = ((x - S.an.x) * tx + (y - S.an.y) * ty) / l / l, v = ((x - S.an.x) * -ty + (y - S.an.y) * tx) / l / px; if (u < 0.1 || u > 1.04) continue; const hw = lerp(3.5, 4.7, smooth(0.1, 0.62, u)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.6) / 0.42) ** 2.6)), a = 1 - smooth(hw - 0.25, hw + 0.15, Math.abs(v)); if (a < 0.01) continue; const open = 1 - smooth(0.8, 1.05, Math.hypot(v / 2.9, (u - 0.1) / 0.36)), i = y * W + x, g = (1.12 - 0.35 * (v / 4.7) ** 2 + 0.25 * Math.exp(-(((u - 0.62) / 0.13) ** 2) - ((v + 0.8) / 1.6) ** 2)) * (1 - 0.25 * smooth(0.85, 1, u)), skin = [0, 1, 2].map((z) => tone[z] * (0.9 - 0.12 * (v / 3) ** 2)); paint(i, [0, 1, 2].map((z) => lerp(clamp(col[z] * g + 0.015 * g), skin[z], open)), a); cover[i] = Math.max(cover[i], a) } }
  const browY = (p.a.eye.y + p.b.eye.y) / 2 - 2.6 * px, tilt = Math.atan2(p.b.eye.y - p.a.eye.y, p.b.eye.x - p.a.eye.x)
  // 3) 소품
  if (socks) { const l = layer(n, 'socks'), c = socks.g.colors[0]?.hex ?? '#ffffff', q = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16) / 255), tall = (socks.sz.height ?? 16) * px
    for (const S of [p.a, p.b]) { const an = S.an, up = { x: lerp(an.x, S.kn.x, tall / Math.max(1, Math.hypot(S.kn.x - an.x, S.kn.y - an.y))), y: lerp(an.y, S.kn.y, tall / Math.max(1, Math.hypot(S.kn.x - an.x, S.kn.y - an.y))) }, low = { x: lerp(an.x, S.toe.x, 0.35), y: an.y + 5 * px }
      for (let y = Math.max(0, up.y | 0); y < Math.min(H, low.y); y++) for (let x = Math.max(0, an.x - 9 * px | 0); x < Math.min(W, an.x + 9 * px); x++) { const i = y * W + x, a1 = seg(up, an, x, y), a2 = seg(an, low, x, y), r1 = lerp(4.6, 3.9, a1[1]) * px, u = Math.min(a1[0] / r1, a2[0] / (4 * px)), a = clamp((1 - u) * 6); if (a <= 0) continue; const s = (0.78 + 0.22 * Math.sqrt(Math.max(0, 1 - u * u))) * (1 + 0.025 * Math.sin((x - an.x) / px * 9)); for (let k = 0; k < 3; k++) l.d[i * 4 + k] = clamp(q[k] * s) * a; l.d[i * 4 + 3] = a } }
    l.z = 5; l.it = socks; L.push(l) }
  if (shoes) { const Q = parts(shoes.g), ln = (shoes.sz.foot ?? 26)
    for (const [S, k, q, f] of [[p.a, -1, Q[0], feet[0]], [p.b, 1, Q[1], feet[1]]]) {
      const has = f.c > 20 * px, ext = has ? f.x1 - f.x0 : 0, asp = (q[3] - q[1]) / (q[2] - q[0]), sideView = asp < 0.75 || Q.length > 2, a = o(shoes)
      const by = (has ? Math.max(f.y1, Math.min(S.toe.y, f.y1 + 2 * px)) : Math.max(p.heel, S.toe.y)) + 0.3 * px, turn = clamp(Math.max(ext / (ln * px), Math.abs(S.toe.x - S.heel.x) / (ln * px) + 0.35), 0.42, 1), dir = Q.length > 2 ? Q[2] * k : 1; let P, sw
      if (sideView) { sw = ln * px * Math.max(0.72, turn); P = { x: (has ? (f.x0 + f.x1) / 2 : S.an.x + k * 1.5 * px) + k * 1.5 * px, w: sw, h: 0 } }
      else { // 앞이나 위에서 찍은 신발: 발목에서 앞코까지의 길이와 발이 벌어진 각도에 맞춤
        const tip = { x: has ? lerp(f.cx, S.toe.x, 0.35) : S.toe.x, y: by }, topY = S.an.y - 2.2 * px, phi = clamp(Math.atan2(tip.x - S.an.x, Math.max(3 * px, tip.y - S.an.y)), -0.6, 0.6), long = (tip.y - topY) / Math.cos(phi)
        sw = clamp(has ? ext * (1 - 0.35 * Math.abs(Math.sin(phi))) * (f.bare ? 1.14 : 1.02) : 0, 10.5 * px, 13.5 * px); const h = clamp(long, sw * 1.02, Math.max(sw * 1.1, Math.min(sw * asp * 1.15, 27 * px))); tip.x -= clamp(tip.x - Math.sin(phi) * h * 0.86 - S.an.x, -6 * px, 6 * px) * 0.75; P = { x: tip.x, w: sw, h, rot: -phi } }
      const l = place(shoes.g, W, H, 'shoes', { ...P, x: P.x + a.dx * px, y: by + a.dy * px, w: P.w * a.wide, h: P.h * a.wide, mir: dir, ay: 1 }, q); l.z = 7; l.it = shoes; L.push(l)
      // 바닥에 닿는 그림자
      const ex = P.x + a.dx * px, rx = sw * 0.72, ry = 3 * px; mats.push([Math.max(0, by - 10.5 * px | 0), Math.min(H, by + 5 * px), Math.max(0, ex - rx * 1.8 | 0), Math.min(W, ex + rx * 1.8)]); for (let y = Math.max(0, by - 10.5 * px | 0); y < Math.min(H, by + 5 * px); y++) for (let x = Math.max(0, ex - rx * 1.8 | 0); x < Math.min(W, ex + rx * 1.8); x++) { const i = y * W + x, e = ((x - ex) / rx) ** 2 + ((y - by + 1.2 * px) / (y < by ? ry * 1.7 : ry * 0.8)) ** 2, v = 0.46 * Math.max(0, Math.exp(-e * 1.1) - 0.03) / 0.97 * (1 - cover[i]); for (let z = 0; z < 3; z++) out[i * 3 + z] *= 1 - v } } }
  const mfl = get('muffler'); if (mfl) { const a = o(mfl), l = place(mfl.g, W, H, 'muffler', { x: p.neck.x + a.dx * px, y: p.chin.y + (0.5 + a.dy) * px, w: 27 * px * a.wide, ay: 0 }); l.z = 60; l.it = mfl; L.push(l) }
  if (hat) { const a = o(hat); let hw = 0, hc = 0; for (let y = Math.max(0, Math.round(p.top)); y < browY + 2 * px; y++) { let x0 = -1, x1 = -1; for (let x = Math.max(0, Math.round(p.nose.x - 14 * px)); x < Math.min(W, p.nose.x + 14 * px); x++) if (m.hair[y * W + x] + m.skin[y * W + x] + m.hat[y * W + x] > 0.5) { if (x0 < 0) x0 = x; x1 = x } if (x1 - x0 > hw) { hw = x1 - x0; hc = (x0 + x1) / 2 } }
    const soft = /비니|버킷|beanie|bucket/i.test(hat.name ?? ''), flat = clamp(hw / px || 17, 14, 24) * (soft ? 1.06 : 1.3), cxx = hw ? lerp(hc, (p.a.eye.x + p.b.eye.x) / 2, 0.25) : (p.a.eye.x + p.b.eye.x) / 2, l = place(hat.g, W, H, 'hat', { x: cxx + Math.sin(tilt) * 4 * px + a.dx * px, y: browY + ((soft ? 0.4 : 1.4) + a.dy) * px, w: flat * px * a.wide, rot: tilt, ay: soft ? 1 : 0.94 }); l.z = 90; l.it = hat; L.push(l)
    // 모자 밖으로 솟은 머리와 쓰고 있던 모자를 정리
    const hg = grow(m.hair)
    for (let y = 0; y < browY; y++) for (let x = 0; x < W; x++) { const i = y * W + x, v = clamp(hg[i] * smooth(browY - 3.2 * px, browY - 4.6 * px, y) + m.hat[i]); if (v > 0.02) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], v); cover[i] *= 1 - v } } }
  const gl = get('glasses'); if (gl) { const a = o(gl), l = place(gl.g, W, H, 'glasses', { x: (p.a.eye.x + p.b.eye.x) / 2 + a.dx * px, y: (p.a.eye.y + p.b.eye.y) / 2 + (0.3 + a.dy) * px, w: Math.max(13.6 * px, Math.abs(p.a.ear.x - p.b.ear.x) * 0.98) * a.wide, rot: tilt }); l.z = 80; l.it = gl; l.thin = true; L.push(l) }
  const rg = get('ring'); if (rg) { const S = p.a.hand.v > p.b.hand.v ? p.a : p.b, a = o(rg), l = place(rg.g, W, H, 'ring', { x: lerp(S.wr.x, S.hand.x, 0.95) + a.dx * px, y: lerp(S.wr.y, S.hand.y, 0.95) + a.dy * px, w: 2.1 * px * a.wide }); l.z = 85; l.it = rg; l.thin = true; L.push(l); info.ring = { x: S.hand.x / W, y: S.hand.y / H } }
  const bag = get('bag'); if (bag) { const a = o(bag), S = p.b, l = place(bag.g, W, H, 'bag', { x: S.wr.x + (2 + a.dx) * px, y: S.wr.y + (4 + a.dy) * px, h: 34 * px * a.wide, ay: 0 }); l.z = 70; l.it = bag; L.push(l) }
  { const ol = L.find((l) => l.name === 'outer'); if (ol && !opt.bare && !opt.keep) { const q = lining(ol, cover, W, H, px, p.sh.y + 12 * px); if (q) { const l = layer(n, 'lining'); l.d = q; l.z = 1; l.it = outer; L.push(l) } } }
  L.sort((a, b) => a.z - b.z)
  if (L.length > L0) { [Y0, Y1, lo, hi] = reach(p, BL, L, W, H, mats); area = [Y0, Y1, ...wide(lo, hi, Y0, Y1, W)]; Object.assign(C, { lo, hi, Y0, Y1 }) } // 신발·모자까지 더한 범위
  for (const l of L) if (l.part) { // 옮기다 떨어져 나온 작은 조각 지우기
    const a = plane(n); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) a[i] = l.d[i * 4 + 3]; const k = keepBig(a, W, H, 0.012); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (a[i] > 0 && k[i] < a[i]) { const q = k[i] / a[i]; for (let z = 0; z < 4; z++) l.d[i * 4 + z] *= q }
    edges(l.d, W, H, l.whole ? 0.55 * px : Math.max(1, 0.2 * px))
  }
  // 겉옷 바깥으로 안쪽 상의가 삐져나오지 않게 함
  const ol = L.find((l) => l.name === 'outer')
  if (ol) {
    const hull = plane(n), c0 = p.hip.x
    for (let y = 0; y < H; y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (ol.d[(y * W + x) * 4 + 3] > 0.5) { if (a < 0) a = x; b = x } if (a >= 0) for (let x = a; x <= b; x++) hull[y * W + x] = 1 }
    const tl = L.find((l) => l.part === 'torso' && l !== ol && (l.name === 'top' || l.name === 'dress')); if (tl) for (let y = Math.max(0, Math.round(p.sh.y + 4 * px)); y < Math.min(H, tl.hem - 1 * px); y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (tl.d[(y * W + x) * 4 + 3] > 0.9) { if (a < 0) a = x; b = x } if (a < 0) continue
      for (const [s, e] of [[a, -1], [b, 1]]) for (let q = -Math.round(2 * px), un = 0; q < 9 * px; q++) { const x = s + e * q, i = y * W + x; if (x < 0 || x >= W || !hull[i]) break; if (ol.d[i * 4 + 3] > 0.5) { if (++un > 1.5 * px) break } else if (un) break; const j = y * W + clamp(s - e * Math.round(1.6 * px), 0, W - 1), f = 0.92 - 0.3 * smooth(0, 4 * px, q); for (let k = 0; k < 3; k++) tl.d[i * 4 + k] = tl.d[j * 4 + k] * f; tl.d[i * 4 + 3] = 1 } }
    const hz = ol.hem - 2 * px, onArm = (i) => { if (oArm > 0.7) return false; const x = i % W, y = i / W | 0; for (let z = 0; z < 4; z++) { const [q, t] = seg(arms[z][0], arms[z][1], x, y); if (q < 9 * px && (z % 2 ? 0.5 + t * 0.5 : t * 0.5) > oArm - 0.06) return true } return false }, hide = (i) => { const y = i / W | 0; return y < hz && y > ol.hs + 1.5 * px && !hull[i] && !onArm(i) ? 1 : 0 }
    const far = (i) => { const y = i / W | 0; return y <= ol.hs + 1.5 * px && y > ol.hs - 12 * px && !hull[i] && Math.abs(i % W - p.neck.x) > p.neck.half + 3.5 * px } // 겉옷 깃 밖으로 떨어져 나온 모자·깃 조각
    for (const l of L) if (l.part === 'torso' && l !== ol) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (l.d[i * 4 + 3] > 0 && (hide(i) || far(i))) for (let k = 0; k < 4; k++) l.d[i * 4 + k] = 0
    if (newTop) { const x0 = Math.max(0, Math.round(p.neck.x - 17 * px)), x1 = Math.min(W, Math.round(p.neck.x + 17 * px)), y0 = Math.max(0, Math.round(p.chin.y - 9 * px)), y9 = Math.min(H, Math.round(p.sh.y + 2 * px)) // 겉옷 깃 위로 솟은 안쪽 옷(모자, 깃 조각)은 목에 붙은 만큼만 보임
      for (let x = x0; x < x1; x++) { let t = y0; while (t < y9 && ol.d[(t * W + x) * 4 + 3] < 0.5) t++; if (t >= y9) continue; for (const l of L) if (l.part === 'torso' && l !== ol) { const w0 = /후드|hood/i.test(l.it?.name ?? '') ? -0.3 * px : 0.7 * px; for (let y = Math.max(0, y0 - Math.round(4 * px)); y < t; y++) { const i = y * W + x; if (!l.d[i * 4 + 3]) continue; const q = Math.max(nkA[y] - x, x - nkB[y]), a = 1 - smooth(w0, w0 + 1.4, q); if (a < 1) for (let k = 0; k < 4; k++) l.d[i * 4 + k] *= a } } } }
    const sk = L.find((l) => l.name === 'skirt'); if (sk && ol.hem > p.hip.y + 6 * px) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const y = i / W | 0; if (sk.d[i * 4 + 3] > 0 && y < hz && y > p.sh.y && !hull[i]) for (let k = 0; k < 4; k++) sk.d[i * 4 + k] = 0 } // 긴 겉옷 안의 퍼진 치마는 겉옷 안쪽에만 보임
    const mt = newTop ? null : grow(grow(m.top))
    if (!newTop) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (mt[i] > 0.02 && hide(i)) { const v = mt[i] * (1 - m.arms[i]) * (1 - m.hair[i]); paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], v); cover[i] *= 1 - v }
  }
  const holes = raw0 ? new Uint8Array(n) : null, own = raw0 ? plane(n) : null, HA = raw0 ? plane(n) : null, HC = raw0 ? new Float32Array(n * 3) : null, HI = []
  if (raw0) { const pl = p.plate0, so = opt.backdrop ? p.solid ?? p.person : p.person, low = bx(Float32Array.from(m.top, (v, i) => Math.min(1, v + m.bottom[i])), Math.max(1, 0.45 * px)), lg = bx(m.legs, Math.max(1, 0.7 * px)); for (const k of [0, 1]) { // 체형 모델의 소매 밖 팔과 손은 사진 그대로. 손가락 사이로 비친 사진관 배경은 비움
    const S = k ? p.b : p.a, v = slv[k], Q = [S.sh, S.el, S.wr, { x: lerp(S.wr.x, S.hand.x, 2.1), y: lerp(S.wr.y, S.hand.y, 2.1) }], R = [7, 6.5, 5.5, 8.5].map((z) => z * px), x0 = Math.max(0, Math.min(...Q.map((q) => q.x)) - 9 * px | 0), x1 = Math.min(W, Math.max(...Q.map((q) => q.x)) + 9 * px), y0 = Math.max(0, S.sh.y - 4 * px | 0), y1 = Math.min(H, Math.max(...Q.map((q) => q.y)) + 7 * px)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * W + x; let f = -1, b = 1e9; for (let z = 0; z < 3; z++) { const [D, t] = seg(Q[z], Q[z + 1], x, y), r = D / lerp(R[z], R[z + 1], t); if (r < b) { b = r; f = (z + t) * 0.5 } } if (b > 1) continue
      const A = BL.armsAt[i], g = A >= 0 && sideOf(A) === k && f < 1 ? armF[i] : f, a = (v > 0.02 ? smooth(Math.min(v, 0.95) - 0.05, Math.min(v, 0.95), g) : smooth(0.1, 0.16, f)) * (1 - smooth(0.9, 1, b)) * (1 - smooth(0.05, 0.3, low[i]) * (1 - smooth(0.5, 0.9, m.arms[i]))) * (1 - smooth(0.2, 0.5, m.top[i] + m.bottom[i])) * (1 - smooth(0.01, 0.1, lg[i]) * (1 - smooth(0.5, 0.9, m.arms[i]))); if (a < 0.01) continue
      const j = i * 3, far = pl ? Math.max(Math.abs(foto[j] - pl[j]), Math.abs(foto[j + 1] - pl[j + 1]), Math.abs(foto[j + 2] - pl[j + 2])) : 1, hole = (1 - smooth(0.05, 0.12, far)) * (1 - smooth(0.02, 0.05, foto[j] - foto[j + 2])), e = smooth(0.3, 0.92, so[i]) * (1 - hole), u = 1 - so[i], q = Math.max(so[i], 0.3); for (let z = 0; z < 3; z++) { HC[j + z] = clamp(pl ? (foto[j + z] - pl[j + z] * u) / q : foto[j + z]); out[j + z] = lerp(out[j + z], lerp(back[j + z], HC[j + z], e), a) } cover[i] = lerp(cover[i], e, a); if (!HA[i]) HI.push(i); HA[i] = Math.max(HA[i], a * e); hole > 0.3 && a > 0.5 && (holes[i] = 1); own[i] = Math.max(own[i], a) } } }
  // 4) 차례로 얹기: 닿는 곳 그림자 → 옷 → 몸 앞쪽에 있는 팔과 머리카락
  const orig = (i, a) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(out[i * 3 + k], d[i * 4 + k] / 255, a) }
  const s1 = Math.max(1, 0.45 * px), s2 = Math.max(2, 1.5 * px), skin0 = newTop && !opt.bare ? out.slice() : null, hz = plane(n); for (const k of [0, 1]) if (noHand[k]) { const S = k ? p.b : p.a; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (m.arms[i] > 0.02) hz[i] = Math.max(hz[i], 1 - smooth(13 * px, 15 * px, Math.hypot(i % W - lerp(S.wr.x, S.hand.x, 0.9), (i / W | 0) - lerp(S.wr.y, S.hand.y, 0.9)))) }
  for (const l of L) {
    const al = plane(n); let any = 0; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { al[i] = l.d[i * 4 + 3]; any += al[i] } if (any < 4) continue
    const before = !opt.bare && !opt.keep && newTop && (l.part === 'torso' || l.part === 'bottom') ? out.slice() : null
    const cloth = ['top', 'outer', 'dress', 'bottom', 'skirt', 'muffler'].includes(l.name), near1 = bx(al, s1), far1 = bx2(al, s2), dy = Math.round(0.5 * px) * W
    const wide1 = cloth ? bx(bx(al, 2.2 * px), 1.4 * px) : null, dy2 = Math.round(1.4 * px) * W
    const soft = bx(al, 1), T = l.name === 'outer' || l.name === 'muffler' ? 0.5 : l.part === 'bottom' ? 0.3 : 0.42
    touch(C, al, near1, far1, wide1, dy, dy2, T, l.part === 'bottom' && !newTop && !opt.tuck ? m.top : null, l.thin ? 0.4 : 1, l.name === 'outer' && l.sv ? bx(bx(al, 3.4 * px), 2.4 * px) : null)
    if (l.whole && l.sv) { const v = bx(bx(l.sv, Math.max(1, 0.45 * px)), Math.max(1, 0.45 * px)); l.sv = v }
    let gap = null; if (FT.sep && l.part === 'torso' && l.sv) { // 팔과 몸통 사이: 소매 바로 옆 몸통을 부드럽게 어둡게, 소매 안쪽은 얇게
      const sv = plane(n), bd = plane(n); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { sv[i] = Math.max(l.sv[i], m.arms[i] * (1 - al[i])); bd[i] = al[i] * (1 - l.sv[i]) } const A = bx(bx(sv, 1.3 * px), 1.1 * px), B2 = bx(bx(bd, 0.8 * px), 0.6 * px), y0 = p.sh.y + 5 * px, y1 = p.sh.y + 14 * px
      gap = plane(n, 1); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { if (al[i] < 0.01) continue; const t = smooth(y0, y1, i / W | 0); if (t > 0) gap[i] = 1 - FT.sepK * t * ((1 - l.sv[i]) * smooth(0.02, 0.5, A[i]) + l.sv[i] * 0.55 * smooth(0.05, 0.6, B2[i])) } }
    const wb = opt.light === false || opt.backdrop ? [1, 1, 1] : p.wb ?? [1, 1, 1]
    lay(C, l, al, near1, far1, soft, gap, cloth, wb, LAB[l.name], lab)
    if (before) { const o1 = own ? HI.map((i) => [out[i * 3], out[i * 3 + 1], out[i * 3 + 2]]) : null; front(C, before, far1, hz, l.sv); if (o1) HI.forEach((i, q) => { const w = own[i], e = HA[i] * (1 - Math.min(1, (l.sv ? l.sv[i] : 0) * 1.5)); for (let z = 0; z < 3; z++) out[i * 3 + z] = lerp(out[i * 3 + z], lerp(o1[q][z], HC[i * 3 + z], e), w) }) }
    if (l.name === 'shoes') for (const S of [p.a, p.b]) for (let y = Math.max(0, S.an.y - 8 * px | 0); y < Math.min(H, S.an.y + 2 * px); y++) for (let x = Math.max(0, S.an.x - 6 * px | 0); x < Math.min(W, S.an.x + 6 * px); x++) { // 발목은 신발 입구 안으로 들어가 보이게
      const i = y * W + x, a = clamp(m.legs[i] + m.skin[i]) * (1 - smooth(0.75, 1.05, Math.hypot((x - S.an.x) / (4.3 * px), Math.max(0, y - S.an.y + 1.6 * px) / (2.2 * px)))) * (al[i] > 0.02 ? 1 : 0); if (a > 0.02) { orig(i, a * 0.97); for (let z = 0; z < 3; z++) out[i * 3 + z] *= 1 - 0.25 * a * smooth(S.an.y - 2.5 * px, S.an.y, y) } }
    if (l.part === 'bottom') {
      const keep = !newTop && !opt.tuck, sh = keep ? bx(m.top, Math.max(1, 0.7 * px)) : null
      for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { if (own && own[i] > 0.5) continue; if (keep && al[i] > 0.02) { const j = i - dy, k = (1 - m.top[i]) * al[i] * 0.4 * smooth(0, 0.8, j >= 0 ? sh[j] : 0); if (k > 0.004) for (let z = 0; z < 3; z++) out[i * 3 + z] *= 1 - k } const rl = m.arms[i] * (1 - hz[i]) * (trust ? trust[i] : 1), a = Math.max(rl, keep ? m.top[i] : 0) * al[i]; if (a > 0.02) orig(i, a); if (skin0 && al[i] > 0.02) { const A = BL.armsAt[i]; if (A < 0) continue; const k = sideOf(A), v = slv[k], b = limb(true, i) * (1 - rl) * (v > 0 ? smooth(Math.min(v, 0.93) - 0.045, Math.min(v, 0.93) + 0.01, armF[i]) : 1) * al[i]; if (b > 0.02) for (let z = 0; z < 3; z++) out[i * 3 + z] = lerp(out[i * 3 + z], skin0[i * 3 + z], b) } } // 그려 넣은 팔과 손도 바지·치마 앞에
    }
    if (l.part === 'torso' || l.name === 'muffler') headOver(C, al, p.chin.y + 0.2 * px, d, p.hairTone)
  }
  if (newTop) neckFill(C, lab, tone)
  if (newTop || newBottom) { // 몸과 이어지지 않은 채 남은 조각(들고 있던 가방 끈, 우산 손잡이)은 배경으로
    const on = plane(n); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) on[i] = cover[i] > 0.4 ? 1 : 0; const k = keepBig(on, W, H, 0.06), x = plane(n), own = [p.a, p.b].flatMap((S) => [S.an, S.toe, S.heel, S.wr, S.hand, S.kn]), mine = (i) => own.some((q) => Math.hypot(q.x - i % W, q.y - (i / W | 0)) < 9 * px); let c = 0; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (on[i] && k[i] < 0.5 && !mine(i)) { x[i] = 1; c++ }
    if (c) { const e = grow(x); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const a = e[i] * (k[i] > 0.5 ? 0 : 1) * (1 - smooth(0.02, 0.3, box1(k, i, W, H))); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } } } }
  if (opt.backdrop && !opt.bare && !opt.keep) { // 단색 배경에서는 지운 물건의 테두리 선, 옆 사람 조각이 눈에 띄므로 한 번 더 걷어 냄
    const M = plane(n); differs(C, out, back, M)
    const r0 = 0.9 * px, D = bx(bx(M, r0), r0), hr = bx(m.hair, 1.2 * px), core = new Int32Array(n), ar = [0], hit = [0], own = [p.nose, p.neck, p.sh, p.hip, ...[p.a, p.b].flatMap((S) => [S.sh, S.el, S.wr, S.hand, S.hip, S.kn, S.an, S.toe, S.heel])], near = (i, r) => own.some((q) => Math.hypot(q.x - i % W, q.y - (i / W | 0)) < r * px)
    for (let s = 0; s < n; s++) { if (core[s] || D[s] < 0.42) continue; const st = [s], id = ar.length; core[s] = id; let c = 0, h = 0; while (st.length) { const i = st.pop(), x = i % W; c++; if (!h && c % 7 === 0 && near(i, 7)) h = 1; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && !core[j] && D[j] >= 0.42) { core[j] = id; st.push(j) } } ar.push(c); hit.push(h) }
    const mx = Math.max(...ar), good = plane(n); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (core[i] && (ar[core[i]] > mx * 0.5 || hit[core[i]])) good[i] = 1; const R = bx(bx(good, 1.1 * px), 1.1 * px)
    for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { if (!M[i]) continue; const a = (1 - smooth(0.015, 0.1, R[i])) * (1 - (R[i] > 0.001 ? smooth(0.1, 0.4, hr[i]) : 0)); if (a > 0.01) { for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(out[i * 3 + k], back[i * 3 + k], a); cover[i] *= 1 - a } } }
  const o8 = (base.u8 ??= (() => { const o = new Uint8ClampedArray(n * 4); for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { o[j] = base[k] * 255 + 0.5; o[j + 1] = base[k + 1] * 255 + 0.5; o[j + 2] = base[k + 2] * 255 + 0.5; o[j + 3] = 255 } return o })()).slice(); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const j = i * 4, k = i * 3; o8[j] = out[k] * 255 + 0.5; o8[j + 1] = out[k + 1] * 255 + 0.5; o8[j + 2] = out[k + 2] * 255 + 0.5 }
  const pick = (f, N) => { const s = plane(n); for (const l of L) if (f(l)) { const q = l.sl ?? l.d, w = l.sl ? 1 : 4; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) s[i] = Math.max(s[i], q[i * w + w - 1]) } return s }
  const armTex = opt.keep && newTop && !opt.bare ? [0, 1].map((k) => { // 포즈용: 한쪽 팔 전체(살 → 안쪽 소매 → 바깥 소매)
    const o = plane(n * 4), wb = opt.light === false || opt.backdrop ? [1, 1, 1] : p.wb ?? [1, 1, 1], S = k ? p.b : p.a, hid = BL.armsWay[k].hid; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const x = i % W, y = i / W | 0, A = BL.armsAt[i], own = A >= 0 && sideOf(A) === k; let a = own ? BL.arms[i * 4 + 3] : 0, r = m.arms[i] > 0.5 && !hid && Math.hypot(x - S.hand.x, y - S.hand.y) < 13 * px ? m.arms[i] : own ? m.arms[i] * (trust ? trust[i] : 1) : 0; if (hid && Math.hypot(x - S.hand.x, y - S.hand.y) < 14 * px) r = 0; if (a < 0.004 && r < 0.004) continue
      const seen = own && lab[i] === 0 && fake[i] > 0.5 && cover[i] > 0.9 ? 1 : 0; a = Math.max(a, r); for (let z = 0; z < 3; z++) { const c = own ? (seen ? out[i * 3 + z] : BL.arms[i * 4 + z]) : d[i * 4 + z] / 255; o[i * 4 + z] = lerp(c, d[i * 4 + z] / 255, r) * a } o[i * 4 + 3] = a }
    for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (armF[i] >= 0 && armF[i] < 0.3 && o[i * 4 + 3] > 0) { const q = lerp(smooth(0.3, 0.8, cover[i]), 1, smooth(0.16, 0.3, armF[i])); for (let z = 0; z < 4; z++) o[i * 4 + z] *= q } // 어깨선 위로 솟지 않게 입은 그림의 윤곽을 따름
    for (const l of L) { const s = l.svd?.[k]; if (!s) continue; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { let a = s[i * 4 + 3]; if (a < 0.004) continue; const up = 1; for (let z = 0; z < 3; z++) o[i * 4 + z] = clamp(s[i * 4 + z] * up * p.expo * wb[z]) + o[i * 4 + z] * (1 - a); o[i * 4 + 3] = a + o[i * 4 + 3] * (1 - a) } }
    const v = slv[k]; if (v > 0.05) { const cov = plane(n), sm1 = new Float32Array(n * 4); for (const l of L) { const s = l.svd?.[k]; if (s) for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const a = s[i * 4 + 3]; cov[i] = Math.max(cov[i], a); if (a > 0.95) for (let z = 0; z < 4; z++) sm1[i * 4 + z] = z < 3 ? clamp(s[i * 4 + z] * p.expo * wb[z]) : a } } const st = []; for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) { const A = BL.armsAt[i]; if (A < 0 || sideOf(A) !== k || BL.arms[i * 4 + 3] < 0.3 || cov[i] > 0.6 || o[i * 4 + 3] < 0.5) continue; const f = armF[i]; if (f > -0.01 && f < v - 0.03) { st.push(i); continue } } for (const i of st) { { for (let z = 0; z < 4; z++) o[i * 4 + z] = 0 } } sleeveFill(o, W, H, st, k ? [null, sm1] : [sm1, null], BL, (i) => armF[i], sideOf, px); if (v > 0.6) shoulderCap(o, W, H, S, px)
      { const cv2 = bx(cover, Math.max(1, 0.35 * px)); for (let $y = Y0; $y < Y1; $y++) for (let i = lo[$y], $e = hi[$y]; i < $e; i++) if (o[i * 4 + 3] > 0) { const t = ((i % W - S.sh.x) * (S.el.x - S.sh.x) + ((i / W | 0) - S.sh.y) * (S.el.y - S.sh.y)) / ((S.el.x - S.sh.x) ** 2 + (S.el.y - S.sh.y) ** 2); if (t > 0.5) continue; const q = lerp(smooth(0.35, 0.75, cv2[i]), 1, smooth(0.25, 0.5, t)); if (q < 1) for (let z = 0; z < 4; z++) o[i * 4 + z] *= q } } // 어깨선 위로 솟지 않게
    } return o }) : null // 어깨 둘레도 소매 옷감으로
  return { d: o8, info, cover, lab, armTex, hid: BL.armsWay.map((w) => !!w.hid), part: (k) => pick((l) => l.name === k), slv: [0, 1].map((k) => Math.max(0, ...covT.map((l) => l.sleeves[k] || 0))), sleeve: opt.keep ? pick((l) => l.sl) : null, head: opt.head ? pick((l) => l.name === 'hat' || l.name === 'glasses') : null, outer: opt.bare ? pick((l) => l.name === 'outer') : null }
}

export function studio(W, H, hex, p) {
  if (p.room?.hex === hex && p.room.h === H) return p.room.o
  const c = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255), o = new Float32Array(W * H * 3), base = clamp(p.bot ?? p.heel, p.heel, p.heel + 9 * p.px), fy = Math.min(H * 0.97, base - 4 * p.px), cx = p.hip.x, lc = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, soft = lerp(1, 0.25, smooth(0.9, 1, lc)), dark = 1 - smooth(0.05, 0.3, lc) // 하양은 하얗게, 검정은 몸 뒤만 살짝 밝게
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 1 - soft * (0.1 * ((x - W / 2) / W) ** 2 + 0.06 * (y / H) - (y > fy ? 0.03 * smooth(fy, fy + 6 * p.px, y) : 0)), gl = dark * 0.11 * Math.exp(-(((x - cx) / (W * 0.42)) ** 2) - (((y - H * 0.45) / (H * 0.42)) ** 2))
    const e = Math.hypot((x - cx) / (30 * p.px), (y - base + 1.4 * p.px) / (3 * p.px)), s = 1 - 0.3 * Math.exp(-e * e * 1.6)
    for (let k = 0; k < 3; k++) o[(y * W + x) * 3 + k] = clamp((c[k] * v + gl) * s)
  }
  p.room = { hex, h: H, o }; return o
}
