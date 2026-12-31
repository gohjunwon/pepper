// 움직이는 포즈: 옷 입은 모습을 입체로 부풀린 뒤 뼈대로 움직임. 모든 계산은 이 기기 안에서 함
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a || 1e-6)); return t * t * (3 - 2 * t) }, D = Math.PI / 180
const V = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], k: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], x: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(...a), n: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, mix: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] }
// 3×3 회전(줄 순서). x 오른쪽, y 아래, z 보는 사람 쪽
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], mm = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6]); return o }, mv = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]]
const Ry = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c] }, Rz = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1] }, Rx = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c] }
/** 방향 u를 v로 돌리는 가장 짧은 회전 */
const swing = (u, v) => { u = V.n(u); v = V.n(v); const c = V.dot(u, v), a = V.x(u, v), s = V.len(a); if (s < 1e-6) return I3; const [x, y, z] = V.k(a, 1 / s), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c] }
/** 뼈 하나의 움직임: p' = R(p - j) + q */
const bone = (R, j, q) => ({ R, t: V.sub(q, mv(R, j)) }), on = (b, p) => V.add(mv(b.R, p), b.t), after = (b, R, j) => { const q = on(b, j); return bone(mm(b.R, R), j, q) }
const BN = ['pelvis', 'chest', 'head', 'uaA', 'faA', 'uaB', 'faB', 'thA', 'shA', 'ftA', 'thB', 'shB', 'ftB', 'cloth', 'hair', 'handA', 'handB', 'bag'], B = Object.fromEntries(BN.map((k, i) => [k, i]))

export const POSES = [['turn', '뒤돌아보기'], ['weight', '짝다리'], ['waist', '허리에 손'], ['walk', '걸어 나오기'], ['pocket', '주머니에 손']]
const ZERO = { x: 0, y: 0, yaw: 0, pr: 0, py: 0, pp: 0, cy: 0, cr: 0, cp: 0, hy: 0, hr: 0, hp: 0, ax: 0, az: 0, al: 0, aw: 0, at: 0, ah: 0, bx: 0, bz: 0, bl: 0, bw: 0, bt: 0, bh: 0, ha: 0, hb: 0, pa: 0, pb: 0, sa: 0, sb: 0, oa: 0, ob: 0, sc: 0 }
// 값의 뜻: x y 골반 이동(cm), yaw 몸 방향, p* 골반, c* 가슴, h* 머리(도), a* b* 두 발(x z 이동, l 들기, w 방향, t 발끝 벌림, h 뒤꿈치), ha hb 손을 허리로, pa pb 손을 주머니로, sa sb 팔 흔들기, oa ob 팔 벌리기
const K = {
  turn: (s) => ({ hold: 2.2, keys: [
    [0, {}],
    [0.35, { hy: 22 * s, cy: 8 * s, x: -1.2 * s, oa: 4, ob: 4 }],
    [0.95, { yaw: 78 * s, aw: 96 * s, bw: 40 * s, al: s > 0 ? 0 : 5, bl: s > 0 ? 5 : 0, hy: 30 * s, cy: 6 * s, oa: 8, ob: 8, sa: 10, sb: -10, x: 1 * s }],
    [1.5, { yaw: 146 * s, aw: 152 * s, bw: 140 * s, al: s > 0 ? 4 : 0, bl: s > 0 ? 0 : 4, hy: 4 * s, cy: 0, oa: 6, ob: 6, sa: -6, sb: 6 }],
    [2.25, { yaw: 148 * s, aw: 154 * s, bw: 142 * s, bh: 14, pr: 4 * s, x: 2.2 * s, cr: -3 * s, cy: -24 * s, hy: -86 * s, hr: 5 * s, hp: 2, oa: 5, ob: 5 }]],
    back: [[0.55, { yaw: 110 * s, aw: 96 * s, bw: 126 * s, al: 4, hy: -58 * s, cy: -14 * s, oa: 7, ob: 7 }], [1.05, { yaw: 42 * s, aw: 14 * s, bw: 58 * s, bl: 5, hy: -26 * s, cy: -6 * s, oa: 7, ob: 7, sa: 8, sb: -8 }], [1.65, {}]] }),
  weight: (s) => ({ hold: 1.9, keys: [
    [0, {}], [0.4, { x: -2.2 * s, pr: -2 * s, hr: -2 * s, oa: 3, ob: 3 }],
    [1.25, { x: 4.6 * s, y: 0.4, pr: 7.5 * s, cr: -10 * s, cy: -7 * s, py: 5 * s, hr: 7 * s, hy: 6 * s, hp: 2, ...(s > 0 ? { ax: -5, az: 11, at: -16, ah: 3, oa: 7, ob: 3 } : { bx: 5, bz: 11, bt: 16, bh: 3, ob: 7, oa: 3 }) }],
    [1.75, { x: 4.2 * s, y: 0.4, pr: 7 * s, cr: -9 * s, cy: -4 * s, py: 5 * s, hr: 4 * s, hy: -10 * s, hp: 1, ...(s > 0 ? { ax: -5, az: 11, at: -16, ah: 3, oa: 7, ob: 3 } : { bx: 5, bz: 11, bt: 16, bh: 3, ob: 7, oa: 3 }) }]],
    back: [[0.9, {}]] }),
  waist: (s) => ({ hold: 1.9, keys: [
    [0, {}], [0.4, { y: 0.8, cp: 3, hp: 5, ax: -1, bx: 1, oa: 6, ob: 6 }],
    [1.15, { ax: -4, bx: 4, at: -10, bt: 10, x: 2.4 * s, pr: 4 * s, cr: -5 * s, cy: 9 * s, hy: -8 * s, hr: -4 * s, hp: -3, cp: -3, ha: 1, hb: 1 }],
    [1.8, { ax: -4, bx: 4, at: -10, bt: 10, x: 2.8 * s, pr: 5 * s, cr: -6 * s, cy: 14 * s, hy: -16 * s, hr: -2 * s, hp: -1, cp: -3, ha: 1, hb: 1 }]],
    back: [[0.95, {}]] }),
  walk: (s) => ({ hold: 1.6, walk: 4, keys: [
    [0, {}], [2.45, { sc: 1 }],
    [2.95, { sc: 1, x: 3.4 * s, pr: 6 * s, cr: -8 * s, cy: -8 * s, py: 6 * s, hy: 4 * s, hr: 4 * s, hp: -1, oa: 4, ob: 4, ...(s > 0 ? { ax: 3, az: 14, at: -10, ah: 2 } : { bx: -3, bz: 14, bt: 10, bh: 2 }) }]],
    back: [[1.1, {}]] }),
  pocket: (s) => ({ hold: 2, keys: [
    [0, {}], [0.35, { x: -1 * s, hy: -6 * s, oa: 5, ob: 5 }],
    [1.2, { yaw: -34 * s, aw: -30 * s, bw: -38 * s, x: 1.5 * s, pr: 3 * s, cr: -4 * s, pa: 1, pb: 1, hy: 12 * s, hp: 4, ...(s > 0 ? { al: 0, bl: 0, bz: 7, bt: 6 } : { az: 7, at: -6 }) }],
    [1.95, { yaw: -36 * s, aw: -30 * s, bw: -38 * s, x: 2.4 * s, pr: 5 * s, cr: -6 * s, cp: -4, pa: 1, pb: 1, hy: 30 * s, hr: 4 * s, hp: 3, ...(s > 0 ? { bz: 7, bt: 6, bh: 4 } : { az: 7, at: -6, ah: 4 }) }]],
    back: [[1.1, {}]] }),
}
const LEAD = { hy: -0.1, hr: -0.08, hp: -0.08, cy: 0.05, cr: 0.05, ha: 0.08, hb: 0.14, pa: 0.05, pb: 0.12, sa: 0.12, sb: 0.12, oa: 0.06, ob: 0.06 } // 머리가 먼저, 팔은 조금 늦게
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10)
function sample(keys, t, k) { t -= LEAD[k] ?? 0; let i = 0; while (i < keys.length - 1 && t >= keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1]; const va = a[1][k] ?? 0; if (!b) return va; const vb = b[1][k] ?? 0; return lerp(va, vb, ease(cl((t - a[0]) / (b[0] - a[0])))) }

/** 층마다 앞뒤가 이어진 입체 그물을 만듦 */
function build(r) {
  const { w: W, h: H, px: cm, J } = r, at = (t) => (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : t[((y | 0) * W + (x | 0)) * 4 + 3]), out = {}, st = Math.max(4, W / 118)
  const body = at(r.tex.body), sy = J.sh.y, hy = J.hip.y, cr = J.crotch.y, T = hy - sy, one = r.one > cr + 5 * cm ? r.one : 0
  const legX = (S, y) => { const p = [[S.hip.y, S.hip.x], [S.kn.y, S.kn.x], [S.an.y, S.an.x], [H, S.an.x]]; if (y <= p[0][0]) return p[0][1]; for (let i = 0; i < 3; i++) if (y <= p[i + 1][0]) return lerp(p[i][1], p[i + 1][1], (y - p[i][0]) / Math.max(1, p[i + 1][0] - p[i][0])); return S.an.x }
  const soft = (v, R) => { const o = new Float32Array(v.length); for (let i = 0; i < v.length; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - R); j <= Math.min(v.length - 1, i + R); j++) if (v[j] === v[j]) { s += v[j]; c++ } o[i] = c ? s / c : NaN } return o }
  const hold = (v) => { let q = NaN; for (let y = 0; y < v.length; y++) { if (v[y] !== v[y]) v[y] = q; else q = v[y] } q = NaN; for (let y = v.length - 1; y >= 0; y--) { if (v[y] !== v[y]) v[y] = q; else q = v[y] } return v }
  const rowOf = (al, y, x0, x1) => { let a = -1, b = -1; for (let x = Math.max(0, Math.ceil(x0)); x <= Math.min(W - 1, x1); x++) if (al(x, y) > 127) { if (a < 0) a = x; b = x } return a < 0 ? [NaN, NaN] : [a, b + 1] }
  const span = (al, x0 = () => 0, x1 = () => W, R = 1) => { const a = new Float32Array(H), b = new Float32Array(H); let y0 = -1, y1 = -1; for (let y = 0; y < H; y++) { [a[y], b[y]] = rowOf(al, y, x0(y), x1(y)); if (a[y] === a[y]) { if (y0 < 0) y0 = y; y1 = y } } return { a: hold(soft(a, R)), b: hold(soft(b, R)), sa: hold(soft(a, 6)), sb: hold(soft(b, 6)), y0, y1 } }
  const curve = (P, y) => { if (y <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (y <= P[i][0]) return lerp(P[i - 1][1], P[i][1], (y - P[i - 1][0]) / (P[i][0] - P[i - 1][0])); return P.at(-1)[1] }, Y = (y) => cl(Math.round(y), 0, H - 1)
  const ratio = [[sy - 9 * cm, 0.95], [sy - 5 * cm, 0.62], [sy + 1 * cm, 0.42], [sy + T * 0.3, 0.6], [sy + T * 0.68, 0.66], [hy, 0.7], [hy + 40 * cm, 0.74]], maxD = [[sy - 6 * cm, 6.5], [sy + 2 * cm, 8.5], [sy + T * 0.3, 11.5], [hy, 12.5], [hy + 50 * cm, 16]]
  const top4 = (o) => { const e = Object.entries(o).filter((x) => x[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4); let s = 0; for (const x of e) s += x[1]; while (e.length < 4) e.push(['pelvis', 0]); return [e.map((x) => B[x[0]]), e.map((x) => x[1] / (s || 1))] }
  /** 고리(가로 단면)를 쌓아 앞뒤가 닫힌 통을 만듦. ring(j) → {P(θ,면) → [x,y,z,u,v]} */
  const tube = (n, N, pos, wt, hand) => {
    const P = [], U = [], F = [], Ix = [], Wt = [], E = [], T3 = [], id = (j, i, s) => (j * (N + 1) + i) * 2 + (s < 0 ? 1 : 0)
    for (let j = 0; j < n; j++) for (let i = 0; i <= N; i++) { const th = (i / N - 0.5) * Math.PI; for (const s of [1, -1]) { const [x, y, z, u, v] = pos(j, th, s); P.push(x, y, z); U.push(u / W, v / H); F.push(s > 0 ? 0 : 1); const [a, b] = wt(x, y, j); Ix.push(...a); Wt.push(...b); E.push(hand ? hand(j) : 0) } }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < N; i++) { const q = (s) => [id(j, i, s), id(j, i + 1, s), id(j + 1, i, s), id(j + 1, i + 1, s)]; let [a, b, c, d] = q(1); T3.push(a, b, c, b, d, c); [a, b, c, d] = q(-1); T3.push(a, c, b, b, c, d) }
    const NV = new Float32Array(P.length); for (let t = 0; t < T3.length; t += 3) { const [a, b, c] = [T3[t] * 3, T3[t + 1] * 3, T3[t + 2] * 3], p = (q) => [P[q], P[q + 1], P[q + 2]], nn = V.x(V.sub(p(b), p(a)), V.sub(p(c), p(a))); for (const q of [a, b, c]) for (let k = 0; k < 3; k++) NV[q + k] += nn[k] }
    for (let j = 0; j < n; j++) for (const i of [0, N]) { const a = id(j, i, 1) * 3, b = a + 3; for (let k = 0; k < 3; k++) NV[a + k] = NV[b + k] = NV[a + k] + NV[b + k] } // 앞뒤가 만나는 옆선
    for (let q = 0; q < NV.length; q += 3) { const v = V.n([NV[q], NV[q + 1], NV[q + 2]]); NV[q] = v[0]; NV[q + 1] = v[1]; NV[q + 2] = v[2] }
    return { P: new Float32Array(P), N: NV, U: new Float32Array(U), F: new Float32Array(F), I: new Float32Array(Ix), W: new Float32Array(Wt), T: new Uint32Array(T3), E: new Float32Array(E) }
  }
  const rows = (S, y0, y1, z, wt, o = {}) => { const n = Math.max(2, Math.ceil((y1 - y0) / st) + 1), ys = Array.from({ length: n }, (_, j) => lerp(y0, y1, j / (n - 1))); return tube(n, o.N ?? 26, (j, th, s) => { const y = ys[j], q = Y(o.minY ? Math.max(y, o.minY) : y), a = S.a[q], b = S.b[q], c = (a + b) / 2, h = Math.max(0.5, (b - a) / 2), u = Math.sin(th), e = Math.cos(th), ins = Math.max(0.5, h - Math.min(o.ins ?? 1.6, h * 0.2)); return [c + h * u, y, z(c + h * u, y, u, e, s, S, q), c + ins * u, o.minY ? Math.max(y, o.minY) : y] }, (x, y, j) => wt(x, y), null) }
  const torso = (x, y, u, e, s, S, q) => { const h = Math.max(1, (S.sb[q] - S.sa[q]) / 2); return s * Math.min(h * curve(ratio, y), curve(maxD, y) * cm) * e }
  // ── 두 다리의 경계 ──
  let M = new Float32Array(H); const gp = new Float32Array(H).fill(NaN); for (let y = 0; y < H; y++) { const m0 = (legX(J.a, y) + legX(J.b, y)) / 2; let g = null; if (y > cr) { let s = -1, best = 0; const z = Math.abs(legX(J.b, y) - legX(J.a, y)) * 0.42 + 2 * cm; for (let x = Math.round(m0 - z); x <= m0 + z; x++) { if (body(x, y) < 127) { if (s < 0) s = x; if (x - s + 1 > best) { best = x - s + 1; g = (x + s) / 2 } } else s = -1 } if (best < 2) g = null } M[y] = g ?? m0; gp[y] = g ?? NaN }
  { let yg = -1; for (let y = Math.round(cr); y < H - 6; y++) { let c = 0; for (let q = 0; q < 6; q++) if (gp[y + q] === gp[y + q]) c++; if (gp[y] === gp[y] && c > 4) { yg = y; break } } if (yg > 0 && yg < cr + 45 * cm) for (let y = 0; y < yg; y++) M[y] = lerp(M[y], gp[yg], sm(cr - 9 * cm, cr + 1 * cm, y)) } // 다리가 맞닿은 곳은 틈이 시작되는 자리를 경계로
  M = soft(M, 6)
  const BS = span(body), LS = [span(body, () => 0, (y) => M[y] - 0.5), span(body, (y) => M[y] + 0.5, () => W)], wa = lerp(sy, hy, 0.6), legTop = one ? one - 7 * cm : cr - 8 * cm
  for (const S of LS) { const y0 = Y(Math.max(cr + 1.5 * cm, one ? one + 3 : 0)); for (let y = 0; y < y0; y++) for (const k of ['a', 'b', 'sa', 'sb']) S[k][y] = S[k][y0] }
  const up = (y) => { const c = 1 - sm(wa - 9 * cm, wa + 8 * cm, y), h = 0.6 * (1 - sm(J.chin.y + 0.5 * cm, sy - 4 * cm, y)); return { chest: c * (1 - h), head: c * h, pelvis: 1 - c } }
  const thigh = (x, y, k) => { const o = up(y), t = sm(hy - 3 * cm, cr + 9 * cm, y), q = Y(y), a = Math.max(6, (BS.sb[q] - BS.sa[q]) / 2), s = (x - M[q]) / a, soften = sm(-0.4, 0.4, s), wB = k == null ? soften : lerp(soften, k, sm(cr - 2 * cm, cr + 7 * cm, y))
    o.pelvis *= 1 - t; o.chest *= 1 - t; if (k == null) { o.thA = t * (1 - wB); o.thB = t * wB; return top4(o) }
    const S = k ? 'B' : 'A', kn = (k ? J.b : J.a).kn.y, an = (k ? J.b : J.a).an.y, sh = sm(kn - 7 * cm, kn + 7 * cm, y), ft = sm(an - 4 * cm, an + 0.5 * cm, y); o.thA = t * (1 - wB) * (1 - sh); o.thB = t * wB * (1 - sh); o['sh' + S] = t * sh * (1 - ft); o['ft' + S] = t * ft; return top4(o) }
  const cloth = (S, hem) => (x, y) => { const o = up(y), q = Y(y), a = Math.max(6, (S.sb[q] - S.sa[q]) / 2), s = (x - (S.sa[q] + S.sb[q]) / 2) / a, t = sm(hy, Math.max(hem, hy + 25 * cm), y), wB = sm(-0.85, 0.85, s); o.cloth = 0.42 * t; o.thA = 0.54 * t * (1 - wB); o.thB = 0.54 * t * wB; o.pelvis *= 1 - 0.96 * t; return top4(o) }
  const legZ = (k) => (x, y, u, e, s, S, q) => { const Q = k ? J.b : J.a, h = Math.max(1, (S.sb[q] - S.sa[q]) / 2), bt = LS[k].y1, ft = cl((y - Q.an.y - 0.5 * cm) / Math.max(1, bt - 1.5 * cm - Q.an.y)) ** 1.25, up2 = 1 - sm(cr - 4 * cm, cr + 12 * cm, y), D0 = lerp(Math.min(h * 0.95, 9.5 * cm), Math.min(h * 1.15, 11.5 * cm), up2) * (one && y < one + 1 * cm ? 0.85 : 1); return s > 0 ? lerp(D0, Math.min(D0, 4 * cm), ft) * e + ft * 13 * cm * e ** 0.7 * (y > bt - 1 * cm ? 0.95 : 1) : -D0 * e * lerp(1, 0.8, ft) }
  out.body = [rows(BS, BS.y0, one || cr + 2.5 * cm, torso, one ? cloth(BS, one) : (x, y) => thigh(x, y, null), { N: 30 })]
  for (const k of [0, 1]) out.body.push(rows(LS[k], legTop, LS[k].y1 + 1, legZ(k), (x, y) => thigh(x, one ? Math.max(y, cr + 9 * cm) : y, k), { N: 22, minY: one ? one + 3 : 0 }))
  if (r.shell) { const al = at(r.tex.shell), ab = at(r.tex.shellBack), S = span((x, y) => Math.max(al(x, y), ab(x, y))), long = r.shell.hem > cr + 5 * cm; out.shell = [rows(S, S.y0, S.y1 + 1, (...a) => torso(...a) * 1.05 + a[4] * 1.3 * cm * Math.sqrt(a[3]), long ? cloth(S, r.shell.hem) : (x, y) => thigh(x, y, null), { N: 32, ins: 1.8 * cm })]; out.wide = S } else out.wide = BS
  // ── 두 팔 ──
  for (const [key, S, n] of [['armA', J.a, 'A'], ['armB', J.b, 'B']]) {
    const al = at(r.tex[key]), v1 = V.n([S.el.x - S.sh.x, S.el.y - S.sh.y, 0]), v2 = V.n([S.wr.x - S.el.x, S.wr.y - S.el.y, 0]), l1 = Math.hypot(S.el.x - S.sh.x, S.el.y - S.sh.y), l2 = Math.hypot(S.wr.x - S.el.x, S.wr.y - S.el.y), pre = 7 * cm, tot = pre + l1 + l2 + 19 * cm, N = Math.ceil(tot / (st * 0.9)), Q = []
    for (let j = 0; j <= N; j++) { const s = j / N * tot - pre, bend = sm(l1 - 5 * cm, l1 + 5 * cm, s), dir = V.n(V.mix(v1, v2, bend)), p = s < l1 ? [S.sh.x + v1[0] * s, S.sh.y + v1[1] * s] : [S.el.x + v2[0] * (s - l1), S.el.y + v2[1] * (s - l1)], nx = dir[1], ny = -dir[0], e = [NaN, NaN]
      for (const k of [0, 1]) { const g = k ? 1 : -1; let hit = -1, miss = 0, seen = false; for (let q = 0; q < 13 * cm; q++) { if (al(p[0] + nx * g * q, p[1] + ny * g * q) > 127) { hit = q; miss = 0; seen = true } else if (++miss > (seen ? 1.2 : 5) * cm) break } if (hit >= 0) e[k] = hit + 0.7; else { for (let q = 1; q < 6 * cm; q++) if (al(p[0] - nx * g * q, p[1] - ny * g * q) > 127) { e[k] = -q; break } } }
      Q.push({ s, p, nx, ny, a: e[0], b: e[1] }) }
    while (Q.length > 4 && Q[0].a !== Q[0].a) Q.shift(); while (Q.length > 4 && Q.at(-1).a !== Q.at(-1).a) Q.pop()
    const A = hold(soft(Q.map((q) => q.a), 1)), Bz = hold(soft(Q.map((q) => q.b), 1)), rad = soft(Q.map((q, j) => cl((A[j] + Bz[j]) / 2, 1 * cm, 9 * cm)), 3), cz = soft(Q.map((q, j) => { const x = q.p[0], y = q.p[1], o = Y(y), w = out.wide, h = (w.sb[o] - w.sa[o]) / 2, u = (x - (w.sa[o] + w.sb[o]) / 2) / Math.max(1, h); return q.s > l1 * 0.6 && Math.abs(u) < 0.97 && y < hy + 25 * cm ? Math.min(h * curve(ratio, y), curve(maxD, y) * cm) * Math.sqrt(1 - u * u) + rad[j] * 0.6 : 0 }), 4), Lw = l1 + l2
    ;(out.armZ ??= {})[n] = [l1, Lw].map((v) => cz[Math.max(0, Q.findIndex((q) => q.s >= v))]); (out.wrR ??= []).push(rad[Math.max(0, Q.findIndex((q) => q.s > Lw - 1 * cm))]); out[key] = [tube(Q.length, 14, (j, th, s) => { const q = Q[j], dm = Math.sqrt(cl(1 - cl((1.5 * cm - q.s) / (1.5 * cm - Q[0].s + 0.5)) ** 2, 0.02, 1)), h = Math.max(0.6, (A[j] + Bz[j]) / 2) * dm, c = (Bz[j] - A[j]) / 2, u = Math.sin(th), e = Math.cos(th), d = c + h * u, ins = c + Math.max(0.4, h - Math.min(1 * cm, h * 0.28)) * u, tip = q.s > Lw + 2 * cm ? 0.55 : 1; return [q.p[0] + q.nx * d, q.p[1] + q.ny * d, cz[j] + s * rad[j] * lerp(0.45, 0.9, sm(-2 * cm, 9 * cm, q.s)) * e * tip * dm, q.p[0] + q.nx * ins, q.p[1] + q.ny * ins] }, (x, y, j) => { const s = Q[j].s, u = sm(-3 * cm, 7 * cm, s), f = sm(l1 - 5 * cm, l1 + 5 * cm, s), h = sm(Lw - 2 * cm, Lw + 1 * cm, s); return top4({ chest: 1 - u, ['ua' + n]: u * (1 - f), ['fa' + n]: u * f * (1 - h), ['hand' + n]: u * f * h }) }, (j) => (Q[j].s < 11 * cm ? sm(3 * cm, 11 * cm, Q[j].s) - 1 : sm(Lw - 0.5 * cm, Lw + 1.5 * cm, Q[j].s)))]
  }
  { // ── 머리 ──
    const al = at(r.tex.head), ab = at(r.tex.headBack), S = span((x, y) => Math.max(al(x, y), ab(x, y) * (r.long || y < J.chin.y ? 1 : 0))), ch = J.chin, no = J.nose, gs = (x, y, X, Yy, s, q) => Math.exp(-(((x - X) / (s * cm)) ** 2) - (((y - Yy) / (q * cm)) ** 2)), ex = (J.a.eye.x + J.b.eye.x) / 2, ey = (J.a.eye.y + J.b.eye.y) / 2
    const z = (x, y, u, e, s, _, q) => { const w = Math.max(2, (S.sb[q] - S.sa[q]) / 2), low = sm(ch.y + 1 * cm, ch.y + 7 * cm, y), D0 = Math.min(w * (s > 0 ? 0.98 : 1.12), 10.5 * cm); let Z = s > 0 ? D0 * e ** 0.85 : -D0 * e
      if (s > 0 && y < ch.y + 1.5 * cm) Z += cm * Math.min(1, e * 2) * (2.1 * gs(x, y, no.x, no.y, 1.15, 1.3) + 1.2 * gs(x, y, (no.x + ex) / 2, (no.y + ey) / 2, 0.9, 2) - 0.55 * (gs(x, y, J.a.eye.x, J.a.eye.y, 1.7, 1.1) + gs(x, y, J.b.eye.x, J.b.eye.y, 1.7, 1.1)) + 0.5 * gs(x, y, J.mouth.x, J.mouth.y, 2.2, 1) + 0.7 * gs(x, y, ch.x, ch.y - 1.2 * cm, 2, 1.4))
      if (low > 0) { const base = 10 * cm * Math.sqrt(Math.max(0.05, 1 - (u * 0.82) ** 2)); Z = lerp(Z, s > 0 ? base + 0.9 * cm * e : lerp(base, -(r.long ? 11 : 9) * cm, Math.sqrt(e)), low) } return Z }
    out.top = S.y0; out.head = [rows(S, S.y0, S.y1 + 1, z, (x, y) => { const h = sm(ch.y + 0.5 * cm, ch.y + 26 * cm, y), nk = r.long ? 0 : sm(ch.y - 0.5 * cm, ch.y + 2.5 * cm, y) * 0.4; return top4({ head: (1 - h) * (1 - nk), chest: h * 0.25 + (1 - h) * nk, hair: h * 0.75 }) }, { N: 34, ins: (r.long ? 0.5 : 0.25) * cm })]
  }
  if (r.tex.muffler) { const S = span(at(r.tex.muffler)); out.muffler = [rows(S, S.y0, S.y1 + 1, (x, y, u, e, s) => { const t = sm(J.chin.y + 1 * cm, sy + 7 * cm, y); return (s > 0 ? lerp(8, curve(maxD, y) + (r.shell ? 3.5 : 2.4), t) : -lerp(7.5, 9.5, t)) * cm * Math.sqrt(e) }, (x, y) => { const h = 0.35 * (1 - sm(J.chin.y, sy, y)); return top4({ head: h, chest: 1 - h }) }, { N: 28 })] }
  if (r.tex.bag) { const S = span(at(r.tex.bag)), z0 = out.armZ.B[1]; out.bag = [rows(S, S.y0, S.y1 + 1, (x, y, u, e, s) => z0 + s * 3.5 * cm * Math.sqrt(e), () => top4({ bag: 1 }), { N: 16 })] }
  out.depth = (x, y) => { const S = out.wide, q = Y(y), h = Math.max(1, (S.sb[q] - S.sa[q]) / 2), u = cl((x - (S.sa[q] + S.sb[q]) / 2) / h, -0.98, 0.98); return Math.min(h * curve(ratio, y), curve(maxD, y) * cm) * Math.sqrt(1 - u * u) + (r.shell ? 1.3 * cm : 0) }
  out.foot = LS.map((S, k) => { const y = Y((k ? J.b : J.a).an.y * 0.35 + J.heel * 0.65); return Math.max(6, S.sb[y] - S.sa[y]) / cm }) // 신발 폭(cm)
  return out
}

const VS = `#version 300 es
in vec3 p,n;in vec2 u;in float f,e;in vec4 i,w;uniform vec4 R[54];uniform vec4 view;uniform float bias,bias2;out vec2 uv;out vec3 N,N0;out float back,hd;
void main(){vec3 q=vec3(0.),m=vec3(0.);for(int k=0;k<4;k++){int j=int(i[k]+.5)*3;vec4 a=R[j],b=R[j+1],c=R[j+2];q+=w[k]*vec3(dot(a,vec4(p,1.)),dot(b,vec4(p,1.)),dot(c,vec4(p,1.)));m+=w[k]*vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n));}
q.xy=(q.xy-view.xy)*view.z+view.xy;uv=u;N=m;N0=vec3(n.xy,abs(n.z));back=f;hd=max(e,0.);gl_Position=vec4(q.x/size.x*2.-1.,1.-q.y/size.y*2.,-(q.z+bias+bias2*(1.-max(-e,0.)))/size.y,1.);}`.replace('uniform vec4 view;', 'uniform vec4 view;uniform vec2 size;')
const FS = `#version 300 es
precision highp float;in vec2 uv;in vec3 N,N0;in float back,hd;uniform sampler2D A,Bk;uniform float hide,moved;out vec4 o;
void main(){vec4 c=back>.5?texture(Bk,uv):texture(A,uv);float a=c.a*(1.-hide*hd);if(N.z<-.05*length(N))a*=smoothstep(.05,.5,moved);a=clamp((a-.5)/max(fwidth(a),.02)+.5,0.,1.);if(a<.02)discard;vec3 n=normalize(N),L=normalize(vec3(-.35,-.5,.8));float s=1.+.36*(dot(n,L)-dot(normalize(N0),L));s=mix(1.,clamp(s,.55,1.07),moved);if(n.z<-.05)s*=mix(1.,.5,moved);o=vec4(c.rgb*s,a);}`
const BV = `#version 300 es
in vec2 p;out vec2 uv;void main(){uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,.999,1.);}`
const BF = `#version 300 es
precision highp float;in vec2 uv;uniform sampler2D A;uniform vec2 size;uniform vec4 s0,s1;uniform float fl;out vec4 o;
void main(){vec3 c=texture(A,uv).rgb;if(fl>0.){o=vec4(c,fl);return;}vec2 q=uv*size;float k=1.;vec2 a=(q-s0.xy)/vec2(s0.z,s0.z*.26),b=(q-s1.xy)/vec2(s1.z,s1.z*.26);k-=s0.w*exp(-dot(a,a)*1.4);k-=s1.w*exp(-dot(b,b)*1.4);o=vec4(c*max(k,.35),1.);}`

export class Poser {
  constructor(canvas, r) {
    this.r = r; this.c = canvas; const g = this.g = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true }); if (!g) throw new Error('이 브라우저는 그래픽 기능(WebGL2)이 꺼져 있어 포즈를 움직일 수 없습니다.')
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error('포즈 화면을 준비하지 못했습니다. ' + g.getShaderInfoLog(x)); return x }, prog = (a, b) => { const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, a)); g.attachShader(p, sh(g.FRAGMENT_SHADER, b)); g.linkProgram(p); const u = {}; for (let i = 0; i < g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i++) { const n = g.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = g.getUniformLocation(p, n) } return { p, u } }
    this.P = prog(VS, FS); this.Q = prog(BV, BF)
    const tex = (d) => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, r.w, r.h, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(d.buffer, d.byteOffset, d.length)); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); return t }
    const T = Object.fromEntries(Object.entries(r.tex).map(([k, v]) => [k, tex(v)])); this.bg = tex(r.bg); this.flat = tex(r.flat); const G = build(r), cm = r.px; this.M = []
    const add = (list, A, Bk, bias, side) => { for (const m of list) { const v = g.createVertexArray(); g.bindVertexArray(v); const at = (n, d, s) => { const l = g.getAttribLocation(this.P.p, n); if (l < 0) return; g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, d, g.STATIC_DRAW); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, s, g.FLOAT, false, 0, 0) }; at('p', m.P, 3); at('n', m.N, 3); at('u', m.U, 2); at('f', m.F, 1); at('e', m.E, 1); at('i', m.I, 4); at('w', m.W, 4); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, m.T, g.STATIC_DRAW); this.M.push({ v, n: m.T.length, A, Bk, bias, side }) } }
    const sb = r.shell ? (r.shell.hem > r.J.crotch.y + 5 * cm ? 7 : 1.5) * cm : 0; add([G.body[0]], T.body, T.back, 0); add(G.body.slice(1), T.body, T.back, r.one ? -4 * cm : 0); if (G.shell) add(G.shell, T.shell, T.shellBack, sb); add(G.armA, T.armA, T.armABack, sb, 0); add(G.armB, T.armB, T.armBBack, sb, 1); if (G.muffler) add(G.muffler, T.muffler, T.mufflerBack, sb + 1.5 * cm); if (G.bag) add(G.bag, T.bag, T.bag, sb + 4 * cm); add(G.head, T.head, T.headBack, sb + 3 * cm)
    const v = this.qv = g.createVertexArray(); g.bindVertexArray(v); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW); const l = g.getAttribLocation(this.Q.p, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0)
    const p3 = (q, z = 0) => [q.x, q.y, z], J = r.J; this.j = { hip: p3(J.hip), waist: [lerp(J.sh.x, J.hip.x, 0.62), lerp(J.sh.y, J.hip.y, 0.62), 0], neck: [J.neck.x, lerp(J.neck.y, J.sh.y, 0.35), -1 * cm] }
    for (const [k, S] of [['A', J.a], ['B', J.b]]) for (const q of ['sh', 'el', 'wr', 'hip', 'kn', 'an']) this.j[q + k] = p3(S[q], q === 'el' ? G.armZ[k][0] : q === 'wr' ? G.armZ[k][1] : 0)
    // 허리와 골반의 옷 폭
    const wide = (y) => [G.wide.sa[Math.round(y)], G.wide.sb[Math.round(y)]]; this.wy = J.hip.y - 13 * cm; this.ww = wide(this.wy); this.hw = wide(J.hip.y - 4 * cm); this.depth = G.depth; this.fw = G.foot; this.wrR = G.wrR
    this.tall = r.cm || 168; this.zoom = cl((J.heel - 0.015 * r.h) / Math.max(1, J.heel - G.top) - 1, 0, 0.13); this.sp = { cy: [0, 0], cx: [0, 0], hy: [0, 0] }; this.S = { ...ZERO }; this.draw(ZERO, 0)
  }
  /** 자세 값 → 뼈 */
  solve(S, dt = 0) {
    const j = this.j, cm = this.r.px, O = {}, foot = (k, s) => { const q = k.toLowerCase(), R = Ry(S[q + 'w'] * D), c = j.hip, v = V.sub(j['an' + k], [c[0], 0, 0]), z = S[q + 'z'] * cm, p = mv(R, [v[0] + S[q + 'x'] * cm, 0, z]); return { R: mm(mm(R, Ry(S[q + 't'] * D)), Rx(-S[q + 'h'] * D)), p: [c[0] + p[0], lerp((j.anA[1] + j.anB[1]) / 2, v[1], Math.cos((S[q + 'w'] + S.yaw) / 2 * D)) - S[q + 'l'] * cm + p[2] * 0.09 - S[q + 'h'] * 0.09 * cm, p[2]], up: S[q + 'l'] } }
    const fA = foot('A', -1), fB = foot('B', 1), pR = mm(mm(Ry((S.yaw + S.py) * D), Rz(S.pr * D)), Rx(S.pp * D)); let q = V.add(j.hip, [S.x * cm, S.y * cm, 0])
    // 디딘 발이 땅에 닿도록 골반 높이를 맞춤
    let low = 0; for (const [k, f] of [['A', fA], ['B', fB]]) { if (f.up > 1.5) continue; const l = (V.len(V.sub(j['kn' + k], j['hip' + k])) + V.len(V.sub(j['an' + k], j['kn' + k]))) * 0.9995, h = V.add(q, mv(pR, V.sub(j['hip' + k], j.hip))), d = V.sub(f.p, h), r = l * l - d[0] * d[0] - d[2] * d[2]; if (r > 0) low = Math.max(low, d[1] - Math.sqrt(r)) } q = V.add(q, [0, low, 0])
    const P = O.pelvis = bone(pR, j.hip, q), C = O.chest = after(P, mm(mm(Ry(S.cy * D), Rz(S.cr * D)), Rx(S.cp * D)), j.waist); C.t = V.add(C.t, [0, -(S.br ?? 0) * cm, 0]); const Hd = O.head = after(C, mm(mm(Ry(S.hy * D), Rz(S.hr * D)), Rx(S.hp * D)), j.neck)
    const two = (h, t, r0, r1, r2, pole, base1, base2, k1 = 1, k2 = 1) => { // 두 마디 뼈: 끝점을 맞추고 가운데 관절을 구함
      const st = (a, b, k) => { const u = V.n(V.sub(b, a)), o = []; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) o.push((x === y ? 1 : 0) + (k - 1) * u[x] * u[y]); return o }, l1 = V.len(V.sub(r1, r0)) * k1, l2 = V.len(V.sub(r2, r1)) * k2; let d = V.sub(t, h), L = V.len(d); const dir = V.k(d, 1 / (L || 1)); L = cl(L, Math.abs(l1 - l2) + 0.5, l1 + l2 - 1e-3); const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a)), pp = V.n(V.sub(pole, V.k(dir, V.dot(pole, dir)))), k = V.add(h, V.add(V.k(dir, a), V.k(pp, hh))), e = V.add(h, V.k(dir, L))
      return [bone(mm(mm(swing(mv(base1, V.sub(r1, r0)), V.sub(k, h)), base1), k1 === 1 ? I3 : st(r0, r1, k1)), r0, h), bone(mm(mm(swing(mv(base2, V.sub(r2, r1)), V.sub(e, k)), base2), k2 === 1 ? I3 : st(r1, r2, k2)), r1, k), e] }
    const perp = (a, b, c) => { const d = V.n(V.sub(c, a)), v = V.sub(b, a); return V.sub(v, V.k(d, V.dot(v, d))) }
    for (const [k, f, s] of [['A', fA, -1], ['B', fB, 1]]) {
      const h = on(P, j['hip' + k]), rest = perp(j['hip' + k], j['kn' + k], j['an' + k]), m = cl(V.len(V.sub(V.sub(f.p, h), V.sub(j['an' + k], j['hip' + k]))) / (5 * cm)), yw = Ry(lerp(S.yaw + S.py, S[k.toLowerCase() + 'w'], 0.5) * D), pole = V.add(V.k(mv(yw, V.n(V.add(rest, [0, 0, 0.001]))), 1 - m), V.k(mv(f.R, [s * 0.18, 0, 1]), m + 0.02)), Yf = Ry((S[k.toLowerCase() + 'w'] + S[k.toLowerCase() + 't'] * 0.6) * D)
      const [t, sh, e] = two(h, f.p, j['hip' + k], j['kn' + k], j['an' + k], pole, yw, Yf); O['th' + k] = t; O['sh' + k] = sh; const tn = (1 - Math.cos((S[k.toLowerCase() + 'w'] + S[k.toLowerCase() + 't']) * D)) / 2, fx = lerp(1, Math.min(1, 10 / this.fw[k === 'A' ? 0 : 1]), sm(0.1, 0.8, tn)); O['ft' + k] = bone(mm(f.R, [fx, 0, 0, 0, 1, 0, 0, 0, 1]), j['an' + k], e)
    }
    for (const [k, s, w, pk, sw, ot, W] of [['A', -1, S.ha, S.pa, S.sa, S.oa, 0], ['B', 1, S.hb, S.pb, S.sb, S.ob, 1]]) {
      const h = on(C, j['sh' + k]), R = mm(C.R, mm(Rx(sw * D), Rz(-s * ot * D))), tn = (1 - Math.cos(S.yaw * D)) / 2, arm = V.add(V.sub(j['wr' + k], j['sh' + k]), [s * 3 * cm * tn, 0, -j['wr' + k][2] * 0.9 * tn]), r0 = V.add(h, mv(R, arm)), rp = mv(R, V.n(V.add(perp(j['sh' + k], j['el' + k], j['wr' + k]), [0, 0, 1e-3])))
      const T1 = on(P, [this.ww[W] + s * 3.4 * cm, this.wy + 1 * cm, 4.5 * cm]), px2 = lerp(this.hw[W], j.hip[0], 0.34), T2 = on(P, [px2, j.hip[1] - 4 * cm, this.depth(px2, j.hip[1] - 4 * cm) - this.wrR[W] - 1.2 * cm]); let t = V.mix(r0, T1, w), pole = V.add(V.k(rp, 1 - w), V.k(mv(C.R, [s, 0.1, -0.35]), w)); t = V.mix(t, T2, pk); pole = V.add(V.k(pole, 1 - pk), V.k(mv(C.R, [s * 0.75, 0, -0.7]), pk)); t = V.add(t, mv(P.R, [s * 5 * cm * Math.sin(Math.PI * cl(w + pk)), 0, 3 * cm * Math.sin(Math.PI * cl(w + pk))]))
      const base = mm(C.R, Rz(-s * ot * D)), L0 = this.tall * cm, kk = (a, b, q) => lerp(1, cl(L0 * q / V.len(V.sub(j[b + k], j[a + k])), 1, 1.7), cl(w + pk)), k2 = kk('el', 'wr', 0.15), [u, f, e] = two(h, t, j['sh' + k], j['el' + k], j['wr' + k], pole, base, base, kk('sh', 'el', 0.172), k2); O['ua' + k] = u; O['fa' + k] = f; const f0 = mm(swing(mv(base, V.sub(j['wr' + k], j['el' + k])), mv(f.R, V.sub(j['wr' + k], j['el' + k]))), base), fd = mv(f0, V.n(V.sub(j['wr' + k], j['el' + k]))), hw = V.n(V.mix(fd, mv(P.R, V.n([-s * 0.5, 0.75, 0.55])), w)); O['hand' + k] = bone(mm(swing(fd, hw), f0), j['wr' + k], e); if (k === 'B') O.bag = bone(mm(Ry((S.yaw + S.py * 0.5) * D), Rz(-S.sb * 0.25 * D)), j.wrB, e)
    }
    // 옷자락과 머리카락은 조금 늦게 따라옴
    const yawC = S.yaw + S.py, yawH = S.yaw + S.py + S.cy + S.hy, spring = (z, to, k, c) => { if (dt <= 0) { z[0] = to; z[1] = 0; return to } let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; while (n--) { z[1] += (k * (to - z[0]) - c * z[1]) * h; z[0] += z[1] * h } return z[0] }
    const cy = spring(this.sp.cy, yawC, 70, 9), cx = spring(this.sp.cx, S.x, 60, 7), hy = spring(this.sp.hy, yawH, 80, 11)
    O.cloth = bone(mm(Ry((yawC + cl(cy - yawC, -26, 26) * 1.2) * D), Rz(S.pr * 0.4 * D)), j.hip, V.add(q, [(cx - S.x) * cm * 1.3, 0, 0])); O.hair = bone(mm(Ry((yawH + cl(hy - yawH, -24, 24)) * D), Rz(S.hr * 0.3 * D)), j.neck, on(C, j.neck)); O.hair.R = O.hair.R
    this.feet = [fA, fB].map((f, i) => ({ x: f.p[0], y: this.r.J.heel - Math.min(0, 0) + f.p[2] * 0.09, up: f.up })); return O
  }
  draw(S, moved = 1, dt = 0) {
    const { g, r } = this, O = this.solve(S, dt), U = new Float32Array(18 * 12); BN.forEach((k, i) => { const { R, t } = O[k]; for (let q = 0; q < 3; q++) U.set([R[q * 3], R[q * 3 + 1], R[q * 3 + 2], t[q]], i * 12 + q * 4) })
    g.viewport(0, 0, this.c.width, this.c.height); g.clear(g.DEPTH_BUFFER_BIT); const z = 1 + S.sc * (this.zoom ?? 0.05), vx = this.j.hip[0], vy = r.J.heel
    g.disable(g.DEPTH_TEST); g.disable(g.SAMPLE_ALPHA_TO_COVERAGE); g.useProgram(this.Q.p); g.bindVertexArray(this.qv); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.bg); g.uniform1i(this.Q.u.A, 0); g.uniform1f(this.Q.u.fl, 0); g.uniform2f(this.Q.u.size, r.w, r.h); this.feet.forEach((f, i) => g.uniform4f(this.Q.u['s' + i], (f.x - vx) * z + vx, f.y - 0.5 * r.px, (15 - Math.min(5, f.up)) * r.px, 0.34 * moved * (1 - f.up / 14))); g.drawArrays(g.TRIANGLE_STRIP, 0, 4)
    g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.enable(g.SAMPLE_ALPHA_TO_COVERAGE); g.useProgram(this.P.p); const u = this.P.u; g.uniform4fv(u.R, U); g.uniform4f(u.view, vx, vy, z, 0); g.uniform2f(u.size, r.w, r.h); g.uniform1f(u.moved, moved); g.uniform1i(u.A, 0); g.uniform1i(u.Bk, 1)
    for (const m of this.M) { g.uniform1f(u.bias, m.bias); g.uniform1f(u.bias2, m.side == null ? 0 : 3 * r.px * (1 - 0.95 * cl(m.side ? S.pb : S.pa))); const pk = m.side == null ? 0 : sm(0.72, 0.98, m.side ? S.pb : S.pa); g.uniform1f(u.hide, m.side == null ? 0 : r.hand[m.side] ? Math.max(1 - moved, pk) : pk); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, m.A); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, m.Bk); g.bindVertexArray(m.v); g.drawElements(g.TRIANGLES, m.n, g.UNSIGNED_INT, 0) }
    if (moved < 1) { g.disable(g.DEPTH_TEST); g.disable(g.SAMPLE_ALPHA_TO_COVERAGE); g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); g.useProgram(this.Q.p); g.bindVertexArray(this.qv); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.flat); g.uniform1i(this.Q.u.A, 0); g.uniform1f(this.Q.u.fl, Math.max(0.001, 1 - moved)); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.disable(g.BLEND) } // 처음과 끝은 원래 그림으로 이어짐
  }
  /** t초일 때의 자세 */
  at(name, t, s = 1) {
    const k = K[name](s), a = k.keys.at(-1)[0] + 0.15, z = a + k.hold, total = z + k.back.at(-1)[0] + 0.15, S = {}, bk = [[0, k.keys.at(-1)[1]], ...k.back]
    for (const q in ZERO) S[q] = t < z ? sample(k.keys, t, q) : sample(bk, t - z, q)
    if (k.walk) { // 제자리걸음: 발을 번갈아 들고, 팔과 어깨는 반대로
      const T0 = 0.15, step = 0.56, n = k.walk, e = sm(0, 0.5, t) * (1 - sm(n * step, n * step + 0.45, t)), ph = (t - T0) / step * Math.PI
      if (e > 0) { const sn = Math.sin(ph) * s, co = Math.cos(ph) * s; S.pr += -4.5 * sn * e; S.x += 2.6 * -sn * e; S.py += 7 * co * e; S.cy += -12 * co * e; S.cr += 3.4 * sn * e; S.hy += 5 * co * e; S.y += 0.7 * Math.cos(2 * ph) * e; for (const [q, d] of [['a', 1], ['b', -1]]) { const v = sn * d, u = co * d; S[q + 'l'] += Math.max(0, v) ** 1.2 * 11 * e; S[q + 'z'] += -u * 17 * e; S[q + 'h'] += Math.max(0, v) * 16 * e; S[q + 'x'] += (q === 'a' ? 1 : -1) * 4 * e; S['s' + q] += u * 24 * e; S['o' + q] += 3 * e } }
    }
    const live = sm(0, 0.5, t) * (1 - sm(total - 0.6, total, t)); S.br = 0.22 * Math.sin(t * 1.9) * live; S.cy += 0.9 * Math.sin(t * 1.15) * live; S.hy += 1.1 * Math.sin(t * 0.9 + 1) * live; S.hr += 0.6 * Math.sin(t * 1.3) * live
    return { S, total, live, held: t > a && t < z }
  }
  stop() { cancelAnimationFrame(this.raf); this.end?.(false); this.end = null }
  /** 한 가지 포즈를 처음부터 끝까지. 끝나면 true, 중간에 멈추면 false */
  play(name, s = 1) { this.stop(); return new Promise((ok) => { this.end = ok; let t0 = 0, last = 0; const f = (now) => { t0 ||= now; const t = (now - t0) / 1000, a = this.at(name, t, s); this.draw(a.S, sm(0, 0.35, t) * (1 - sm(a.total - 0.35, a.total, t)), Math.min(0.05, last ? (now - last) / 1000 : 0.016)); last = now; if (t >= a.total) { this.draw(ZERO, 0); this.end = null; ok(true) } else this.raf = requestAnimationFrame(f) }; this.raf = requestAnimationFrame(f) }) }
  free() { this.stop(); this.g.getExtension('WEBGL_lose_context')?.loseContext() }
}
