// 옷에 가려 사진에 없는 팔과 다리를 그림. 보이는 살의 색·굵기·빛 방향과 원래 옷의 윤곽에 맞추고, 손목과 발목에서 진짜 살로 이어지게 함
import { box, clamp, lerp, plane, smooth } from './px.js'

// 관절 사이 위치(0 시작 ~ 0.5 가운데 관절 ~ 1 끝 ~ 1.3 손·발 안쪽)별 바깥쪽·안쪽 반너비(cm)
const ARM = [[0, 5.3, 4.9], [0.12, 5.3, 4.8], [0.3, 4.9, 4.5], [0.44, 4.2, 4.0], [0.5, 4.05, 3.9], [0.6, 4.35, 4.1], [0.72, 3.95, 3.7], [0.86, 3.15, 2.95], [0.97, 2.75, 2.6], [1.05, 2.8, 2.7], [1.3, 3.5, 3.3]]
const LEG = [[0, 9.2, 8.6], [0.2, 8.5, 8.3], [0.36, 7.3, 7.0], [0.46, 6.0, 5.7], [0.52, 5.6, 5.5], [0.58, 5.3, 5.4], [0.68, 5.6, 6.2], [0.78, 4.9, 5.3], [0.9, 3.7, 3.75], [0.97, 3.35, 3.45], [1, 3.5, 3.6], [1.05, 3.45, 3.5], [1.3, 4.2, 4.1]]
const tab = (T, t, k) => { if (t <= T[0][0]) return T[0][k]; for (let i = 1; i < T.length; i++) if (t <= T[i][0]) return lerp(T[i - 1][k], T[i][k], (t - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T.at(-1)[k] }
const N = 52 // 0~1.3 을 나눈 칸

/** 관절 셋과 끝점 → 부드럽게 이어진 가운데 선 */
function line(a, b, c, e, round) {
  const P = [], put = (p, t) => P.push({ x: p.x, y: p.y, t }), m = (u, v, t) => ({ x: lerp(u.x, v.x, t), y: lerp(u.y, v.y, t) }), bez = (p, q, r, t) => m(m(p, q, t), m(q, r, t), t)
  const s = (u, v, w, t0, t1, t2, k) => { const p = m(v, u, k), q = m(v, w, k); for (let i = 0; i <= 6; i++) { const t = i / 6; put(bez(p, v, q, t), t < 0.5 ? lerp(t1 - (t1 - t0) * k, t1, t * 2) : lerp(t1, t1 + (t2 - t1) * k, t * 2 - 1)) } }
  put(a, 0); s(a, b, c, 0, 0.5, 1, round); s(b, c, e, 0.5, 1, 1.3, 0.3); put(e, 1.3); return P
}
/** 선에서 가장 가까운 자리: [거리(부호: + 는 진행 방향의 오른쪽 손), 위치 t] */
function near(P, x, y) {
  let D = 1e18, o = 0, t = 0
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; if (l2 < 1e-6) continue; const u = clamp(((x - a.x) * dx + (y - a.y) * dy) / l2), ex = x - a.x - dx * u, ey = y - a.y - dy * u, d = ex * ex + ey * ey; if (d < D) { D = d; o = ex * -dy + ey * dx; t = lerp(a.t, b.t, u) } }
  return [Math.sqrt(D) * (o < 0 ? -1 : 1), t]
}
const med = (v) => { v.sort((a, b) => a - b); return v[v.length >> 1] }
/** 빈 칸은 이웃 값을 이어 쓰고, 가볍게 고름 */
function hold(v, soft = 2) {
  const o = v.slice(); let any = false; for (const x of o) if (x === x) any = true; if (!any) return null
  for (let i = 0; i < o.length; i++) if (o[i] !== o[i]) { let a = i - 1, b = i + 1; while (a >= 0 && v[a] !== v[a]) a--; while (b < v.length && v[b] !== v[b]) b++; o[i] = a < 0 ? v[b] : b >= v.length ? v[a] : lerp(v[a], v[b], (i - a) / (b - a)) }
  return o.map((_, i) => { let s = 0, c = 0; for (let q = -soft; q <= soft; q++) { const z = o[clamp(i + q, 0, o.length - 1)]; s += z; c++ } return s / c })
}
const noise = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295 - 0.5 }

/** 사진의 팔을 그대로 써도 되는 정도(1 그대로, 0 새로 그린 팔로). 몸통에 가려 반쪽만 보이던 구간은 통째로 새로 그려야 이음새가 없음 */
export function armTrust(p, out) {
  if (out.trust) return out.trust; const { w: W, h: H, px, m } = p, T = new Float32Array(W * H).fill(1)
  const tr = out.armsWay.map((w) => { const v = Array.from(w.seen, (x, q) => (x || q > 38 || q < 5 ? 1 : 0)), o = v.slice(); for (let q = 0; q <= N; q++) if (!v[q]) { let b = q; while (b <= N && !v[b]) b++; if (b - q < 5) for (let z = q; z < b; z++) o[z] = 1; q = b } for (let q = 0; q <= N; q++) if (o[q]) { let b = q; while (b <= N && o[b]) b++; if (b - q < 4 && b <= 38) for (let z = q; z < b; z++) o[z] = 0; q = b } let R = 2; for (const g of [1, -1]) for (let q = g > 0 ? 1 : N - 1; q > 0 && q < N; q += g) if (o[q] && !o[q - g] && q > 2 && w.seen[q] && !w.clean[q]) { o[q] = 0; R = 4 } /* 새로 그릴 구간에 붙은 머리카락 그늘도 함께 새로 그림 */ if (R > 2 && o.slice(5, 39).filter((v) => !v).length > 17) o.fill(0, 0, 39); return o.map((_, q) => { let s = 0; for (let z = -R; z <= R; z++) s += o[clamp(q + z, 0, N)]; return s / (2 * R + 1) }) })
  for (let i = 0; i < W * H; i++) if (m.arms[i] > 0.02) { const x = i % W, y = i / W | 0; let D = 1e9, r = 1; out.armsWay.forEach((w, k) => { const [d, t] = near(w.P, x, y); if (Math.abs(d) < D) { D = Math.abs(d); const f = clamp(t / 1.3 * N, 0, N - 1e-3), q = f | 0; r = lerp(tr[k][q], tr[k][q + 1], f - q) } }); if (D < 9 * px) T[i] = smooth(0.3, 0.75, r) }
  return (out.trust = T)
}

/** 팔 둘, 다리 둘의 살 그림. arms·legs: 곧은 RGBA(0~1), at: 위치 t */
export function limbs(p, B) {
  const key = [B?.chest, B?.hip].join(); if (p.bare?.key === key) return p.bare
  const { w: W, h: H, px, d, m, gray } = p, n = W * H, real = plane(n); for (let i = 0; i < n; i++) real[i] = clamp(m.arms[i] + m.legs[i] + m.skin[i])
  // 사진의 입자(잡티) 크기
  let gs = 0, gc = 0; for (let i = W + 1; i < n - W; i += 7) if (real[i] > 0.97 && real[i - 1] > 0.97 && real[i + 1] > 0.97) { gs += Math.abs(gray[i] * 2 - gray[i - 1] - gray[i + 1]); gc++ } const grain = gc > 60 ? clamp(gs / gc * 1.1, 0.004, 0.03) : 0.01
  const ka = Math.sqrt((B?.chest ?? 95) / 97), kl = Math.sqrt((B?.hip ?? 95) / 95), out = { key }
  for (const [name, T, keys, own, size] of [['arms', ARM, ['sh', 'el', 'wr', 'hand'], m.arms, ka], ['legs', LEG, ['hip', 'kn', 'an', 'toe'], m.legs, kl]]) {
    const rgba = plane(n * 4), at = plane(n, -1), isLeg = name === 'legs', ways = []
    for (const k of [0, 1]) {
      const S = k ? p.b : p.a, O = k ? p.a : p.b, sg = k ? -1 : 1 // near 의 + 쪽이 사진 왼쪽 → a 쪽에서는 바깥
      const j = keys.map((q) => ({ x: S[q].x, y: S[q].y })); if (isLeg) { j[0] = { x: lerp(p.hip.x, S.hip.x, 1.05), y: S.hip.y }; const f = { x: lerp(S.heel.x, S.toe.x, 0.45), y: Math.max(lerp(S.heel.y, S.toe.y, 0.3), S.an.y + 5 * px) }; j[3] = f } else { const L = Math.hypot(S.wr.x - S.el.x, S.wr.y - S.el.y) || 1, u = { x: (S.wr.x - S.el.x) / L, y: (S.wr.y - S.el.y) / L }; j[3] = { x: lerp(S.wr.x + u.x * 7 * px, S.hand.x, 0.5), y: lerp(S.wr.y + u.y * 7 * px, S.hand.y, 0.5) } }
      const P = line(...j, 0.22), pt = (t) => { let i = 0; while (i < P.length - 2 && t > P[i + 1].t) i++; const a = P[i], b = P[i + 1], u = (t - a.t) / Math.max(1e-6, b.t - a.t), l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), nx: -(b.y - a.y) / l, ny: (b.x - a.x) / l } }
      // 칸마다: 원래 사진의 윤곽까지 거리, 보이는 살의 폭과 색
      const wid = [[], []], col = [[], [], []], seen = [], clean = [], lx = [], off = []
      const raw = []; for (let q = 0; q <= N; q++) {
        const t = q / N * 1.3, c0 = pt(t)
        const c = { ...c0 }; { // 자세 점이 팔다리 가운데에서 벗어나 있으면, 배경까지의 거리로 가운데를 다시 잡음
          const lim = tab(T, t, 1) * size * px, u = [0, 0], edge = [false, false], own0 = (i) => p.person[i] > 0.5; for (const z of [0, 1]) { const s = z ? -1 : 1; let g2 = 0, k2 = 0; for (; k2 < lim * 2.2; k2++) { const x = Math.round(c.x + c.nx * s * k2), y = Math.round(c.y + c.ny * s * k2); if (x < 0 || y < 0 || x >= W || y >= H) break; if (!own0(y * W + x)) { if (++g2 > 1) { edge[z] = true; break } } else g2 = 0; if (isLeg && y > p.crotch.y && Math.hypot(x - O.kn.x, (y - O.kn.y) * 0.3) < Math.hypot(x - S.kn.x, (y - S.kn.y) * 0.3)) { edge[z] = k2 > lim * 0.5; break } } u[z] = Math.max(0, k2 - g2) }
          off[q] = edge[0] && edge[1] && u[0] + u[1] > lim * 0.9 && u[0] + u[1] < lim * 2.9 ? clamp((u[0] - u[1]) / 2, -lim * 0.8, lim * 0.8) : NaN }
        raw.push([c, t])
      }
      const shift = hold(off, 3) ?? new Array(N + 1).fill(0); { const g0 = off.map((_, q) => { let g = N; for (let z = 0; z <= N; z++) if (off[z] === off[z]) g = Math.min(g, Math.abs(z - q)); return g }); for (let q = 0; q <= N; q++) shift[q] *= (1 - smooth(4, 16, g0[q])) * (isLeg ? smooth(0.1, 0.35, q / N * 1.3) : smooth(0.02, 0.2, q / N * 1.3)) }
      for (let q = 0; q <= N; q++) {
        const [c1, t] = raw[q], c = { ...c1, x: c1.x + c1.nx * shift[q], y: c1.y + c1.ny * shift[q] }, e = [NaN, NaN], r = [0, 0]; let skin = 0, all = 0, hc = 0; const v = [[], [], []], left = [], right = []
        for (const z of [0, 1]) { const s = z ? -1 : 1, lim = tab(T, t, z ? 2 : 1) * size * px; let gap = 0
          for (let u = 0; u < lim * 1.6; u++) { const x = Math.round(c.x + c.nx * s * sg * u), y = Math.round(c.y + c.ny * s * sg * u); if (x < 0 || y < 0 || x >= W || y >= H) { e[z] = NaN; break } const i = y * W + x; if (p.person[i] < 0.5) { if (++gap > 1) { e[z] = u - 1; break } } else gap = 0
            if (isLeg && Math.hypot(x - O.kn.x, y - O.kn.y) < Math.hypot(x - S.kn.x, y - S.kn.y) && y > p.crotch.y) break
            if (real[i] > 0.9) { r[z] = u; if (u < lim * 0.75) { skin++; for (let b = 0; b < 3; b++) v[b].push(d[i * 4 + b] / 255); (s * sg > 0 ? left : right).push(gray[i]) } } if (u < lim * 1.1 && m.hair[i] > 0.4) hc++; if (u < lim * 0.75 && m.hair[i] < 0.4) all++ } }
        seen[q] = all && skin > all * 0.72 ? 1 : 0
        for (const z of [0, 1]) { const base = tab(T, t, z + 1) * size * px, f = e[z] / base; wid[z][q] = seen[q] && r[z] > base * 0.5 ? clamp(Math.max(r[z], e[z] === e[z] ? e[z] : 0) / base, 0.66, 1.5) : f === f && f < 1.22 ? clamp(f, 0.68, 1.22) : NaN }
        clean[q] = seen[q] && (isLeg || hc < 0.8 * px) ? 1 : 0 // 머리카락이 드리운 자리는 그늘져 있어 살빛의 기준으로 쓰지 않음
        for (let b = 0; b < 3; b++) col[b][q] = clean[q] ? med(v[b]) : NaN; if (seen[q] && left.length > 3 && right.length > 3) lx.push((med(left) - med(right)) / Math.max(0.1, (med(left) + med(right)) / 2))
      }
      if (isLeg) for (let q = 0; q <= N; q++) if (q / N * 1.3 > 1.04) { if (!seen[q]) wid[0][q] = wid[1][q] = NaN; for (let b = 0; b < 3; b++) col[b][q] = NaN } // 신발과 발등은 굵기·색의 기준이 아님
      if (!isLeg) { const hue = (v) => { const s = v[0] + v[1] + v[2] + 0.12; return [(v[0] - v[1]) / s, (v[1] - v[2]) / s] }, e = hue(p.tone), no = []; for (let q = 0; q <= N; q++) { const v = [0, 1, 2].map((z) => col[z][q]); if (!v.every((c) => c === c)) continue; const c = hue(v); if (c[0] - e[0] > 0.13 || e[0] - c[0] > 0.1 || Math.abs(c[1] - e[1]) > 0.12) no.push(q) } if (no.length < N * 0.22) for (const q of no) { seen[q] = clean[q] = 0; for (let z = 0; z < 3; z++) col[z][q] = NaN } } // 장갑이나 안감처럼 살빛이 아닌 줄은 기준에서 뺌
      const fix = wid.map((v) => { const h = hold(v); if (!h) return new Array(N + 1).fill(1); let c = 0; for (const x of v) if (x === x) c++; return h.map((x, q) => { let g = N; for (let z = 0; z <= N; z++) if (v[z] === v[z]) g = Math.min(g, Math.abs(z - q)); return lerp(1, x, 1 - smooth(3, 14, g)) }) })
      const cl = col.map((v) => hold(v, 3)), tone = p.tone
      const P2 = raw.map(([c, t], q) => ({ x: c.x + c.nx * shift[q], y: c.y + c.ny * shift[q], t })); ways.push({ S, O, k, sg, P: P2, fix, cl, seen, clean, lx, box: [Math.min(...j.map((q) => q.x)) - 13 * px, Math.min(...j.map((q) => q.y)) - 8 * px, Math.max(...j.map((q) => q.x)) + 13 * px, Math.max(...j.map((q) => q.y)) + 8 * px], tone })
    }
    // 빛 방향: 팔다리에 보이는 살의 좌우 밝기 차이, 없으면 얼굴
    const L0 = [...ways[0].lx, ...ways[1].lx]; let lx = L0.length > 3 ? med(L0) : p.faceL ?? 0.06; lx = clamp(lx, -0.3, 0.3)
    const any = [0, 1, 2].map((b) => { const v = ways.flatMap((w) => (w.cl[b] ? w.cl[b] : [])); return v.length ? med(v) : NaN })
    if (!isLeg) { // 손만 보고 짐작한 살빛이 얼굴과 색조가 다르면(그늘, 햇볕에 붉은 손) 얼굴 쪽으로 당김. 밝기는 그대로
      const sum = p.tone[0] + p.tone[1] + p.tone[2], rt = p.tone.map((v) => v / sum), pull = (get, set) => { const v = [0, 1, 2].map(get), s = v[0] + v[1] + v[2]; if (!(s > 0)) return; const d = Math.max(...v.map((c, z) => Math.abs(c / s - rt[z]))), k = d > 0.022 ? 1 - 0.022 / d : 0; if (k > 0) v.forEach((c, z) => set(z, lerp(c, rt[z] * s, k * 0.8 * few))) }, few = 1 - smooth(0.14, 0.34, ways.reduce((a, w) => a + w.seen.reduce((x, y) => x + y, 0), 0) / (2 * N + 2))
      pull((z) => any[z], (z, v) => (any[z] = v)); for (const w of ways) if (w.cl[0]) { w.cl = w.cl.map((v) => v.slice()); for (let q = 0; q <= N; q++) { let g = 99; for (let z = 0; z <= N; z++) if (w.seen[z]) g = Math.min(g, Math.abs(z - q)); if (g > 3) pull((z) => w.cl[z][q], (z, v) => (w.cl[z][q] = lerp(w.cl[z][q], v, smooth(3, 12, g)))) } } }
    // 보이는 살의 단면 색(왼쪽 가장자리 → 오른쪽 가장자리): 가까운 자리에서는 이 색을 그대로 이어 써서 명암이 끊기지 않게 함
    const NP = 13, prof = ways.map((w) => { const s = Array.from({ length: N + 1 }, () => new Float32Array(NP * 4)); for (let y = Math.max(0, w.box[1] | 0); y < Math.min(H, w.box[3]); y++) for (let x = Math.max(0, w.box[0] | 0); x < Math.min(W, w.box[2]); x++) { const i = y * W + x; if (real[i] < 0.95 || m.hair[i] > 0.05) continue; const [o, t] = near(w.P, x, y), q = Math.round(t / 1.3 * N), side = o * w.sg >= 0 ? 0 : 1; if (q < 0 || q > N || !w.clean[q]) continue; const h = tab(T, t, side + 1) * size * px * w.fix[side][q], u = Math.abs(o) / h * (o >= 0 ? -1 : 1); if (Math.abs(u) > 1) continue; const b = Math.round((u + 1) / 2 * (NP - 1)) * 4, g = s[q]; for (let z = 0; z < 3; z++) g[b + z] += d[i * 4 + z] / 255; g[b + 3]++ }
      const ok = (q) => q >= 0 && q <= N && w.clean[q], pure = (q) => ok(q) && (ok(q - 1) || q === 0) && (ok(q + 1) || q === N) && (ok(q - 2) || ok(q + 2)), src = new Int16Array(N + 1).fill(-1), ds = new Float32Array(N + 1).fill(99), use = Array.from({ length: N + 1 }, (_, q) => q).filter(pure), one = (q) => { const o = new Float32Array(NP * 3), c = new Float32Array(NP); for (let e = -2; e <= 2; e++) { const g = ok(q + e) ? s[q + e] : null; if (g) for (let b = 0; b < NP; b++) { c[b] += g[b * 4 + 3]; for (let z = 0; z < 3; z++) o[b * 3 + z] += g[b * 4 + z] } } let n0 = 0; for (let b = 0; b < NP; b++) if (c[b] > 2) n0++; if (n0 < NP * 0.6) return null; for (let b = 0; b < NP; b++) if (c[b] > 2) for (let z = 0; z < 3; z++) o[b * 3 + z] /= c[b]; for (let b = 0; b < NP; b++) if (c[b] <= 2) { let e = 1; while (e < NP && !(c[b - e] > 2) && !(c[b + e] > 2)) e++; const j = c[b - e] > 2 ? b - e : b + e; for (let z = 0; z < 3; z++) o[b * 3 + z] = o[j * 3 + z] } return o }
      const P1 = {}; for (const q of use) P1[q] = one(q); for (let q = 0; q <= N; q++) for (const z of use) if (P1[z] && Math.abs(z - q) < ds[q]) { ds[q] = Math.abs(z - q); src[q] = z } return { P1, src, ds } })
    for (const [wi, w] of ways.entries()) {
      const { S, O, k, sg, P, fix, cl } = w, pf = prof[wi], far = new Float32Array(N + 1).fill(99); for (let q = 0; q <= N; q++) for (let z = 0; z <= N; z++) if (w.clean[z]) far[q] = Math.min(far[q], Math.abs(q - z))
      for (let y = Math.max(0, w.box[1] | 0); y < Math.min(H, w.box[3]); y++) for (let x = Math.max(0, w.box[0] | 0); x < Math.min(W, w.box[2]); x++) {
        const [o, t] = near(P, x, y), side = o * sg >= 0 ? 0 : 1, f = clamp(t / 1.3 * N, 0, N - 1e-3), q = f | 0, u = f - q, h = tab(T, t, side + 1) * size * px * lerp(fix[side][q], fix[side][q + 1], u), a = 1 - smooth(h - 0.9, h + 0.9, Math.abs(o)); if (a < 0.004) continue
        if (isLeg && y > p.crotch.y && Math.hypot(x - O.kn.x, (y - O.kn.y) * 0.3) < Math.hypot(x - S.kn.x, (y - S.kn.y) * 0.3) && Math.abs(near(ways[1 - k].P, x, y)[0]) < Math.abs(o)) continue
        const i = y * W + x; if (a <= rgba[i * 4 + 3]) continue
        const nx = clamp(Math.abs(o) / h) * (o >= 0 ? -1 : 1) // 사진 왼쪽이 -
        let s = 1.035 - 0.2 * nx * nx - 0.13 * Math.abs(nx) ** 7 - lx * 0.55 * nx * (1 - 0.3 * nx * nx)
        const g = (c, r, z, e) => Math.exp(-(((t - c) / r) ** 2) - (((nx - z) / e) ** 2)), inn = k ? -1 : 1
        if (isLeg) s += 0.045 * g(0.495, 0.03, 0, 0.42) - 0.05 * g(0.548, 0.016, 0, 0.5) - 0.035 * (g(0.495, 0.045, 0.72, 0.16) + g(0.495, 0.045, -0.72, 0.16)) + 0.03 * g(0.75, 0.16, 0.12 * inn, 0.2) - 0.03 * g(0.72, 0.12, -0.42 * inn, 0.2) + 0.05 * (g(0.985, 0.012, 0.7, 0.2) + g(0.995, 0.012, -0.7, 0.2)) - 0.07 * (g(1.015, 0.012, 0.66, 0.24) + g(1.022, 0.012, -0.66, 0.24)) - 0.04 * g(0.93, 0.05, 0.5, 0.14) - 0.04 * g(0.93, 0.05, -0.5, 0.14)
        else s += 0.025 * g(0.3, 0.1, -0.15 * inn, 0.35) - 0.04 * g(0.5, 0.025, 0.25 * inn, 0.4) + 0.02 * g(0.64, 0.08, -0.2 * inn, 0.35) - 0.03 * g(0.95, 0.03, 0.1, 0.12) - 0.03 * g(0.95, 0.03, -0.35, 0.12)
        s += grain * (noise(x, y) + 0.6 * noise(x >> 1, y >> 1) + 0.5 * noise((x + y * 3) >> 3, y >> 3))
        const lk = 1 - smooth(6, 26, lerp(far[q], far[Math.min(N, q + 1)], u))
        for (let b = 0; b < 3; b++) { const base = any[b] === any[b] ? lerp(p.tone[b], any[b], 0.75) : p.tone[b] * (isLeg ? 0.985 : 1), c = cl[b] ? lerp(base, lerp(cl[b][q], cl[b][q + 1], u), lk) : base; let v = c * Math.max(0.3, s) ** [0.86, 1.08, 1.22][b]; if (pf.src[q] >= 0) { const w1 = 1 - smooth(isLeg ? 4 : 5, isLeg ? 15 : 17, lerp(pf.ds[q], pf.ds[Math.min(N, q + 1)], u)); if (w1 > 0) { const e = clamp((nx + 1) / 2 * (NP - 1), 0, NP - 1.001), e0 = e | 0, g1 = pf.P1[pf.src[q]], g2 = pf.P1[pf.src[Math.min(N, q + 1)]] ?? g1, at1 = (g) => lerp(g[e0 * 3 + b], g[e0 * 3 + 3 + b], e - e0); const pv = lerp(at1(g1), at1(g2), u), off = smooth(0.1, 0.28, Math.abs(pv - v) / Math.max(0.08, v)); v = lerp(v, pv * (1 + grain * (noise(x, y) + 0.6 * noise(x >> 1, y >> 1)) * 1.6), w1 * lerp(1, 1 - smooth(1, 7, lerp(pf.ds[q], pf.ds[Math.min(N, q + 1)], u)), off)) } } rgba[i * 4 + b] = clamp(v) }
        rgba[i * 4 + 3] = a; at[i] = t + k * 4 // 정수부로 어느 쪽인지 구분
      }
    }
    if (!isLeg) for (const w of ways) { const { S, k, sg, P } = w, a = P.find((q) => q.t >= 0.86) ?? P.at(-2), b = P.find((q) => q.t >= 0.999) ?? P.at(-1), L = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / L, dy = (b.y - a.y) / L, W0 = { x: b.x, y: b.y }; let c = 0
      for (let q = 2; q < 13; q += 0.5) for (let v = -4; v <= 4; v += 0.5) { const x = Math.round(S.wr.x + (dx * q - dy * v) * px), y = Math.round(S.wr.y + (dy * q + dx * v) * px); if (x >= 0 && y >= 0 && x < W && y < H && m.arms[y * W + x] > 0.6) c++ } w.hid = c < 105; if (!w.hid) continue
      const wa = [0, 0, 0]; let wc = 0; for (let q = -5; q <= -1; q += 0.5) for (let v = -1.4; v <= 1.4; v += 0.35) { const x = Math.round(b.x + (dx * q - dy * v) * px), y = Math.round(b.y + (dy * q + dx * v) * px), i = y * W + x; if (x < 0 || y < 0 || x >= W || y >= H || rgba[i * 4 + 3] < 0.9) continue; wc++; for (let z = 0; z < 3; z++) wa[z] += rgba[i * 4 + z] } const lw = (wa[0] + wa[1] + wa[2]) / Math.max(1, wc), lt = p.tone[0] + p.tone[1] + p.tone[2], col = wc > 12 && lw > lt * 0.5 ? (() => { const k2 = clamp(lt * 0.9 / lw, 1, 1.3); return wa.map((v, z) => lerp(v / wc * k2, p.tone[z] * lw * k2 / lt, 0.55)) })() : [0, 1, 2].map((z) => { const f = w.cl[z] ? w.cl[z][Math.round(0.95 / 1.3 * N)] : NaN; return f === f && c > 30 ? lerp(p.tone[z], f, 0.6) : p.tone[z] }), sc = ka * lerp(tab(ARM, 1, 1), tab(ARM, 1, 1) * w.fix[0][Math.round(N / 1.3)], 0.5) / 2.62, lx2 = lx
      if (wc > 12) { const rt = col.map((v, z) => v / Math.max(0.02, wa[z] / wc)); for (let i = 0; i < n; i++) { const A = at[i]; if (A < 0 || (A >= 4 ? 1 : 0) !== k) continue; const q = smooth(0.55, 0.95, A % 4); if (q > 0) for (let z = 0; z < 3; z++) rgba[i * 4 + z] = clamp(rgba[i * 4 + z] * lerp(1, rt[z], q)) } } // 그늘진 손목만 어둡게 남아 손과 층지지 않게
      for (let y = Math.max(0, Math.floor(W0.y - 20 * px)); y < Math.min(H, W0.y + 20 * px); y++) for (let x = Math.max(0, Math.floor(W0.x - 20 * px)); x < Math.min(W, W0.x + 20 * px); x++) {
        const X = (x - W0.x) / px / sc, Y = (y - W0.y) / px / sc, u = X * dx + Y * dy, v = (-X * dy + Y * dx) * (k ? -1 : 1); if (u < -1.5 || u > 18) continue // u: 손끝 쪽, v: 새끼손가락 쪽이 +
        const hand = handShape(u, v); if (hand[0] < 0.01) continue; const i = y * W + x, nx = clamp(v / 3.4, -1, 1) * (k ? -1 : 1) * (dy >= 0 ? -1 : 1), s = hand[1] * (1 - lx2 * 0.4 * nx) + grain * (noise(x, y) + 0.6 * noise(x >> 1, y >> 1)), A = hand[0]; if (u < 1.5 && rgba[i * 4 + 3] > 0.5 && A < 1) continue
        const a0 = rgba[i * 4 + 3], f = u < 2.5 ? smooth(-0.5, 2.5, u) * A : A, z1 = Math.max(a0, A); for (let z = 0; z < 3; z++) { const q = clamp(col[z] * Math.max(0.3, s) ** [0.86, 1.08, 1.22][z]); rgba[i * 4 + z] = a0 > 0.01 ? lerp(rgba[i * 4 + z], q, f) : q } if (u > 5) rgba[i * 4 + 3] = A; else rgba[i * 4 + 3] = z1; at[i] = 1.25 + k * 4 } }
    out[name] = rgba; out[name + 'At'] = at; out[name + 'Way'] = ways
  }
  return (p.bare = out)
}
export const sideOf = (v) => (v >= 4 ? 1 : 0), posOf = (v) => (v >= 4 ? v - 4 : v)

const capD = (ax, ay, bx, by, x, y) => { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); return [Math.hypot(x - ax - dx * t, y - ay - dy * t), t, Math.abs((x - ax) * dy - (y - ay) * dx) / (Math.hypot(dx, dy) || 1)] }
// 손등이 보이는 늘어뜨린 손(cm). 손가락마다 마디 셋, 살짝 굽힘: [뿌리 u, v, 길이 셋, 굵기, 벌어진 각]
const FING = [[7.6, -2.35, [3.6, 2.3, 1.9], 0.86, -0.05], [8.1, -0.75, [4.0, 2.6, 2.0], 0.88, -0.01], [7.9, 0.85, [3.7, 2.4, 1.9], 0.84, 0.03], [7.2, 2.3, [2.9, 1.9, 1.7], 0.74, 0.08]], THUMB = [[2.2, -2.0, 4.9, -3.75, 1.35, 1.12], [4.9, -3.75, 7.5, -4.15, 1.1, 0.98], [7.5, -4.15, 9.7, -3.9, 0.98, 0.78]]
/** [보이는 정도, 밝기] */
export function handShape(u, v) {
  let a = 0, s = 1; const hw = u < 1.5 ? lerp(2.5, 2.75, smooth(-1, 1.5, u)) : lerp(2.75, 3.35, smooth(1.5, 7, u)), palm = (1 - smooth(hw - 0.2, hw + 0.15, Math.abs(v + 0.05))) * (1 - smooth(8.2, 9, u)); if (palm > 0) { a = palm; s = 1.03 - 0.17 * (v / hw) ** 2 - 0.03 * smooth(4, 8, u); for (const f of FING) s += 0.025 * Math.exp(-(((u - f[0]) / 0.7) ** 2) - (((v - f[1]) / 0.55) ** 2)) }
  for (const [t0, t1, t2, t3, r0, r1] of THUMB) { const [d, t, q] = capD(t0, t1, t2, t3, u, v), r = lerp(r0, r1, t), b = 1 - smooth(r - 0.18, r + 0.12, d); if (b > 0.01) { const z = 1.02 - 0.17 * Math.min(1, q / r) ** 2 - (u > 4.4 && v > -3.4 ? 0.1 * smooth(r * 0.4, r, d) : 0); if (b > a || v < -2.6) { s = lerp(s, z, b * smooth(2, 5, u)); a = Math.max(a, b) } } }
  for (const [fu, fv, len, r, ang] of FING) { let x = fu, y = fv, g = ang, L = len.length; for (let k = 0; k < L; k++) { const nx = x + Math.cos(g) * len[k], ny = y + Math.sin(g) * len[k], [d, t, q] = capD(x, y, nx, ny, u, v), rr = r * (1 - 0.07 * (k + t)), b = 1 - smooth(rr - 0.14, rr + 0.1, d); if (b > 0.01 && (u > 8 || b > a)) { const z = 1.0 - 0.17 * Math.min(1, q / rr) ** 2 - 0.025 * (k + t) - 0.035 * Math.exp(-(((t - 0.03) / 0.09) ** 2)) * (k ? 1 : 0) * (k === 2 || L < 3 ? 0.6 : 1) + (k === L - 1 && t > 0.45 && q < rr * 0.62 && d < rr * 0.7 ? 0.05 : 0); s = a > 0.5 && u > 8 ? Math.min(lerp(s, z, b), s + 0.2) : z; if (b >= a) s = z; a = Math.max(a, b) } x = nx; y = ny; g += 0.02 * (fv < 0 ? 1 : -1) } }
  if (u > 7.8) for (const q of [-1.55, 0.05, 1.6]) s *= 1 - 0.22 * smooth(8.2, 9.6, u) * Math.exp(-(((v - q - (q > 1 ? 0.08 * (u - 8) : 0)) / 0.17) ** 2)) * (u < 16 ? 1 : 0.4)
  return [clamp(a), s]
}
