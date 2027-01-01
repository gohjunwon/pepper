// 뼈대와 포즈: 관절 하나하나의 회전을 계산함(화면과 무관한 순수 계산이라 시험할 때 그대로 돌려 봄)
// 좌표: x 오른쪽, y 아래, z 보는 사람 쪽. a = 사진 왼쪽 팔다리, b = 사진 오른쪽
export const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a || 1e-6)); return t * t * (3 - 2 * t) }, D = Math.PI / 180
export const V = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], k: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], x: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]), n: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, mix: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] }
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], mm = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6]; return o }, mv = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]], tr = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]
export const Ry = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c] }, Rz = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1] }, Rx = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c] }
const axis = (u, a) => { const [x, y, z] = V.n(u), c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c] }
/** 방향 u를 v로 돌리는 가장 짧은 회전 */
export const swing = (u, v) => { u = V.n(u); v = V.n(v); const c = V.dot(u, v), a = V.x(u, v), s = V.len(a); if (s < 1e-6) return c > 0 ? I3 : axis(Math.abs(u[0]) < 0.9 ? V.x(u, [1, 0, 0]) : V.x(u, [0, 1, 0]), Math.PI); return axis(a, Math.atan2(s, c)) }
// 회전의 중간값(관절이 접힌 자리를 부드럽게 잇는 데 씀)
const quat = (m) => { const t = m[0] + m[4] + m[8]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4] } else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s] } else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s] } else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s] } const l = Math.hypot(...q); return q.map((v) => v / l) }
const unq = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
export const slerp = (A, B, t) => { if (t <= 0) return A; if (t >= 1) return B; const a = quat(A); let b = quat(B), c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (c < 0) { b = b.map((v) => -v); c = -c } let u = 1 - t, v = t; if (c < 0.9995) { const o = Math.acos(c), s = Math.sin(o); u = Math.sin((1 - t) * o) / s; v = Math.sin(t * o) / s } const q = a.map((x, i) => x * u + b[i] * v), l = Math.hypot(...q); return unq(q.map((x) => x / l)) }
export const angleOf = (A, B) => { const R = mm(tr(A), B); return Math.acos(cl((R[0] + R[4] + R[8] - 1) / 2, -1, 1)) }
/** 뼈 하나의 움직임: p' = R(p - j) + q */
export const bone = (R, j, q) => ({ R, t: V.sub(q, mv(R, j)) }), on = (b, p) => V.add(mv(b.R, p), b.t), after = (b, R, j) => { const q = on(b, j); return bone(mm(b.R, R), j, q) }

const side = (k) => [`cl${k}`, `ua${k}`, `el${k}`, `fa${k}`, `tw${k}`, `hand${k}`, ...[1, 2, 3, 4].flatMap((f) => [1, 2, 3].map((j) => `f${k}${f}${j}`)), `th${k}1`, `th${k}2`, `hi${k}`, `leg${k}`, `kn${k}`, `sh${k}`, `ft${k}`, `to${k}`]
// 골반, 등뼈 셋, 목, 머리 + 좌우 각각: 빗장뼈, 위팔, 팔꿈치, 아래팔, 아래팔 비틀림, 손목, 손가락 넷의 마디 셋씩, 엄지 마디 둘, 엉덩관절, 허벅지, 무릎, 정강이, 발목, 발가락 + 옷자락, 머리카락, 가방
export const BN = ['pelvis', 'sp1', 'sp2', 'chest', 'neck', 'head', ...side('A'), ...side('B'), 'cloth', 'hair', 'bag'], B = Object.fromEntries(BN.map((k, i) => [k, i]))
export const JOINTS = BN.length - 3

// ── 포즈 ──
export const POSES = [['weight', '짝다리'], ['waist', '허리에 손'], ['pocket', '주머니에 손'], ['collar', '옷깃 잡기'], ['behind', '뒷짐'], ['cross', '다리 교차'], ['walk', '걸어 나오기'], ['turn', '뒤돌아보기']]
export const ZERO = { x: 0, y: 0, yaw: 0, pr: 0, py: 0, pp: 0, cy: 0, cr: 0, cp: 0, hy: 0, hr: 0, hp: 0, sc: 0 }
for (const k of 'ab') for (const q of ['x', 'z', 'l', 'w', 't', 'h', 'u', 'k']) ZERO[k + q] = 0 // 발: x z 이동(cm), l 들기, w 방향, t 발끝 벌림, h 뒤꿈치, u 몸 가운데에서 잰 자리로 옮기는 정도, k 그 자리(바깥쪽 cm)
for (const q of ['h', 'p', 'c', 'r', 'd', 's', 'o', 'e', 'g', 'n']) { ZERO[q + 'a'] = 0; ZERO[q + 'b'] = 0 } // 손: h 허리, p 주머니, c 옷깃, r 머리로, d 등 뒤로 / s 흔들기 o 벌리기 e 팔꿈치 굽힘(도) g 손가락 쥠 n 어깨 올림(cm)
const SIG = new Set(['x', 'yaw', 'pr', 'py', 'cy', 'cr', 'hy', 'hr', 'ax', 'bx', 'aw', 'bw', 'at', 'bt']), FOOT = new Set(['ax', 'az', 'al', 'aw', 'at', 'ah', 'au', 'ak', 'bx', 'bz', 'bl', 'bw', 'bt', 'bh', 'bu', 'bk'])
/** 좌우를 뒤집은 자세 */
const flip = (o) => { const r = {}; for (const k in o) { let q = k; if (FOOT.has(k)) q = (k[0] === 'a' ? 'b' : 'a') + k[1]; else if (k.length === 2 && 'ab'.includes(k[1]) && 'hpcrdsoegn'.includes(k[0])) q = k[0] + (k[1] === 'a' ? 'b' : 'a'); r[q] = SIG.has(k) ? -o[k] : o[k] } return r }
// 아래 값은 연구용 거리 사진 속 1,958명의 관절 각도를 재서 정함: 어깨와 골반의 반대 기울기 3~8도, 두 발 사이 13cm 안팎, 팔꿈치는 내려도 24~37도 굽음, 허리 손은 팔 벌림 31도·팔꿈치 75도,
// 주머니 손은 팔꿈치 30도, 옷깃 손은 팔꿈치 93도·가슴 위 0.7, 머리 손은 팔꿈치 95도·어깨 위 0.11, 교차한 발목은 가운데를 3~7cm 넘어감
const easy = { ea: 14, eb: 14, oa: 3, ob: 3, ga: 0.25, gb: 0.25 }
const K = {
  weight: { hold: 2.1, keys: [
    [0, {}], [0.4, { ...easy, x: -2, pr: -1.2, hr: -1, cy: -2 }],
    [1.2, { ...easy, x: 3.6, y: 0.2, pr: 4.4, cr: -8.6, cy: -5, py: 4, hr: 3.6, hy: 5, hp: 1, au: 0.8, ak: 7, az: 8, at: -13, ah: 2, bu: 0.8, bk: 3.5, bt: 5, ea: 18, eb: 22, oa: 7, ob: 4 }],
    [2.0, { ...easy, x: 3.9, y: 0.2, pr: 4.9, cr: -9.4, cy: -1, py: 5, hr: 2, hy: -11, hp: -1, au: 0.8, ak: 7, az: 8, at: -15, ah: 3, bu: 0.8, bk: 3.5, bt: 5, ea: 24, eb: 20, oa: 8, ob: 4 }]], back: [[1.0, {}]] },
  waist: { hold: 2.1, keys: [
    [0, {}], [0.35, { ...easy, cy: 4, hy: -4, hp: 2, oa: 7 }],
    [1.15, { ha: 1, na: 0.8, eb: 24, ob: 5, gb: 0.3, ga: 0.15, x: -2.2, pr: -2.6, cr: 5.4, cy: 5, hy: -7, hr: 1.5, hp: -1, au: 0.7, ak: 3.5, bu: 0.7, bk: 8, bz: 5, bt: 13 }],
    [2.05, { ha: 1, na: 1, eb: 30, ob: 6, gb: 0.35, ga: 0.15, x: -2.8, pr: -3.4, cr: 6.6, cy: 9, py: 3, hy: -15, hr: 2.6, hp: -2, au: 0.7, ak: 3.5, bu: 0.7, bk: 8, bz: 6, bt: 15, bh: 2 }]], back: [[1.05, {}]] },
  pocket: { hold: 2.1, keys: [
    [0, {}], [0.4, { ...easy, hy: -5, hp: 4, oa: 8, ob: 8, ea: 22, eb: 22, ga: 0.5, gb: 0.5 }],
    [1.25, { yaw: -9, aw: -7, bw: -11, pa: 1, pb: 1, x: 1.6, pr: 2, cr: -3.6, na: 0.6, nb: 0.6, hy: 8, hp: 2, au: 0.7, ak: 4, bu: 0.7, bk: 7, bz: 6, bt: 11 }],
    [2.05, { yaw: -11, aw: -7, bw: -11, pa: 1, pb: 1, x: 2.2, pr: 2.8, cr: -5, cp: -2, na: 1, nb: 1, hy: 20, hr: 2, hp: 1, au: 0.7, ak: 4, bu: 0.7, bk: 7, bz: 6, bt: 11, bh: 2 }]], back: [[1.1, {}]] },
  collar: { hold: 2, keys: [
    [0, {}], [0.4, { ...easy, hy: 3, hp: 5, ea: 34, oa: 5 }],
    [1.2, { ca: 1, ga: 0.55, eb: 28, ob: 5, gb: 0.3, cy: -5, cr: 2, hy: 6, hp: 3, x: 1.5, pr: 2.2, na: 0.5, au: 0.6, ak: 6, az: 5, at: -10, bu: 0.6, bk: 5 }],
    [2.0, { ca: 1, ga: 0.62, eb: 34, ob: 6, gb: 0.35, cy: -9, cr: 2.8, hy: 14, hr: -2.5, hp: -2, x: 2, pr: 3, na: 0.8, au: 0.6, ak: 6, az: 6, at: -12, ah: 2, bu: 0.6, bk: 5 }]], back: [[1.3, {}]] },
  behind: { hold: 2.1, keys: [
    [0, {}], [0.45, { ...easy, hy: -4, hp: 2, oa: 9, ob: 9, sa: -6, sb: -6 }],
    [1.35, { da: 1, db: 1, ga: 0.5, gb: 0.5, x: 2, pr: 2.6, cr: -4.4, cy: -3, cp: -3, hy: 5, hp: 1, na: 0.3, nb: 0.3, au: 0.7, ak: 6, az: 6, at: -11, bu: 0.7, bk: 3 }],
    [2.15, { da: 1, db: 1, ga: 0.55, gb: 0.55, x: 2.6, pr: 3.4, cr: -5.6, cy: -6, cp: -4, hy: 15, hr: -2, hp: -1, na: 0.5, nb: 0.5, au: 0.7, ak: 6, az: 7, at: -13, ah: 2, bu: 0.7, bk: 3 }]], back: [[0.5, { oa: 9, ob: 9, sa: -5, sb: -5 }], [1.2, {}]] },
  cross: { hold: 2, keys: [
    [0, {}], [0.45, { ...easy, x: 2.4, pr: 1.6, hy: 4, al: 3 }],
    [1.2, { ...easy, au: 1, ak: -3.5, az: 12, at: 2, bu: 1, bk: -4.5, bt: 19, x: 1, pr: 1.6, cr: -2.6, hy: 8, hr: 2, ea: 22, eb: 24, oa: 6, ob: 5 }],
    [1.95, { ...easy, au: 1, ak: -4, az: 12, at: 2, ah: 1, bu: 1, bk: -4.5, bt: 20, x: 1.4, pr: 2.2, cr: -4, cy: 5, hy: -9, hr: 1, hp: -1, ea: 26, eb: 28, oa: 8, ob: 5 }]], back: [[0.5, { ...easy, au: 0.35, ak: 2, az: 7, al: 3, bu: 0.5, bk: 2, bt: 12 }], [1.1, {}]] },
  walk: { hold: 1.7, walk: 4, keys: [
    [0, {}], [2.4, { sc: 1, ...easy }],
    [3.0, { ...easy, sc: 1, x: 3, pr: 4.2, cr: -7.6, cy: -5, py: 4, hy: 4, hr: 2.6, hp: -1, au: 0.7, ak: 6, az: 11, at: -10, ah: 2, bu: 0.7, bk: 4, ea: 20, eb: 22 }]], back: [[1.15, {}]] },
  turn: { hold: 2.2, keys: [
    [0, {}], [0.35, { ...easy, hy: 20, cy: 8, x: -1.2 }],
    [0.95, { ...easy, yaw: 78, aw: 96, bw: 40, bl: 5, hy: 28, cy: 6, oa: 7, ob: 7, sa: 10, sb: -10, x: 1 }],
    [1.5, { ...easy, yaw: 144, aw: 152, bw: 138, al: 4, hy: 2, oa: 6, ob: 6, sa: -6, sb: 6 }],
    [2.25, { ...easy, yaw: 147, aw: 154, bw: 140, bh: 12, pr: 3, x: 2, cr: -3, cy: -24, hy: -76, hr: 5, hp: 2, oa: 5, ob: 5 }]],
    back: [[0.55, { ...easy, yaw: 110, aw: 96, bw: 126, al: 4, hy: -52, cy: -14, oa: 7, ob: 7 }], [1.05, { ...easy, yaw: 42, aw: 14, bw: 58, bl: 5, hy: -24, cy: -6, sa: 8, sb: -8, oa: 6, ob: 6 }], [1.65, {}]] },
}
// 한 바퀴 돌아보기: 룩북 영상에서 잰 대로 90도를 0.8~1초에 돌고 1초 넘게 멈춤. 머리가 먼저 가고, 두 발은 번갈아 디디며, 팔은 조금 늦게 따라와 가라앉음
{
  const keys = [[0, {}], [0.4, { ...easy, x: -1.6, pr: -1.6, cr: 1.5, hy: 6 }]], rest = [
    { hy: -28, hr: 2, cy: -7, pr: 2.6, cr: -3.4, x: 1.6, bh: 5 }, // 옆: 얼굴은 보는 사람 쪽에 남음
    { hy: 0, hp: -1, cy: 2, pr: -2.8, cr: 3.2, x: -1.4, ah: 4 }, // 뒤
    { hy: 26, hr: -2, cy: 7, pr: -2.4, cr: 3, x: -1.4, ah: 5 }, // 반대 옆
    { hy: 0, pr: 2.4, cr: -3.4, x: 1.8, au: 0.5, ak: 6, az: 5, at: -9 }]
  let t = 0.4; for (let i = 0; i < 4; i++) { const a = i * 90, b = a + 90, r = rest[i], e = { ...easy, ea: 20, eb: 20, oa: 4, ob: 4 }
    keys.push([t + 0.26, { ...e, yaw: a + 14, aw: a + 40, al: 4.5, bw: a + 2, hy: 30, cy: 9, x: 0.6, oa: 7, ob: 7 }], [t + 0.52, { ...e, yaw: a + 50, aw: a + 84, bw: a + 22, hy: 24, cy: 8, x: 0.4, oa: 9, ob: 9, sa: 7, sb: -7 }], [t + 0.78, { ...e, yaw: a + 80, aw: b, bw: a + 66, bl: 4.5, hy: 8, cy: 3, oa: 8, ob: 8, sa: 3, sb: -3 }], [t + 1.02, { ...e, yaw: b, aw: b, bw: b - 4, hy: (r.hy ?? 0) * 0.5, cy: 0, oa: 5, ob: 5, sa: -3, sb: 3 }])
    const H = i === 3 ? 0.9 : 1.35; keys.push([t + 1.5, { ...e, yaw: b, aw: b, bw: b - 2, ...r }], [t + 1.02 + H, { ...e, yaw: b + 1, aw: b, bw: b - 2, ...r, hy: (r.hy ?? 0) * 1.12, x: r.x * 1.2 }]); t += 1.02 + H }
  const end = { yaw: 360, aw: 360, bw: 360 }; K.tour = { hold: 0.05, keys: [...keys, [t + 0.7, end]], back: [[0.05, end]] }
}
const LEAD = { hy: -0.11, hr: -0.09, hp: -0.09, x: -0.04, pr: 0, cy: 0.05, cr: 0.05, ha: 0.06, hb: 0.12, pa: 0.05, pb: 0.13, ca: 0.05, cb: 0.05, ra: 0.06, rb: 0.06, da: 0.05, db: 0.1, sa: 0.12, sb: 0.12, oa: 0.06, ob: 0.06, ea: 0.1, eb: 0.1, ga: 0.16, gb: 0.16, na: 0.02, nb: 0.02, bx: 0.2, bz: 0.2, bu: 0.2, bk: 0.2, bt: 0.2, bw: 0.06 } // 머리가 먼저, 팔과 손가락은 조금 늦게
/** 열쇠 자세 사이를 멈춤 없이 잇는 곡선(지나치게 튀지 않게 기울기를 조임) */
function sample(keys, t, k, lag = 0) {
  t -= (LEAD[k] ?? 0) + lag; const n = keys.length, v = (i) => keys[i][1][k] ?? 0; if (t <= keys[0][0]) return v(0); if (t >= keys[n - 1][0]) return v(n - 1)
  let i = 0; while (i < n - 2 && t >= keys[i + 1][0]) i++; const a = v(i), b = v(i + 1); const h = keys[i + 1][0] - keys[i][0], d = (b - a) / h, sl = (j) => { if (j <= 0 || j >= n - 1) return 0; const d0 = (v(j) - v(j - 1)) / (keys[j][0] - keys[j - 1][0]), d1 = (v(j + 1) - v(j)) / (keys[j + 1][0] - keys[j][0]); return d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1) }
  const m0 = sl(i), m1 = sl(i + 1), u = (t - keys[i][0]) / h, u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u // 5차: 양 끝 가속도 0
  return a * (1 - 10 * u3 + 15 * u4 - 6 * u5) + b * (10 * u3 - 15 * u4 + 6 * u5) + m0 * h * (u - 6 * u3 + 8 * u4 - 3 * u5) + m1 * h * (-4 * u3 + 7 * u4 - 3 * u5)
}
const CACHE = new Map(), pose = (name, s) => { const id = name + (s < 0 ? '-' : ''); if (!CACHE.has(id)) { const k = K[name], f = (v) => v.map(([t, o]) => [t, s < 0 ? flip(o) : o]); CACHE.set(id, { ...k, keys: f(k.keys), back: f(k.back) }) } return CACHE.get(id) }
/** t초일 때의 자세 값 */
export function at(name, t, s = 1) {
  const k = pose(name, s), a = k.keys.at(-1)[0] + 0.15, z = a + k.hold, total = z + k.back.at(-1)[0] + 0.2, S = {}, bk = [[0, k.keys.at(-1)[1]], ...k.back], get = (q, tt, lag = 0) => (tt < z ? sample(k.keys, tt, q, lag) : sample(bk, tt - z, q, lag))
  for (const q in ZERO) S[q] = get(q, t)
  // 등뼈는 아래에서 위로 조금씩 늦게 따라옴
  S.sy = [0, 1, 2].map((i) => get('cy', t, i * 0.045)); S.sr = [0, 1, 2].map((i) => get('cr', t, i * 0.04)); S.sp = [0, 1, 2].map((i) => get('cp', t, i * 0.04))
  // 발을 옮길 때는 들어서 옮김
  for (const q of 'ab') { const h = 0.05, sp = Math.hypot((get(q + 'u', t + h) * get(q + 'k', t + h) - get(q + 'u', t - h) * get(q + 'k', t - h)) / (2 * h), (get(q + 'z', t + h) - get(q + 'z', t - h)) / (2 * h), (get(q + 'x', t + h) - get(q + 'x', t - h)) / (2 * h)); S[q + 'l'] = Math.max(S[q + 'l'], Math.min(3.4, sp * 0.15) * sm(4, 14, sp)) }
  if (k.walk) { const g = sm(0, 0.3, t) * (1 - sm(k.walk * 0.56 + 0.1, k.walk * 0.56 + 0.4, t)); S.al *= 1 - g; S.bl *= 1 - g }
  if (k.walk) { // 제자리걸음: 발을 번갈아 들고, 팔과 어깨는 반대로
    const T0 = 0.15, step = 0.56, n = k.walk, e = sm(0, 0.55, t) * (1 - sm(n * step - 0.05, n * step + 0.5, t)), ph = (t - T0) / step * Math.PI
    if (e > 0) { const sn = Math.sin(ph) * s, co = Math.cos(ph) * s; S.pr += -3.6 * sn * e; S.x += 2.4 * -sn * e; S.py += 7 * co * e; S.sy = S.sy.map((v, i) => v - 12 * Math.cos(ph - i * 0.16) * s * e); S.sr = S.sr.map((v) => v + 3 * sn * e); S.hy += 5 * co * e; S.y += 0.7 * Math.cos(2 * ph) * e
      for (const [q, d] of [['a', 1], ['b', -1]]) { const v = sn * d, u = co * d; S[q + 'l'] = Math.max(S[q + 'l'], Math.max(0, v) ** 1.25 * 10.5 * e); S[q + 'z'] += -u * 17 * e; S[q + 'h'] += (Math.max(0, v) * 14 + Math.max(0, -u) ** 2 * 10) * e; S[q + 'u'] = Math.max(S[q + 'u'], 0.75 * e); S[q + 'k'] = lerp(S[q + 'k'], 4.5, e); S['s' + q] += u * 22 * e; S['e' + q] += (8 + 10 * Math.max(0, -u)) * e; S['o' + q] += 2 * e } } }
  { const lo = Math.min(S.al, S.bl); S.al -= lo; S.bl -= lo } // 두 발이 함께 뜨지 않게
  const live = sm(0, 0.5, t) * (1 - sm(total - 0.6, total, t)); S.br = 0.22 * Math.sin(t * 1.9) * live; S.cp += 0.35 * Math.sin(t * 1.9) * live; S.sy = S.sy.map((v, i) => v + 0.7 * Math.sin(t * 1.15 - i * 0.2) * live); S.hy += 1.1 * Math.sin(t * 0.9 + 1) * live; S.hr += 0.6 * Math.sin(t * 1.3) * live; S.x += 0.25 * Math.sin(t * 1.05) * live; S.ga += 0.05 * Math.sin(t * 1.4) * live; S.gb += 0.05 * Math.sin(t * 1.2 + 1) * live
  S.live = live; return { S, total, live, held: t > a && t < z }
}

/** 이 사람의 뼈대. o: {px, cm, J, armZ, ww(허리 옷 폭), hw(골반 옷 폭), wy, depth(x,y) 몸통 앞면 깊이, fw 신발 폭, wrR 손목 굵기} */
export class Skel {
  constructor(o) {
    Object.assign(this, o); const { J, px: cm } = o, p3 = (q, z = 0) => [q.x, q.y, z], mid = (t, z) => [lerp(J.sh.x, J.hip.x, t), lerp(J.sh.y, J.hip.y, t), z * cm]
    this.j = { hip: p3(J.hip), sp1: mid(0.84, -2), sp2: mid(0.6, -2), chest: mid(0.36, -3), neck: [J.neck.x, lerp(J.neck.y, J.sh.y, 0.5), -2 * cm], head: [lerp(J.neck.x, J.chin.x, 0.6), J.chin.y - 1.5 * cm, -1 * cm] }
    for (const [k, S] of [['A', J.a], ['B', J.b]]) { for (const q of ['sh', 'el', 'wr', 'hip', 'kn', 'an']) this.j[q + k] = p3(S[q], q === 'el' ? o.armZ[k][0] : q === 'wr' ? o.armZ[k][1] : 0); this.j['cl' + k] = [J.neck.x + (k === 'A' ? -1 : 1) * 2.5 * cm, J.sh.y - 1 * cm, 2 * cm]; this.j['ball' + k] = [S.an.x + (S.toe ? (S.toe.x - S.an.x) * 0.6 : 0), lerp(S.an.y, J.heel, 0.75), 9 * cm] }
    const ym = (J.a.an.y + J.b.an.y) / 2; for (const [k, S] of [['A', J.a], ['B', J.b]]) { const z = cl((S.an.y - ym) / 0.1, -14 * cm, 14 * cm); this.j['an' + k][2] = z; this.j['kn' + k][2] = z * 0.5; this.j['ball' + k][2] += z } // 사진에서 더 아래에 찍힌 발이 앞에 있는 발
    this.T = Math.hypot(J.sh.x - J.hip.x, J.sh.y - J.hip.y); this.tall = o.cm || 168; this.sp = { cy: [0, 0], cx: [0, 0], hy: [0, 0], cz: [0, 0] }
    // 손가락 마디 자리: 손목에서 잰 길이(cm)와 옆 자리(새끼 쪽 +)
    for (const [k, S, s] of [['A', J.a, -1], ['B', J.b, 1]]) { const d = V.n([S.wr.x - S.el.x, S.wr.y - S.el.y, 0]), n = [d[1] * s, -d[0] * s, 0], w = this.j['wr' + k], at = (u, v) => V.add(w, V.add(V.k(d, u * cm), V.k(n, v * cm))); this.j['n' + k] = n; this.j['d' + k] = d
      ;[[7.9, -2.3, 3.6, 2.3], [8.3, -0.75, 4, 2.6], [8.1, 0.8, 3.7, 2.4], [7.4, 2.25, 2.9, 1.9]].forEach(([u, v, a, b], f) => { this.j[`f${k}${f + 1}1`] = at(u, v); this.j[`f${k}${f + 1}2`] = at(u + a, v); this.j[`f${k}${f + 1}3`] = at(u + a + b, v) }); this.j[`th${k}1`] = at(2.4, -2.1); this.j[`th${k}2`] = at(5.6, -3.6) }
    this.solve(ZERO); this.reset()
  }
  /** 아래팔이 몸통 속으로 들어간 만큼 밖으로 나가는 방향과 거리. 사진에서 이미 겹쳐 있던 만큼은 그대로 둠 */
  clear(O, k, e, side, s, amt) {
    const j = this.j, cm = this.px, J = this.J, H = J.hip.y - J.sh.y, half = this.half, ax = this.ax; if (!half || amt <= 0) return [0, 0, 0]
    const lev = (x, y, z) => { const h = Math.max(1, half(y)), d = Math.max(1, this.depth(ax(y), y)); return Math.hypot((x - ax(y)) / h, z / d) }, rest = (this.lv ??= {})[side] ??= [0.3, 0.65, 1].map((u) => { const p = V.mix(j['el' + side], j['wr' + side], u); return Math.min(1.02, lev(p[0], p[1], p[2])) }); let best = [0, 0, 0], m = 0, m2 = 0
    ;[0.3, 0.65, 1].forEach((u, i) => { const p = V.mix(k, e, u), sum = [0, 0, 0]; for (const [b, a0, a1] of [['chest', -0.1, 0.36], ['sp2', 0.36, 0.6], ['sp1', 0.6, 0.84], ['pelvis', 0.84, 1.15]]) { const o = O[b], q = mv(tr(o.R), V.sub(p, o.t)), t = (q[1] - J.sh.y) / H, w = sm(a0 - 0.06, a0 + 0.06, t) * (1 - sm(a1 - 0.06, a1 + 0.06, t)); if (w <= 0) continue; const y = q[1], l = lev(q[0], y, q[2]), L = rest[i]; if (l >= L) continue
      const h = half(y), d = this.depth(ax(y), y); const px = (q[0] - ax(y)) / h, pz = q[2] / d, a = sm(0.45, 0.92, px * s), vx = lerp(0.12 * s, s, a), vz = lerp(1, pz * 0.5, a), n = Math.hypot(vx, vz), dx = vx / n, dz = vz / n, pd = px * dx + pz * dz, g = -pd + Math.sqrt(Math.max(0, pd * pd + L * L - l * l)), v = mv(o.R, [dx * g * h, 0, dz * g * d]) // 옆에 있으면 옆으로, 앞에 있으면 앞으로
       for (let z = 0; z < 3; z++) sum[z] += v[z] * w } const ln = V.len(sum) / Math.max(0.3, u); m += ln * ln; m2 += ln; best = V.add(best, V.k(sum, ln / Math.max(0.3, u))) })
    return m2 > 1e-6 ? V.k(best, amt / m2) : [0, 0, 0] // 세 곳 가운데 많이 파묻힌 곳일수록 크게 반영
  }
  reset() { for (const k in this.sp) this.sp[k] = [0, 0] }
  /** 자세 값 → 뼈. view: 구경하는 각도(도) */
  solve(S, dt = 0, view = 0) {
    S = { ...ZERO, ...S }; const j = this.j, cm = this.px, O = {}, c0 = j.hip, F = (this.flex = {}), tri = (q, k, W) => (S[k] ?? [S[q], S[q], S[q]]).map((v, i) => v * W[i])
    const foot = (k, s) => { const q = k.toLowerCase(), R = Ry(S[q + 'w'] * D), v = V.sub(j['an' + k], [c0[0], 0, 0]), z = S[q + 'z'] * cm, x = lerp(v[0], s * S[q + 'k'] * cm, S[q + 'u']), p = mv(R, [x + S[q + 'x'] * cm, 0, z + v[2]]), flat = mm(R, Ry(S[q + 't'] * D)); return { flat, R: mm(flat, Rx(-S[q + 'h'] * D)), p: [c0[0] + p[0], lerp((j.anA[1] + j.anB[1]) / 2, v[1], Math.cos((S[q + 'w'] + S.yaw) / 2 * D)) - S[q + 'l'] * cm + (p[2] - v[2]) * 0.09 - S[q + 'h'] * 0.09 * cm, p[2]], up: S[q + 'l'] } }
    const fA = foot('A', -1), fB = foot('B', 1), pR = mm(mm(Ry((S.yaw + S.py) * D), Rz(S.pr * D)), Rx(S.pp * D)); let q = V.add(c0, [S.x * cm, S.y * cm, 0])
    // 디딘 발이 땅에 닿도록 골반 높이를 맞춤(발을 드는 동안 튀지 않게 드는 높이에 따라 서서히 놓음)
    const smax = (a, b, k) => (a + b + Math.sqrt((a - b) ** 2 + k * k)) / 2; let need = []; for (const [k, f] of [['A', fA], ['B', fB]]) { const l = (V.len(V.sub(j['kn' + k], j['hip' + k])) + V.len(V.sub(j['an' + k], j['kn' + k]))) * lerp(0.9992, 0.984, S.live ?? 0), h = V.add(q, mv(pR, V.sub(j['hip' + k], c0))), d = V.sub(f.p, h), r = l * l - d[0] * d[0] - d[2] * d[2]; need.push(d[1] - Math.sqrt(Math.max(1, r))) } const z0 = 0.3 * cm, low = smax(smax(need[0], need[1], 1.2 * cm), 0, z0) - (this.low0 ?? 0) * (1 - (S.live ?? 0)); this.low0 ??= low; q = V.add(q, [0, low, 0]); this.drop = low / cm
    const P = (O.pelvis = bone(pR, c0, q)), yw = tri('cy', 'sy', [0.25, 0.35, 0.4]), rl = tri('cr', 'sr', [0.38, 0.34, 0.28]), pt = tri('cp', 'sp', [0.3, 0.35, 0.35]), seg = (i) => mm(mm(Ry(yw[i] * D), Rz(rl[i] * D)), Rx(pt[i] * D))
    O.sp1 = after(P, seg(0), j.sp1); O.sp2 = after(O.sp1, seg(1), j.sp2); const C = (O.chest = after(O.sp2, seg(2), j.chest)); C.t = V.add(C.t, [0, -(S.br ?? 0) * cm, 0])
    const hd = (k) => mm(mm(Ry(S.hy * k * D), Rz(S.hr * k * D)), Rx(S.hp * k * D)); O.neck = after(C, hd(0.42), j.neck); O.head = after(O.neck, hd(0.58), j.head)
    F.sp1 = Math.abs(yw[0]) * 0.03 + Math.abs(rl[0]) * 0.1 + Math.abs(S.pr) * 0.05; F.sp2 = Math.abs(yw[1]) * 0.03 + Math.abs(rl[1]) * 0.12; F.chest = Math.abs(yw[2]) * 0.02 + Math.abs(rl[2]) * 0.05; this.twist = S.cy
    const two = (h, t, r0, r1, r2, pole, base1, base2, k1 = 1, k2 = 1, lim = 138) => { const sf = lerp(0.9999, 0.985, S.live ?? 0) // 두 마디 뼈: 끝점을 맞추고 가운데 관절을 구함
      const st = (a, b, k) => { const u = V.n(V.sub(b, a)), o = []; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) o.push((x === y ? 1 : 0) + (k - 1) * u[x] * u[y]); return o }, l1 = V.len(V.sub(r1, r0)) * k1, l2 = V.len(V.sub(r2, r1)) * k2; let d = V.sub(t, h), L = V.len(d); const dir = V.k(d, 1 / (L || 1)), mx = l1 + l2 - 1e-3; L = L > mx * sf ? mx * (sf + (1 - sf) * (1 - Math.exp(-(L / mx - sf) / (1 - sf)))) : smax(L, Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(lim * D)), 2.5 * cm) // 다 펴질 때 덜컥 잠기지 않고, 사람이 접을 수 있는 데까지만 접힘
      const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a)), pp = V.n(V.sub(pole, V.k(dir, V.dot(pole, dir)))), k = V.add(h, V.add(V.k(dir, a), V.k(pp, hh))), e = V.add(h, V.k(dir, L)), R1 = mm(swing(mv(base1, V.sub(r1, r0)), V.sub(k, h)), base1), R2 = mm(swing(mv(base2, V.sub(r2, r1)), V.sub(e, k)), base2)
      return { A: bone(k1 === 1 ? R1 : mm(R1, st(r0, r1, k1)), r0, h), B: bone(k2 === 1 ? R2 : mm(R2, st(r1, r2, k2)), r1, k), R1, R2, k, e, miss: V.len(V.sub(t, e)) / cm, bend: Math.acos(cl(V.dot(V.n(V.sub(k, h)), V.n(V.sub(e, k))), -1, 1)) / D } }
    /** 접힌 관절의 가운데: 두 뼈의 중간 회전 + 접힌 만큼 살짝 부풀려 굵기가 줄지 않게 */
    const half = (R1, R2, r, p, k = 0.1, t = 0.5) => { const a = angleOf(R1, R2), g = 1 + k * Math.sin(a / 2) ** 2; return bone(slerp(R1, R2, t).map((v) => v * g), r, p) }
    const perp = (a, b, c) => { const d = V.n(V.sub(c, a)), v = V.sub(b, a); return V.sub(v, V.k(d, V.dot(v, d))) }; this.legs = {}; this.arms = {}
    for (const [k, f, s] of [['A', fA, -1], ['B', fB, 1]]) {
      const lk = k.toLowerCase(), h = on(P, j['hip' + k]), rest = perp(j['hip' + k], j['kn' + k], j['an' + k]), l0 = V.len(V.sub(j['an' + k], j['hip' + k])), m = Math.max(sm(0, 0.7, S.live ?? 0), sm(0.02, 0.3, (l0 - V.len(V.sub(f.p, h))) / cm)), // 움직이는 동안 무릎은 발끝 쪽으로
         ya = Ry(lerp(S.yaw + S.py, S[lk + 'w'] + S[lk + 't'] * 0.5, 0.45) * D), pole = V.add(V.k(mv(ya, V.n(V.add(rest, [0, 0, 0.001]))), 1 - m), V.k(mv(f.flat, [s * 0.14, 0, 1]), m + 0.02)), Yf = Ry((S[lk + 'w'] + S[lk + 't'] * 0.6) * D)
      const r = two(h, f.p, j['hip' + k], j['kn' + k], j['an' + k], pole, ya, Yf); O['leg' + k] = r.A; O['sh' + k] = r.B; O['hi' + k] = half(pR, r.R1, j['hip' + k], h, 0.06); O['kn' + k] = half(r.R1, r.R2, j['kn' + k], r.k, 0.08)
      const tn = (1 - Math.cos((S[lk + 'w'] + S[lk + 't']) * D)) / 2, fx = lerp(1, Math.min(1, 10 / this.fw[k === 'A' ? 0 : 1]), sm(0.1, 0.8, tn)), sc = [fx, 0, 0, 0, 1, 0, 0, 0, 1], Fb = (O['ft' + k] = bone(mm(f.R, sc), j['an' + k], r.e)); O['to' + k] = bone(mm(slerp(f.R, f.flat, f.up > 2 ? 0.5 : 1), sc), j['ball' + k], on(Fb, j['ball' + k]))
      F['kn' + k] = r.bend / 60; F['hi' + k] = angleOf(pR, r.R1) / D / 40; F['leg' + k] = F['hi' + k] * 0.4; F['sh' + k] = F['kn' + k] * 0.25; this.legs[k] = { h, k: r.k, e: r.e, bend: r.bend, miss: r.miss, up: f.up }
    }
    for (const [k, s, W] of [['A', -1, 0], ['B', 1, 1]]) {
      const lk = k.toLowerCase(), w = S['h' + lk], pk = S['p' + lk], cw = S['c' + lk], rw = S['r' + lk], dw = S['d' + lk], sw = S['s' + lk], ot = S['o' + lk], eb = S['e' + lk], up = S['n' + lk], all = cl(w + pk + cw + rw + dw)
      // 빗장뼈: 팔을 들수록 어깨도 따라 올라감
      const cv = V.sub(j['sh' + k], j['cl' + k]), raise = (up * cm + rw * 2.2 * cm) / Math.max(1, V.len(cv)), Cl = (O['cl' + k] = after(C, mm(Rz(-s * raise), Ry(-s * (cw * 7 + rw * 5) * D)), j['cl' + k])), h = on(Cl, j['sh' + k])
      const R = mm(C.R, mm(Rx(sw * D), Rz(-s * ot * D))), tn = (1 - Math.cos(S.yaw * D)) / 2, va = V.sub(j['el' + k], j['sh' + k]), vf = mv(Rx(eb * D), V.sub(j['wr' + k], j['el' + k])), arm = V.add(V.add(va, vf), [s * 3 * cm * tn, 0, -j['wr' + k][2] * 0.9 * tn]), r0 = V.add(h, mv(R, arm)), rp = mv(R, V.n(V.add(V.add(V.k(perp(j['sh' + k], j['el' + k], j['wr' + k]), 1 / cm), [0, 0, 1e-3]), [s * 0.6 * (S.live ?? 0), 0, -0.2 * eb - 2.5 * (S.live ?? 0)])))
      const d2 = (x, y) => this.depth(x, y), hx = this.ww[W] + s * 3.2 * cm, T1 = on(P, [hx, this.wy + 1 * cm, 5 * cm]), px2 = lerp(this.hw[W], c0[0], 0.3), T2 = on(P, [px2, c0[1] - 4 * cm, d2(px2, c0[1] - 4 * cm) - this.wrR[W] - 1.2 * cm])
      const cx = j.neck[0] + s * 0.13 * this.T, cyy = j.hip[1] - 0.66 * this.T, T3 = on(C, [cx, cyy, d2(cx, cyy) + this.wrR[W] + 1.5 * cm]), hw = this.headW ?? 8 * cm, at4 = (f) => on(O.head, [this.J.chin.x + s * (hw + 5 * cm), lerp(this.J.chin.y, this.J.top ?? this.J.chin.y - 22 * cm, f), 7 * cm]), T4 = (() => { const a = at4(0.66), b = at4(0.3), c = at4(1.02), l1 = Math.max(V.len(V.sub(j['el' + k], j['sh' + k])), this.tall * cm * 0.172), l2 = Math.max(V.len(V.sub(j['wr' + k], j['el' + k])), this.tall * cm * 0.15), R0 = (l1 + l2) * 0.975, Rm = Math.sqrt(l1 * l1 + l2 * l2 - 1.486 * l1 * l2) + 1.6 * cm, ds = (q) => V.len(V.sub(q, h)), da = ds(a), lo = cl((da - R0) / Math.max(1e-3, da - ds(b))), up = cl((Rm - da) / Math.max(1e-3, ds(c) - da)); return V.mix(V.mix(a, b, lo), c, up) })() // 팔이 짧으면 귀 옆, 길면 정수리 쪽 머리를 쓸어 넘김
      let t = r0, pole = rp; const go = (T, pl, a) => { t = V.mix(t, T, a); pole = V.add(V.k(pole, 1 - a), V.k(mv(C.R, pl), a)) }; go(T1, [s, 0.1, -0.35], w); go(T2, [s * 0.75, 0, -0.7], pk); go(T3, [s * 0.9, 0.75, 0.1], cw); go(T4, [s, 0.45, 0.25], rw); { const x = j.neck[0] + s * 3.5 * cm, y = c0[1] - 1 * cm; go(on(P, [x, y, -d2(x, y) * 0.95 - this.wrR[W] - 1.5 * cm]), [s * 0.8, 0.1, -0.75], dw) }
      const arc = (a) => Math.sin(Math.PI * cl(a)); t = V.add(t, mv(P.R, [s * cm * (5 * arc(w + pk) + 3 * arc(cw) + 12 * arc(rw) + 9 * arc(dw)), 0, cm * (3 * arc(w + pk) + 9 * arc(cw) + 11 * arc(rw) - 4 * arc(dw))])) // 몸을 뚫고 지나가지 않게 바깥으로 돌아서 감
      const base = mm(Cl.R, mm(Rx(sw * 0.8 * D), Rz(-s * ot * D))), L0 = this.tall * cm, kk = (a, b, r) => lerp(1, cl(L0 * r / V.len(V.sub(j[b + k], j[a + k])), 1, 1.7), all), k1 = kk('sh', 'el', 0.172), k2 = kk('el', 'wr', 0.15), ik = (t) => two(h, t, j['sh' + k], j['el' + k], j['wr' + k], pole, base, base, k1, k2)
      let r = ik(t); for (let it = 0; it < 2; it++) { const d = this.clear(O, r.k, r.e, k, s, (1 - pk) * (1 - dw)); if (V.len(d) < 0.02 * cm) break; t = V.add(t, d); r = ik(t) } // 팔이 몸통에 파묻히면 밖으로 밀어냄
      O['ua' + k] = r.A; O['fa' + k] = r.B; O['el' + k] = half(r.R1, r.R2, j['el' + k], r.k, 0.12)
      // 손목: 손가락 방향과 손등 방향을 맞춤
      const d0 = V.n(V.sub(j['wr' + k], j['el' + k])), f0 = mm(swing(mv(base, d0), mv(r.R2, d0)), base), fd = mv(r.R2, d0)
      const t1 = (u) => { const X = V.n(u); return X }, turnTo = (o, dir, bk, a) => { const X = t1(dir), cur = mv(f0, d0), sw = angleOf(I3, swing(cur, X)), lim = Math.min(1, 75 * D / Math.max(1e-3, sw)), Q = slerp(I3, swing(cur, X), a * lim), Xn = mv(Q, cur), z1 = mv(Q, mv(f0, z0)), zb = V.n(V.sub(bk, V.k(Xn, V.dot(bk, Xn)))), za = V.n(V.sub(z1, V.k(Xn, V.dot(z1, Xn)))); let p = Math.atan2(V.dot(Xn, V.x(za, zb)), V.dot(za, zb)) / D; const c = -s * 35; p = ((p - c + 540) % 360) - 180 + c; this.phi = p; const L = 95, e = Math.abs(p); p = Math.sign(p) * (e > L ? L + 12 * (1 - Math.exp(-(e - L) / 30)) : e); return mm(axis(Xn, p * a * D), mm(Q, f0)) }, z0 = V.n(V.sub([0, 0, 1], V.k(d0, d0[2])))
      let H = f0; for (const [a, dir, bk] of [[w, mv(P.R, [-s * 0.45, 0.8, 0.45]), mv(P.R, [s * 0.75, 0, 0.66])], [pk, V.add(fd, mv(P.R, [0, 0.4, 0])), mv(P.R, [s * 0.5, 0, 0.87])], [cw, V.add(V.k(fd, 0.9), mv(C.R, [-s * 0.55, -0.5, 0.12])), mv(C.R, [s * 0.3, 0.1, 0.95])], [dw, V.add(V.k(fd, 0.6), mv(P.R, [-s * 0.5, 0.3, 0])), mv(P.R, [0, 0, 1])], [rw, V.add(V.k(fd, 0.5), mv(O.head.R, [-s * 0.35, -0.75, -0.4])), mv(O.head.R, [s * 0.95, 0, 0.3])]]) if (a > 0) H = turnTo(H, dir, bk, cl(a)) // 손목은 75도, 아래팔 비틀림은 95도쯤까지만
      const Hd = (O['hand' + k] = bone(H, j['wr' + k], r.e)), fr = mm(swing(mv(H, d0), fd), H); O['tw' + k] = bone(mm(slerp(r.R2, fr, 0.55), I3), j['wr' + k], r.e)
      // 손가락: 마디 셋이 차례로 접힘(새끼손가락 쪽이 조금 더)
      const g = S['g' + lk], fx2 = V.n(j['n' + k]), cu = (o, p, a) => after(o, axis(fx2, a * D * -s), p); for (let f = 1; f <= 4; f++) { const e = 0.82 + f * 0.09, a = cu(Hd, j[`f${k}${f}1`], (3 + 52 * g) * e), b = cu(a, j[`f${k}${f}2`], (4 + 70 * g) * e), c = cu(b, j[`f${k}${f}3`], (2 + 42 * g) * e); O[`f${k}${f}1`] = a; O[`f${k}${f}2`] = b; O[`f${k}${f}3`] = c } O[`th${k}1`] = cu(Hd, j[`th${k}1`], 10 * g); O[`th${k}2`] = cu(O[`th${k}1`], j[`th${k}2`], 24 * g)
      F['el' + k] = r.bend / 55; F['ua' + k] = F['el' + k] * 0.25 + cl(angleOf(C.R, r.R1) / D / 90) * 0.35; F['fa' + k] = F['el' + k] * 0.3; F['cl' + k] = cl(angleOf(C.R, r.R1) / D / 80) * 0.8; this.arms[k] = { h, k: r.k, e: r.e, bend: r.bend, miss: all > 0.99 ? r.miss : 0, rest: r0, turn: angleOf(fr, r.R2) / D, phi: this.phi, tip: on(O[`f${k}23`], V.add(j[`f${k}23`], V.k(d0, 2 * cm))) }
      if (k === 'B') O.bag = bone(mm(Ry((S.yaw + S.py * 0.5) * D), Rz(-S.sb * 0.25 * D)), j.wrB, r.e)
    }
    // 옷자락과 머리카락은 조금 늦게 따라옴
    const yawC = S.yaw + S.py, yawH = S.yaw + S.py + S.cy + S.hy, spring = (z, to, k, c) => { if (dt <= 0) { z[0] = to; z[1] = 0; return to } let n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; while (n--) { z[1] += (k * (to - z[0]) - c * z[1]) * h; z[0] += z[1] * h } return z[0] }
    const cy = spring(this.sp.cy, yawC + view, 62, 7.5), cx = spring(this.sp.cx, S.x, 55, 6), hy = spring(this.sp.hy, yawH + view, 80, 11), lag = cl(cy - yawC - view, -30, 30)
    O.cloth = bone(mm(Ry((yawC + lag * 1.2) * D), Rz((S.pr * 0.4 + cl(cx - S.x, -5, 5) * 0.9) * D)), c0, V.add(q, [(cx - S.x) * cm * 0.8, 0, 0])); O.hair = bone(mm(Ry((yawH + cl(hy - yawH - view, -24, 24)) * D), Rz(S.hr * 0.3 * D)), j.neck, on(C, j.neck)); this.wave = [lag / 30, (cx - S.x) / 5]
    this.feet = [fA, fB].map((f) => ({ p: f.p.slice(), up: f.up }))
    if (view) { const Q = Ry(view * D), c = [c0[0], 0, 0]; for (const k in O) { const b = O[k]; b.R = mm(Q, b.R); b.t = V.add(mv(Q, V.sub(b.t, c)), c) } const tp = (p) => V.add(mv(Q, V.sub(p, c)), c); for (const o of [this.legs, this.arms]) for (const k in o) for (const q of ['h', 'k', 'e', 'rest', 'tip']) if (o[k][q]) o[k][q] = tp(o[k][q]); for (const f of this.feet) f.p = tp(f.p) }
    return O
  }
}
