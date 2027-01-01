// 옷을 실제 치수(cm)로 몸에 맞춰 옮기고, 경계(목선·머리카락·밑단·소매)를 자연스럽게 이어 붙임
import { blur, box, clamp, drawMesh, keepBig, lerp, plane, smooth } from './px.js'
import { carve } from './garment.js'
import { VIS, edge, fitOf, floor, half as wideOf, inseam as innerSide, limbK, shoulderK, waist } from './fit.js'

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

function warpTop(p, g, sz, B, o, W, H) {
  const px = p.px, n = W * H, ax = axis(p), body = bodyHalf(p, B), F = o.fit, kd = o.kind, wd = o.wide
  const swS = Math.max(8, g.tipB.x - g.tipA.x), shT = p.tipB.x - p.tipA.x
  const contour = (x) => { let y = Math.round(Math.min(p.chin.y + px * 2, p.sh.y)); x = clamp(Math.round(x), 0, W - 1); while (y < p.sh.y + px * 6 && p.person[y * W + x] < 0.5) y++; return y }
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
  const T = (x, y) => {
    const yi = clamp(Math.round(y), 0, g.h - 1), c = (g.L[yi] + g.R[yi]) / 2, hs = Math.max(4, (g.R[yi] - g.L[yi]) / 2), u0 = (x - c) / hs, uc = clamp(u0, -1.2, 1.2), u = tn ? (uc - tn) / (1 - tn * uc) + u0 - uc : u0, sd = smooth(-0.5, 0.5, u) // 몸을 튼 사진은 앞 중심과 좌우 높이를 바로 세움
    let Y = hsT + lerp((y - hA) * vA, (y - hB) * vB, sd)
    const t = Y - hsT, k = u < 0 ? 0 : 1; Y += hsD * (sd * 2 - 1) * (1 - smooth(pitT * 0.25, pitT * 1.5, t))
    Y += (slopeT[k] - slopeS[k]) * clamp(Math.abs(u), 0, 1.15) * (1 - smooth(pitT * 0.25, pitT * 1.5, t))
    const f = smooth(0, 1, t / Math.max(1, pitT)) // 어깨 → 겨드랑이
    let A = t < pitT ? lerp(Ash, chestA, f) : chestA * lerp(1, hs / pitH, smooth(0, len * 0.16, t - pitT)) * lerp(1, hemK, clamp((t - pitT) / Math.max(1, len - pitT)))
    A = lerp(A, Math.max(A * waist(F, o.name, (Y - p.sh.y) / (p.hip.y - p.sh.y)), floor(F, kd, body(Y), px, g.slot === 'outer' ? 1.1 : 1.035)), smooth(pitT * 0.5, pitT * 1.1, t))
    let q = u; if (!g.worn) { const s = Math.sin(clamp(u, -1, 1) * Math.PI / 2) + (Math.abs(u) > 1 ? (u - Math.sign(u)) * 0.6 : 0); q = lerp(u, s, f * 0.85) }
    const cx = lerp(xM, p.neck.x, 0.5 * (1 - clamp(t / Math.max(1, pitT)))) * 0 + ax(Y) + (p.neck.x - xM) * 0.35 * (1 - clamp(t / Math.max(1, pitT))) + o.dx * px
    return { x: cx + q * A, y: Y, u, f }
  }
  // 소매
  const mk = (s, tip, pit, P) => {
    if (!s) return null
    const S = poly(s.pts), a = T(tip.x, tip.y), b = T(pit.x, pit.y), st = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    let L = Math.max(4, (sz.sleeve - extra * 0.6 / px) * px * o.len - Math.hypot(a.x - st.x, a.y - st.y) * 0.25)
    L = Math.min(L, S.len * vs * 1.7)
    const el = P.el, wr = P.wr, a1 = poly([st, el, wr]); const hand = 3.5 * px, d = Math.hypot(wr.x - el.x, wr.y - el.y) || 1, end = { x: wr.x + (wr.x - el.x) / d * hand, y: wr.y + (wr.y - el.y) / d * hand }
    const over = L > a1.len + hand; L = Math.min(L, a1.len + hand)
    const hwS = (() => { const t = []; for (let j = 0; j <= 12; j++) { const c = at(S, S.len * Math.min(0.97, j / 12)); let e = [0, 0]; for (const q of [0, 1]) for (let r = 1; r < S.len * 0.5; r++) { const X = Math.round(c.x + c.nx * (q ? r : -r)), Y = Math.round(c.y + c.ny * (q ? r : -r)); if (X < 0 || Y < 0 || X >= g.w || Y >= g.h || g.al[Y * g.w + X] < 0.5) break; e[q] = r } t.push(Math.max(2, Math.min(e[0], e[1]) || Math.max(e[0], e[1]))) } return (f) => { const v = clamp(f) * 12, i = Math.min(11, v | 0); return lerp(t[i], t[i + 1], v - i) } })() // 소매의 실제 반너비
    const A = poly([st, el, end]), k0 = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(4, Math.hypot(tip.x - pit.x, tip.y - pit.y)), sc = L / S.len, arm = (L / A.len < 0.62 ? 0.056 : 0.047) * (B.chest || 95) * px, kw = clamp(chestA / pitH, sc * 0.75, sc * 1.35), k1 = g.worn ? Math.max(kw, Math.min(kw * 1.7, arm / hwS(0.6))) /* 몸을 튼 사진에서 가려져 좁아진 소매도 팔보다는 넓게 */ : clamp((len / (g.hemY - g.hsp)) * 0.78 * limbK(F), 0.3, 4)
    return { S, A, L, k0, k1, over, hw: hwS, map: (x, y) => { const [, q, dd] = near(S, x, y), f = q / S.len, r = at(A, f * L), k = lerp(k0, k1, smooth(0, 0.45, f)); return { x: r.x + r.nx * dd * k, y: r.y + r.ny * dd * k, f, d: dd * k, h: hwS(f) * k } } }
  }
  const sa = mk(g.slA, g.tipA, g.pitA, p.a), sb = mk(g.slB, g.tipB, g.pitB, p.b)
  const tex = carve(g, o.neck), step = Math.max(5, Math.round((g.bb[3] - g.bb[1]) / 64)), X0 = g.bb[0] - step, Y0 = g.bb[1] - step, C = Math.ceil((g.bb[2] - X0) / step) + 2, Rr = Math.ceil((g.bb[3] - Y0) / step) + 2
  // 겨드랑이 아래에서는 몸통과 소매를 픽셀 단위로 갈라 따로 옮기고, 위에서는 두 그물이 같은 자리로 이어짐
  const upOf = (x, y, k) => { const tp = k < 0 ? g.tipA : g.tipB, pt = k < 0 ? g.pitA : g.pitB, D = Math.hypot(pt.x - tp.x, pt.y - tp.y) || 1, nx = Math.abs(pt.y - tp.y) / D * k, ny = Math.abs(pt.x - tp.x) / D * (pt.x * k > tp.x * k ? -1 : 1); return [smooth(-0.16 * D, 0.16 * D, (x - tp.x) * nx + (Math.min(y, pt.y) - tp.y) * ny), D] }
  const TA = T(g.tipA.x, g.tipA.y), TB = T(g.tipB.x, g.tipB.y), pyA = g.pitA.y, pyB = g.pitB.y, mesh = (part) => {
    const V = new Float32Array(C * Rr * 5), bad = new Uint8Array(C * Rr), T3 = []
    for (let j = 0; j < Rr; j++) for (let i = 0; i < C; i++) {
      const x = X0 + i * step, y = Y0 + j * step, m = j * C + i, a = T(x, y); let X = a.x, Y = a.y, s = lerp(1, edge(F, a.u, g.worn, g.worn ? 1 : 1 - 0.16 * Math.abs(a.u) ** 3), a.f), own = 0
      for (const [S, k, tp, pt] of [[sa, -1, g.tipA, g.pitA], [sb, 1, g.tipB, g.pitB]]) {
        if (!S || (x - (g.tipA.x + g.tipB.x) / 2) * k < 0) continue
        const [up, D] = upOf(x, y, k), z = smooth(pt.y - 0.35 * D, pt.y, y), w = part ? lerp(up, 1, z) : up * (1 - z)
        if (w > 0) { const q = S.map(x, y); if ((q.f - 1) * S.L > (g.worn ? 2.2 : 9) * px) bad[m] = 1; X = lerp(X, q.x, w); Y = lerp(Y, q.y, w); { const tp2 = k < 0 ? TA : TB, ox = (X - tp2.x) * k + 2.5 * px; if (ox > 0) Y = Math.max(Y, tp2.y - 0.9 * px + ox * 0.3 + ox * ox / (17 * px)) } if (!g.worn || F.cyl) s = lerp(s, edge(F, q.d / Math.max(3 * px, q.h), g.worn, 1 - 0.12 * clamp(Math.abs(q.d) / (7 * px)) ** 2), w) } own = Math.max(own, w)
      }
      if (part && own < 0.001) bad[m] = 2; V.set([X, Y, x, y, clamp(s, 0.55, 1)], m * 5)
    }
    for (let j = 0; j < Rr - 1; j++) for (let i = 0; i < C - 1; i++) { const q = j * C + i, v = [q, q + 1, q + C, q + C + 1]; if (part ? v.every((z) => bad[z] === 2) || v.some((z) => bad[z] === 1) : false) continue; for (const t of [[v[0], v[1], v[2]], [v[1], v[3], v[2]]]) { let mx = 0; for (const [e, f] of [[0, 1], [1, 2], [2, 0]]) mx = Math.max(mx, Math.hypot(V[t[e] * 5] - V[t[f] * 5], V[t[e] * 5 + 1] - V[t[f] * 5 + 1])); if (mx < step * Math.max(vs, chestA / pitH, 0.2) * 4.5) T3.push(t) } }
    return [V, T3]
  }
  const tb = tex.slice(), ts = tex.slice()
  for (let y = g.bb[1]; y <= g.bb[3]; y++) for (let x = g.bb[0]; x <= g.bb[2]; x++) {
    const i = (y * g.w + x) * 4; if (!tex[i + 3]) continue
    if (g.endY && y > g.endY) { ts[i] = ts[i + 1] = ts[i + 2] = ts[i + 3] = 0; continue }
    let r2 = 1, own = 0; const L = g.L[y], R = g.R[y], lf = x < (L + R) / 2, S = lf ? sa : sb; if (!S) { ts[i] = ts[i + 1] = ts[i + 2] = ts[i + 3] = 0; continue }
    const [up, D] = upOf(x, y, lf ? -1 : 1), py = lf ? pyA : pyB, z0 = smooth(py - 0.35 * D, py, y), out = lf ? clamp(L - x - 1.5) : clamp(x - R - 1.5), hm = (lf ? eA : eB) + 4, sd2 = (R - L) * (g.worn ? 0.02 : 0.2), q = y > hm && (lf ? x < L + sd2 : x > R - sd2) ? 0 : 1 - z0 * out, r = lerp(smooth(0, 0.2, up), y > hm && (lf ? x < L + sd2 : x > R - sd2) ? 1 : lf ? 1 - clamp(x - L - 0.5) : 1 - clamp(R - x - 0.5), z0)
    if (g.worn && g.spx && y > py + 4 * g.spx) { const [, e, dd] = near(S.S, x, y); r2 = 1 - smooth(S.S.len - 0.5 * g.spx, S.S.len + 0.4 * g.spx, e); own = e > S.S.len * 0.4 && (lf ? x < L + (R - L) * 0.09 : x > R - (R - L) * 0.09) ? 1 - smooth(0.82, 1, Math.abs(dd) / S.hw(e / S.S.len)) : 0 } // 소매 끝 너머에 묻은 손 조각을 빼고, 몸통 옆선 안으로 들어온 소매는 소매로
    for (let z = 0; z < 4; z++) { tb[i + z] *= q * (1 - own); ts[i + z] *= Math.max(r, own) * r2 }
  }
  const lt = layer(n, g.slot, { part: 'torso', sleeves: [sa, sb].map((q) => (q ? q.L / q.A.len : 0)), hem: hsT + len, hs: hsT })
  const [V1, M1] = mesh(0); drawMesh(lt.d, W, H, tb, g.w, g.h, V1, M1)
  for (let i = 0; i < n; i++) { let a = p.m.arms[i]; if (a > 0.02 && lt.d[i * 4 + 3] > 0) { if (sa || sb) a *= smooth(0.16, 0.34, armAt(p, i % W, i / W | 0)) } else continue; for (let k = 0; k < 4; k++) lt.d[i * 4 + k] *= 1 - a }
  if (!o.noSleeve && (sa || sb)) {
    const [V2, M2] = mesh(1); { const s = new Float32Array(n * 4); drawMesh(s, W, H, ts, g.w, g.h, V2, M2); lt.sv = plane(n); if (o.keep) lt.sl = lt.sv; for (let i = 0; i < n; i++) { const a = s[i * 4 + 3]; if (!a) continue; lt.sv[i] = a; for (let k = 0; k < 4; k++) lt.d[i * 4 + k] = s[i * 4 + k] + lt.d[i * 4 + k] * (1 - a) } } // 소매가 덮은 자리를 따로 기억(팔과 몸통 사이 그림자, 포즈)
  }
  plug(lt.d, W, H, 16 * px * px)
  return { layers: [lt], hem: hsT + len, sleeve: sa || sb ? (sa ?? sb).over ? 'long' : 'ok' : null, vs }
}

/** 옷 안쪽에 뚫린 작은 구멍을 둘레 색으로 메움(바깥이나 앞섶과 이어진 틈은 그대로) */
function plug(d, W, H, max) {
  const n = W * H, seen = new Uint8Array(n), st = []
  for (let s = 0; s < n; s++) { if (seen[s] || d[s * 4 + 3] >= 0.6) continue; st.length = 0; st.push(s); seen[s] = 1; let out = false
    for (let p = 0; p < st.length; p++) { const i = st[p], x = i % W; if (x === 0 || x === W - 1 || i < W || i >= n - W) out = true; for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < n && !seen[j] && d[j * 4 + 3] < 0.6) { seen[j] = 1; st.push(j) } }
    if (out || st.length > max) continue
    const q = new Set(st); while (q.size) { const done = []; for (const i of q) { let c = 0, r = 0, g = 0, b = 0; for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (!q.has(j) && d[j * 4 + 3] > 0.5) { const a = d[j * 4 + 3]; c++; r += d[j * 4] / a; g += d[j * 4 + 1] / a; b += d[j * 4 + 2] / a } if (c) done.push([i, r / c, g / c, b / c]) } if (!done.length) break; for (const [i, a, b, c] of done) { q.delete(i); d[i * 4] = a * 0.96; d[i * 4 + 1] = b * 0.96; d[i * 4 + 2] = c * 0.96; d[i * 4 + 3] = 1 } }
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
      let a = c - k * hw, b = c + k * hw; const j = smooth(0, 0.16, t); a = lerp(cx(cr), a, j); b = lerp(cx(cr) + k * h2, b, smooth(0, 0.3, t)); if ((a - cx(Y)) * k < -0.3 * px) a = cx(Y) - k * 0.3 * px
      const u = f * 2 - 1, r = g.worn ? f : lerp(f, (Math.sin(clamp(u, -1, 1) * Math.PI / 2) + 1) / 2, 0.5 * j) + (f > 1 ? f - 1 : f < 0 ? f : 0) * (g.worn ? 0 : 0.5)
      return { x: lerp(a, b, r), y: Y, s: edge(F, u < 0 ? u * j : u, g.worn, g.worn ? 1 : 1 - 0.13 * Math.abs(clamp(u, -1, 1)) ** 3) * innerSide(F, f, t) }
    }
  }
  const step = Math.max(4, Math.round((g.bb[3] - g.bb[1]) / 80)), tex = g.tex, L = layer(n, g.slot, { part: 'bottom' })
  const mid = (y) => (g.IA[yi(y)] + g.IB[yi(y)]) / 2
  for (const k of g.legs ? [-1, 1] : [0]) {
    const C = 15, Y0 = g.bb[1] - step, Rr = Math.ceil((g.bb[3] - Y0) / step) + 2, V = new Float32Array(C * Rr * 5), T = []
    for (let j = 0; j < Rr; j++) for (let i = 0; i < C; i++) {
      const y = Y0 + j * step, q = yi(y); let x
      if (!k) { const a = g.OA[q], b = g.OB[q]; x = lerp(a - 6, b + 6, i / (C - 1)) } else { const inn = y <= g.crotch ? mid(y) : k < 0 ? g.IA[q] + 2 : g.IB[q] - 2, out = k < 0 ? g.OA[q] - 6 : g.OB[q] + 6; x = lerp(inn, out, i / (C - 1)) }
      const m = map(x, y, k); V.set([m.x, m.y, x, y, m.s ?? 1], (j * C + i) * 5)
      if (j < Rr - 1 && i < C - 1) { const z = j * C + i; T.push([z, z + 1, z + C], [z + 1, z + C + 1, z + C]) }
    }
    drawMesh(L.d, W, H, tex, g.w, g.h, V, T)
  }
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

export function compose(p, items, B, opt, log = {}) {
  if (opt.plate) { const o = new Uint8ClampedArray(p.w * p.h * 4); for (let i = 0; i < p.w * p.h; i++) { for (let k = 0; k < 3; k++) o[i * 4 + k] = p.plate[i * 3 + k] * 255; o[i * 4 + 3] = 255 } return { d: o, info: {}, cover: p.person } }
  const { w: W, h: H, d } = p, m = handMask(p), n = W * H, px = p.px, out = new Float32Array(n * 3), get = (s) => items.find((i) => i.slot === s)
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = d[i * 4 + k] / 255
  const back = opt.backdrop ? studio(W, H, opt.backdrop, p) : p.plate, info = {}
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
  const o = (it) => ({ dx: 0, dy: 0, wide: 1, len: 1, neck: 0, ...(it.adj ?? {}), keep: opt.keep, noSleeve: opt.bare, fit: FT, name: it.name, kind: it.slot === 'top' && outer ? 'inner' : it.slot })
  if (bottom) { const r = warpBottom(p, bottom.g, bottom.sz, B, o(bottom), W, H); add(opt.tuck ? 30 : 10, r, bottom); info.bottom = { hem: r.hem, stack: r.stack } }
  if (dress) { const r = warpTop(p, dress.g, dress.sz, B, o(dress), W, H); add(20, r, dress); info.dress = { hem: r.hem } }
  let oArm = 0 // 겉옷 소매가 팔을 덮는 정도(0 조끼 → 1 손목). 짧으면 안쪽 옷의 소매를 살림
  if (outer) { const r = warpTop(p, outer.g, outer.sz, B, o(outer), W, H); oArm = Math.max(0, ...r.layers[0].sleeves); add(40, r, outer); info.outer = { hem: r.hem, sleeve: r.sleeve } }
  if (top) { const r = warpTop(p, top.g, top.sz, B, { ...o(top), noSleeve: opt.bare || oArm > 0.7 }, W, H); add(20, r, top); info.top = { hem: r.hem, sleeve: r.sleeve } }
  // 1) 바뀌는 옷을 벗김: 목·팔·다리는 살, 나머지는 배경으로
  const seg = (a, b, x, y) => { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)); return [Math.hypot(x - a.x - dx * t, y - a.y - dy * t), t] }
  const arms = [[p.a.sh, p.a.el, 5.0, 4.1], [p.a.el, p.a.wr, 4.0, 2.7], [p.b.sh, p.b.el, 5.0, 4.1], [p.b.el, p.b.wr, 4.0, 2.7]]
  const tk = B.hip / 95, legs = [[{ x: lerp(p.hip.x, p.a.hip.x, 1.05), y: p.a.hip.y }, p.a.kn, 8.2 * tk, 5.6 * tk], [p.a.kn, p.a.an, 5.7 * tk, 3.4], [{ x: lerp(p.hip.x, p.b.hip.x, 1.05), y: p.b.hip.y }, p.b.kn, 8.2 * tk, 5.6 * tk], [p.b.kn, p.b.an, 5.7 * tk, 3.4]]
  const limb = (S, x, y, arm) => { let b = 0, sh = 1; for (let z = 0; z < S.length; z++) { const [a, c, r0, r1] = S[z], [q, t] = seg(a, c, x, y), r = lerp(r0, r1, t) * px; let e = 1 - smooth(r - 1, r + 1, q); if (arm) { const f = (z % 2 ? 0.5 + t * 0.42 : t * 0.5), v = slv[z >> 1]; if (v > 0) e *= smooth(v - 0.12, v - 0.04, f); else e *= smooth(-0.02, 0.05, t) } if (e > b) { b = e; sh = 0.86 + 0.2 * Math.sqrt(Math.max(0, 1 - (q / r) ** 2)) } } return [b, sh] }
  const handy = (x, y) => [p.a, p.b].some((S) => Math.hypot(x - S.hand.x, y - S.hand.y) < 7 * px || Math.hypot(x - S.wr.x, y - S.wr.y) < 5 * px)
  const waistY = p.crotch.y - 24 * px, body = bodyHalf(p, B), ax = axis(p), neckY = p.sh.y + 3 * px
  const paint = (i, c, a) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(out[i * 3 + k], c[k], a) }
  const tone = p.tone, noSkin = plane(n), legHem = info.bottom ? info.bottom.hem : info.dress ? info.dress.hem : 0
  if (opt.backdrop) for (let i = 0; i < n; i++) { const a = p.person[i], u = 1 - a; if (u > 0.002) for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(back[i * 3 + k], clamp((out[i * 3 + k] - p.plate[i * 3 + k] * u) / Math.max(a, 0.15)), a) }
  const grow = (s) => { const q = box(s, W, H, Math.max(2, px * 0.95)); for (let i = 0; i < n; i++) q[i] = Math.max(s[i], smooth(0.02, 0.2, q[i])); return q }
  const rim = (() => { // 새 윗옷의 위쪽 선
    const T = L.filter((l) => l.part === 'torso'); if (!T.length) return null; const e = new Float32Array(W).fill(1e9); for (let x = 0; x < W; x++) for (let y = Math.max(0, Math.round(p.chin.y - 2 * px)); y < p.sh.y + 14 * px && y < H; y++) if (T.some((l) => l.d[(y * W + x) * 4 + 3] > 0.5)) { e[x] = y; break }
    const pt = [-1, 1].map((k) => { let b = null; for (let q = p.neck.half * 0.75; q < p.shW * 0.5; q++) { const x = Math.round(p.neck.x + k * q); if (x >= 0 && x < W && e[x] < 1e8 && (!b || e[x] < b.y - 0.15 * px)) b = { q, y: e[x] } } return b }); return { e, pt, sv: [0, 1].map((k) => Math.max(0, ...T.map((l) => l.sleeves[k] || 0))) }
  })()
  const bareAt = (x, y) => { if (!rim) return 1; const P = rim.pt[x < p.neck.x ? 0 : 1], q = Math.abs(x - p.neck.x); if (!P || rim.sv[x < p.neck.x ? 0 : 1] < 0.08 || y > rim.e[x] + px) return 1; /* 민소매 쪽 어깨는 그대로 */ if (q > P.q && y > P.y - 2 * px) return q > P.q + 0.4 * px ? 1 - smooth(P.y - 1.6 * px, P.y - 0.6 * px, y) : 1; const a = p.neck.half + 0.5 * px; if (q <= a) return 1; if (q > P.q + 0.5 * px) return 0; return smooth(-0.6 * px, 0.6 * px, y - (P.y - 0.4 * px - 2.5 * px * (1 - clamp((q - a) / Math.max(1, P.q - a))))) }
  const strip = (mask, S, isTop) => {
    const M = grow(mask), ring = blur(mask, W, H, Math.max(2, 1.7 * px))
    for (let i = 0; i < n; i++) { // 옷 바로 바깥에 남은 옛 옷의 테두리와 그림자
      const a = smooth(0.02, 0.22, ring[i]) * (1 - p.person[i]) * (1 - clamp(m.skin[i] + m.hair[i] + m.arms[i] * 0.5 + m.shoes[i] + m.legs[i] + (isTop ? m.bottom[i] : m.top[i]))); if (a > 0.01) paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a)
    }
    for (let i = 0; i < n; i++) {
      let a = M[i]; if (a < 0.01) continue
      a *= 1 - clamp(isTop ? (smooth(0.6, 0.98, m.skin[i]) * (1 - noSkin[i]) + m.hair[i] + m.arms[i] + m.bottom[i] * (newBottom ? 0 : 1) + m.hat[i]) : (m.arms[i] + m.shoes[i] + m.legs[i] + m.top[i] * (newTop ? 0 : 1) + m.hair[i]))
      if (a < 0.01) continue
      const x = i % W, y = i / W | 0; let c = [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], cv = 0
      const inBody = 1 - smooth(-1, 1.5, Math.abs(x - ax(y)) - body(clamp(y, p.sh.y, p.hip.y)))
      let [l, s] = limb(S, x, y, isTop); if (!isTop) l *= smooth(legHem - 4 * px, legHem - 2 * px, y)
      const mixSkin = (k, sh, t = 0.5) => { for (let q = 0; q < 3; q++) c[q] = lerp(c[q], clamp(lerp(p.skinFill[i * 3 + q], tone[q], t) * sh), k); cv = Math.max(cv, k) }
      if (isTop) {
        if (y > p.sh.y && y < waistY + 4 * px) mixSkin(inBody, 0.96, 0.25)
        else if (y <= p.sh.y + px && y > p.chin.y) { const e = Math.abs(x - p.neck.x), wd = lerp(p.neck.half + 0.6 * px, p.shW / 2, smooth(p.chin.y + (p.sh.y - p.chin.y) * 0.15, p.sh.y - px, y)); mixSkin((1 - smooth(wd - 1, wd + 1.5, e)) * bareAt(x, y), 0.98, 0.3) }
        else if (y >= waistY && p.bottomFill && !newBottom) { for (let q = 0; q < 3; q++) c[q] = lerp(c[q], p.bottomFill[i * 3 + q], inBody); cv = Math.max(cv, inBody) }
      } else if (y < p.crotch.y + px && y > legHem - 4 * px) mixSkin(inBody, 0.92)
      if (l > 0) mixSkin(l, s)
      paint(i, c, a); cover[i] = lerp(cover[i], cv, a)
    }
  }
  const covT = L.filter((l) => l.part === 'torso'), slv = [0, 1].map((k) => (opt.bare ? 9 : Math.max(0, ...covT.map((l) => l.sleeves[k])))), lab = new Uint8Array(n), LAB = { bottom: 1, skirt: 1, top: 2, dress: 3, outer: 4, shoes: 5, socks: 6, muffler: 7 }
  if (newTop) { const o = plane(n), oldTop = box(m.top, W, H, Math.max(2, 0.8 * px)); for (let i = 0; i < n; i++) { const x = i % W, y = i / W | 0; o[i] = clamp(m.top[i] + m.dress[i]); if (y > p.chin.y + 1.5 * px && y < neckY + 9 * px && Math.abs(x - p.neck.x) < p.neck.half + 5 * px) { const c = 1 - smooth(0.35, 0.6, (d[i * 4] - d[i * 4 + 2]) / 255 / Math.max(0.06, tone[0] - tone[2])); const l0 = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2], l1 = (p.skinFill[i * 3] + p.skinFill[i * 3 + 1] + p.skinFill[i * 3 + 2]) * 255, e0 = smooth(0.02, 0.2, oldTop[i]) * (1 - smooth(0.9, 0.98, l0 / Math.max(30, l1))); noSkin[i] = Math.max(c, e0); o[i] = Math.max(o[i], clamp(p.person[i] - smooth(0.6, 0.98, m.skin[i]) * (1 - noSkin[i]) - m.hair[i])) } } strip(o, arms, true) }
  if (newTop && rim) for (let y = Math.max(0, p.chin.y | 0); y < p.sh.y + 4 * px; y++) for (let x = Math.max(0, p.neck.x - p.shW * 0.62 | 0); x < Math.min(W, p.neck.x + p.shW * 0.62); x++) { const i = y * W + x, q = Math.abs(x - p.neck.x); if (q < p.neck.half * 0.5 || y > rim.e[x]) continue; const P = rim.pt[x < p.neck.x ? 0 : 1], real = smooth(0.5, 0.9, m.skin[i]) * (1 - noSkin[i]), a = lerp(1 - bareAt(x, y), P && q > P.q + 0.3 * px && rim.sv[x < p.neck.x ? 0 : 1] > 0.08 ? smooth(P.y - 1.8 * px, P.y - 0.8 * px, y) : 0, real) * (1 - m.hair[i]) * smooth(0.05, 0.5, p.person[i]); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } }
  const aG = slv[0] || slv[1] ? grow(grow(m.arms)) : null
  if (aG) for (let i = 0; i < n; i++) if (aG[i] > 0.02) {
    const x = i % W, y = i / W | 0; let b = 1e9, f = 0, v = 0
    for (let z = 0; z < 4; z++) { const [q, t] = seg(arms[z][0], arms[z][1], x, y); if (q < b) { b = q; f = z % 2 ? (t > 0.94 ? 1.3 : 0.5 + t * 0.42) : t * 0.5; v = slv[z >> 1] } }
    const a = aG[i] * (1 - m.hair[i]) * (1 - (newBottom ? 0 : m.bottom[i])) * (1 - (newTop ? 0 : m.top[i])) * (1 - smooth(v - 0.1, v - 0.03, f)); if (v && a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a }
  }
  if (newBottom) { const o = plane(n); for (let i = 0; i < n; i++) { const y = i / W | 0, x = i % W; o[i] = clamp(m.bottom[i] + m.dress[i]); if (y > p.hip.y - 8 * px && y < p.an.y) o[i] = Math.max(o[i], clamp(p.person[i] - m.skin[i] - m.arms[i] - m.hair[i] - m.legs[i] - m.shoes[i] - (newTop ? 0 : m.top[i]) - (handy(x, y) ? 1 : 0))) } strip(o, legs, false) }
  if (legHem > p.crotch.y + 10 * px) { const G = grow(m.legs); for (let i = 0; i < n; i++) { if (G[i] < 0.02) continue; const y = i / W | 0, a = G[i] * smooth(p.crotch.y, p.crotch.y + 2 * px, y) * (1 - smooth(legHem - 3 * px, legHem - 1 * px, y)) * (1 - m.arms[i]); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } } } // 반바지·맨다리 사진에 긴 옷: 밑단 위로는 다리가 보이지 않음
  // 발: 신었든 맨발이든, 발목 아래에서 사람으로 보이는 곳(가까운 발목 쪽으로 나눔)
  const feet = shoes ? [p.a, p.b].map((S, z) => { const O = z ? p.a : p.b, M = plane(n); let x0 = W, x1 = 0, y1 = 0, c = 0, bare = 0, sx = 0, sc = 0; const ya = Math.max(0, Math.round(S.an.y - 1.5 * px))
    for (let y = ya; y < H; y++) for (let x = Math.max(0, S.an.x - 20 * px | 0); x < Math.min(W, S.an.x + 20 * px); x++) { const i = y * W + x; if (p.person[i] < 0.5 || Math.hypot(x - S.an.x, (y - S.an.y) * 0.6) > Math.hypot(x - O.an.x, (y - O.an.y) * 0.6) || (m.bottom[i] + m.dress[i] > 0.6 && y < S.an.y + 3 * px)) continue; M[i] = 1; c++; if (m.shoes[i] < 0.5) bare++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    for (let y = Math.round(y1 - 4 * px); y <= y1; y++) for (let x = x0; x <= x1; x++) if (y >= 0 && M[y * W + x]) { sx += x; sc++ } return { M, x0, x1, y1, c, bare: bare > c * 0.5, cx: sc ? sx / sc : S.toe.x, ya } }) : null
  if (feet) { const M = plane(n); for (const f of feet) for (let i = 0; i < n; i++) if (f.M[i]) M[i] = 1; const G = grow(M), N = box(box(M, W, H, 2 * px), W, H, 1.6 * px), c0 = Math.min(p.a.an.y, p.b.an.y); for (let i = 0; i < n; i++) { const y = i / W | 0; if (y < c0 - 2 * px) continue; const a = Math.max(G[i], smooth(0.02, 0.3, N[i]) * smooth(c0, c0 + 4 * px, y)) * (1 - clamp(m.bottom[i] * (newBottom ? 0 : 1))); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } } }
  if (shoes) { const M = grow(m.shoes); for (let i = 0; i < n; i++) { const a = M[i] * (1 - clamp(m.bottom[i] * (newBottom ? 0 : 1) + m.legs[i])); if (a > 0.01) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], a); cover[i] *= 1 - a } } }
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
        sw = clamp(has ? ext * (1 - 0.35 * Math.abs(Math.sin(phi))) * (f.bare ? 1.14 : 1.02) : 0, 10.5 * px, 13.5 * px); const h = clamp(long, sw * 1.02, Math.max(sw * 1.1, Math.min(sw * asp * 1.15, 27 * px))); P = { x: tip.x, w: sw, h, rot: -phi } }
      const l = place(shoes.g, W, H, 'shoes', { ...P, x: P.x + a.dx * px, y: by + a.dy * px, w: P.w * a.wide, h: P.h * a.wide, mir: dir, ay: 1 }, q); l.z = 7; l.it = shoes; L.push(l)
      // 바닥에 닿는 그림자
      const ex = P.x + a.dx * px, rx = sw * 0.72, ry = 3 * px; for (let y = Math.max(0, by - 9 * px | 0); y < Math.min(H, by + 5 * px); y++) for (let x = Math.max(0, ex - rx * 1.8 | 0); x < Math.min(W, ex + rx * 1.8); x++) { const i = y * W + x, e = ((x - ex) / rx) ** 2 + ((y - by + 1.2 * px) / (y < by ? ry * 1.7 : ry * 0.8)) ** 2, v = 0.46 * Math.exp(-e * 1.1) * (1 - cover[i]); for (let z = 0; z < 3; z++) out[i * 3 + z] *= 1 - v } } }
  const mfl = get('muffler'); if (mfl) { const a = o(mfl), l = place(mfl.g, W, H, 'muffler', { x: p.neck.x + a.dx * px, y: p.chin.y + (0.5 + a.dy) * px, w: 27 * px * a.wide, ay: 0 }); l.z = 60; l.it = mfl; L.push(l) }
  if (hat) { const a = o(hat); let hw = 0, hc = 0; for (let y = Math.max(0, Math.round(p.top)); y < browY + 2 * px; y++) { let x0 = -1, x1 = -1; for (let x = Math.max(0, Math.round(p.nose.x - 14 * px)); x < Math.min(W, p.nose.x + 14 * px); x++) if (m.hair[y * W + x] + m.skin[y * W + x] + m.hat[y * W + x] > 0.5) { if (x0 < 0) x0 = x; x1 = x } if (x1 - x0 > hw) { hw = x1 - x0; hc = (x0 + x1) / 2 } }
    const soft = /비니|버킷|beanie|bucket/i.test(hat.name ?? ''), flat = clamp(hw / px || 17, 14, 24) * (soft ? 1.06 : 1.3), cxx = hw ? lerp(hc, (p.a.eye.x + p.b.eye.x) / 2, 0.25) : (p.a.eye.x + p.b.eye.x) / 2, l = place(hat.g, W, H, 'hat', { x: cxx + Math.sin(tilt) * 4 * px + a.dx * px, y: browY + ((soft ? 0.4 : 1.4) + a.dy) * px, w: flat * px * a.wide, rot: tilt, ay: soft ? 1 : 0.94 }); l.z = 90; l.it = hat; L.push(l)
    // 모자 밖으로 솟은 머리와 쓰고 있던 모자를 정리
    const hg = grow(m.hair)
    for (let y = 0; y < browY; y++) for (let x = 0; x < W; x++) { const i = y * W + x, v = clamp(hg[i] * smooth(browY - 3.2 * px, browY - 4.6 * px, y) + m.hat[i]); if (v > 0.02) { paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], v); cover[i] *= 1 - v } } }
  const gl = get('glasses'); if (gl) { const a = o(gl), l = place(gl.g, W, H, 'glasses', { x: (p.a.eye.x + p.b.eye.x) / 2 + a.dx * px, y: (p.a.eye.y + p.b.eye.y) / 2 + (0.3 + a.dy) * px, w: Math.max(13.6 * px, Math.abs(p.a.ear.x - p.b.ear.x) * 0.98) * a.wide, rot: tilt }); l.z = 80; l.it = gl; l.thin = true; L.push(l) }
  const rg = get('ring'); if (rg) { const S = p.a.hand.v > p.b.hand.v ? p.a : p.b, a = o(rg), l = place(rg.g, W, H, 'ring', { x: lerp(S.wr.x, S.hand.x, 0.95) + a.dx * px, y: lerp(S.wr.y, S.hand.y, 0.95) + a.dy * px, w: 2.1 * px * a.wide }); l.z = 85; l.it = rg; l.thin = true; L.push(l); info.ring = { x: S.hand.x / W, y: S.hand.y / H } }
  const bag = get('bag'); if (bag) { const a = o(bag), S = p.b, l = place(bag.g, W, H, 'bag', { x: S.wr.x + (2 + a.dx) * px, y: S.wr.y + (4 + a.dy) * px, h: 34 * px * a.wide, ay: 0 }); l.z = 70; l.it = bag; L.push(l) }
  L.sort((a, b) => a.z - b.z)
  for (const l of L) if (l.part) { // 옮기다 떨어져 나온 작은 조각 지우기
    const a = plane(n); for (let i = 0; i < n; i++) a[i] = l.d[i * 4 + 3]; const k = keepBig(a, W, H, 0.012); for (let i = 0; i < n; i++) if (a[i] > 0 && k[i] < a[i]) { const q = k[i] / a[i]; for (let z = 0; z < 4; z++) l.d[i * 4 + z] *= q }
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
    for (const l of L) if (l.part === 'torso' && l !== ol) for (let i = 0; i < n; i++) if (l.d[i * 4 + 3] > 0 && (hide(i) || far(i))) for (let k = 0; k < 4; k++) l.d[i * 4 + k] = 0
    const sk = L.find((l) => l.name === 'skirt'); if (sk && ol.hem > p.hip.y + 6 * px) for (let i = 0; i < n; i++) { const y = i / W | 0; if (sk.d[i * 4 + 3] > 0 && y < hz && y > p.sh.y && !hull[i]) for (let k = 0; k < 4; k++) sk.d[i * 4 + k] = 0 } // 긴 겉옷 안의 퍼진 치마는 겉옷 안쪽에만 보임
    const mt = newTop ? null : grow(grow(m.top))
    if (!newTop) for (let i = 0; i < n; i++) if (mt[i] > 0.02 && hide(i)) { const v = mt[i] * (1 - m.arms[i]) * (1 - m.hair[i]); paint(i, [back[i * 3], back[i * 3 + 1], back[i * 3 + 2]], v); cover[i] *= 1 - v }
  }
  // 4) 차례로 얹기: 닿는 곳 그림자 → 옷 → 몸 앞쪽에 있는 팔과 머리카락
  const orig = (i, a) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(out[i * 3 + k], d[i * 4 + k] / 255, a) }
  const s1 = Math.max(1, 0.45 * px), s2 = Math.max(2, 1.5 * px)
  for (const l of L) {
    const al = plane(n); let any = 0; for (let i = 0; i < n; i++) { al[i] = l.d[i * 4 + 3]; any += al[i] } if (any < 4) continue
    const cloth = ['top', 'outer', 'dress', 'bottom', 'skirt', 'muffler'].includes(l.name), near1 = box(al, W, H, s1), far1 = blur(al, W, H, s2), dy = Math.round(0.5 * px) * W
    const wide1 = cloth ? box(box(al, W, H, 2.2 * px), W, H, 1.4 * px) : null, dy2 = Math.round(1.4 * px) * W
    const soft = box(al, W, H, 1), T = l.name === 'outer' || l.name === 'muffler' ? 0.5 : l.part === 'bottom' ? 0.3 : 0.42
    for (let i = 0; i < n; i++) { // 접촉 그림자(살 위, 옷과 옷 사이)
      const j = i - dy, a = al[i]; if (a > 0.995) continue
      const k = (1 - a) * cover[i] * (l.part === 'bottom' && !newTop && !opt.tuck ? 1 - m.top[i] : 1) * (T * 0.62 * smooth(0, 0.8, j >= 0 ? near1[j] : 0) + T * 0.5 * smooth(0, 0.7, j >= 0 ? far1[j] : 0) + (wide1 && i >= dy2 ? 0.2 * smooth(0.05, 0.75, wide1[i - dy2]) : 0)) * (l.thin ? 0.4 : 1)
      if (k > 0.002) { out[i * 3] *= 1 - k * 0.92; out[i * 3 + 1] *= 1 - k; out[i * 3 + 2] *= 1 - k * 1.02 }
    }
    let gap = null; if (FT.sep && l.part === 'torso' && l.sv) { // 팔과 몸통 사이: 소매 바로 옆 몸통을 부드럽게 어둡게, 소매 안쪽은 얇게
      const sv = plane(n), bd = plane(n); for (let i = 0; i < n; i++) { sv[i] = Math.max(l.sv[i], m.arms[i] * (1 - al[i])); bd[i] = al[i] * (1 - l.sv[i]) } const A = box(box(sv, W, H, 1.3 * px), W, H, 1.1 * px), B2 = box(box(bd, W, H, 0.8 * px), W, H, 0.6 * px), y0 = p.sh.y + 5 * px, y1 = p.sh.y + 14 * px
      gap = plane(n, 1); for (let i = 0; i < n; i++) { if (al[i] < 0.01) continue; const t = smooth(y0, y1, i / W | 0); if (t > 0) gap[i] = 1 - FT.sepK * t * ((1 - l.sv[i]) * smooth(0.02, 0.5, A[i]) + l.sv[i] * 0.55 * smooth(0.05, 0.6, B2[i])) } }
    const wb = opt.light === false || opt.backdrop ? [1, 1, 1] : p.wb ?? [1, 1, 1]
    for (let i = 0; i < n; i++) {
      const a = al[i]; if (a < 0.004) continue
      const A = l.thin ? a : Math.min(a, smooth(0.12, 0.88, soft[i]) * 1.0001 + (a > 0.99 && soft[i] > 0.97 ? 1 : 0)), rim = cloth ? 1 - 0.2 * (1 - smooth(0.35, 1, near1[i])) - 0.07 * (1 - smooth(0.5, 1, far1[i])) : 1 - 0.1 * (1 - near1[i]), q = p.expo * rim * (cloth ? lerp(1, p.shade[i], 0.6) : 1) * (gap ? gap[i] : 1)
      for (let k = 0; k < 3; k++) out[i * 3 + k] = lerp(out[i * 3 + k], clamp(l.d[i * 4 + k] / a * q * wb[k]), clamp(A))
      cover[i] = Math.max(cover[i], A); if (A > 0.5 && LAB[l.name]) lab[i] = LAB[l.name]
    }
    if (l.name === 'shoes') for (const S of [p.a, p.b]) for (let y = Math.max(0, S.an.y - 8 * px | 0); y < Math.min(H, S.an.y + 2 * px); y++) for (let x = Math.max(0, S.an.x - 6 * px | 0); x < Math.min(W, S.an.x + 6 * px); x++) { // 발목은 신발 입구 안으로 들어가 보이게
      const i = y * W + x, a = clamp(m.legs[i] + m.skin[i]) * (1 - smooth(0.75, 1.05, Math.hypot((x - S.an.x) / (4.3 * px), Math.max(0, y - S.an.y + 1.6 * px) / (2.2 * px)))) * (al[i] > 0.02 ? 1 : 0); if (a > 0.02) { orig(i, a * 0.97); for (let z = 0; z < 3; z++) out[i * 3 + z] *= 1 - 0.25 * a * smooth(S.an.y - 2.5 * px, S.an.y, y) } }
    if (l.part === 'bottom') {
      const keep = !newTop && !opt.tuck, sh = keep ? box(m.top, W, H, Math.max(1, 0.7 * px)) : null
      for (let i = 0; i < n; i++) { if (keep && al[i] > 0.02) { const j = i - dy, k = (1 - m.top[i]) * al[i] * 0.4 * smooth(0, 0.8, j >= 0 ? sh[j] : 0); if (k > 0.004) for (let z = 0; z < 3; z++) out[i * 3 + z] *= 1 - k } const a = Math.max(m.arms[i], keep ? m.top[i] : 0) * al[i]; if (a > 0.02) orig(i, a) }
    }
    if (l.part === 'torso' || l.name === 'muffler') {
      const cy = p.chin.y + 0.2 * px
      for (let i = 0; i < n; i++) { if (al[i] < 0.01) continue; const y = i / W | 0, h = m.hair[i], f = m.skin[i] * (1 - smooth(cy - 0.6 * px, cy + 0.6 * px, y - Math.abs(i % W - p.chin.x) * -0.35)); const a = clamp(Math.max(h * smooth(0.15, 0.7, h), f)); if (a > 0.01) { // 머리카락 끝에 묻은 예전 옷 색은 머리색으로
        for (let k = 0; k < 3; k++) { const c = d[i * 4 + k] / 255; out[i * 3 + k] = lerp(out[i * 3 + k], h > 0.02 && h < 0.9 && f < 0.5 ? Math.min(c, lerp(p.hairTone[k], c, smooth(0.5, 0.95, h))) : c, a) } } }
    }
  }
  const o8 = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) o8[i * 4 + k] = out[i * 3 + k] * 255 + 0.5; o8[i * 4 + 3] = 255 }
  const pick = (f, N) => { const s = plane(n); for (const l of L) if (f(l)) { const q = l.sl ?? l.d, w = l.sl ? 1 : 4; for (let i = 0; i < n; i++) s[i] = Math.max(s[i], q[i * w + w - 1]) } return s }
  return { d: o8, info, cover, lab, part: (k) => pick((l) => l.name === k), slv: [0, 1].map((k) => Math.max(0, ...covT.map((l) => l.sleeves[k] || 0))), sleeve: opt.keep ? pick((l) => l.sl) : null, head: opt.head ? pick((l) => l.name === 'hat' || l.name === 'glasses') : null, outer: opt.bare ? pick((l) => l.name === 'outer') : null }
}

export function studio(W, H, hex, p) {
  const c = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255), o = new Float32Array(W * H * 3), fy = Math.min(H * 0.97, p.heel - 3 * p.px), cx = p.hip.x
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 1 - 0.1 * ((x - W / 2) / W) ** 2 - 0.06 * (y / H) + (y > fy ? 0.03 * smooth(fy, fy + 6 * p.px, y) : 0)
    const e = Math.hypot((x - cx) / (30 * p.px), (y - p.heel + p.px) / (3.4 * p.px)), s = 1 - 0.34 * Math.exp(-e * e * 1.6)
    for (let k = 0; k < 3; k++) o[(y * W + x) * 3 + k] = clamp(c[k] * v * s)
  }
  return o
}
