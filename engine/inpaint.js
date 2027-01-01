// 사람을 지운 자리를 주변 배경의 조각으로 채움: 문틀, 마루결, 벽 무늬가 흐려지지 않고 이어지게
import { clamp } from './px.js'

function shrink(d, hole, w, h, W, H) { // 평균으로 줄이기(구멍은 빼고)
  const c = new Float32Array(W * H * 3), m = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)), y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H)); let r = 0, g = 0, b = 0, q = 0, t = 0
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = v * w + u; t++; if (hole[i]) continue; q++; r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2] }
    const j = y * W + x; if (q < t * 0.999) m[j] = 1; if (q) { c[j * 3] = r / q; c[j * 3 + 1] = g / q; c[j * 3 + 2] = b / q }
  }
  return { c, m, w: W, h: H }
}

/** 두 자리(a, b) 둘레 7×7칸의 색 차이. 높이가 많이 다른 곳(벽과 바닥)은 덜 씀. lim을 넘으면 그만 셈 */
function match(c, wt, W, H, a, b, lim) {
  const ay = a / W | 0, ax = a - ay * W, by = b / W | 0, bx = b - by * W; let s = Math.abs(ay - by) * 9000 / H + Math.abs(ax - bx) * 1500 / W; const y0 = ay < 3 ? 0 : ay - 3, y1 = ay + 3 >= H ? H - 1 : ay + 3, x0 = ax < 3 ? 0 : ax - 3, x1 = ax + 3 >= W ? W - 1 : ax + 3, D = b - a
  for (let y = y0; y <= y1; y++) { for (let p = y * W + x0, e = y * W + x1; p <= e; p++) { const i = p * 3, j = (p + D) * 3, r = c[i] - c[j], g = c[i + 1] - c[j + 1], q = c[i + 2] - c[j + 2]; s += (r * r + g * g + q * q) * wt[p] } if (s > lim) return s }
  return s
}

/** d: 사진(RGBA), hole: 1이면 지울 자리, rough: 처음 채움(0~1 RGB) → 구멍을 채운 RGB(0~1). 넓이가 작으면 null */
export function inpaint(d, hole, rough, w, h) {
  let cnt = 0; for (let i = 0; i < hole.length; i++) cnt += hole[i]; if (cnt < 50 || cnt > w * h * 0.8) return null
  const top = Math.min(1, 330 / Math.max(w, h)), L = []; for (let s = top; Math.max(w, h) * s > 50 && L.length < 4; s *= 0.5) L.unshift(shrink(d, hole, w, h, Math.round(w * s), Math.round(h * s)))
  const R = 3; let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  let P = null, N = null; const E7 = Float64Array.from({ length: 49 }, (_, k) => Math.exp(-((k % 7 - 3) ** 2 + ((k / 7 | 0) - 3) ** 2) / 5))
  for (const [li, l] of L.entries()) {
    const { c, m, w: W, h: H } = l, n = W * H, ok = new Uint8Array(n), use = new Uint8Array(n), T = []
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let bad = x < R || y < R || x >= W - R || y >= H - R, near = false; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X]) near = true } const i = y * W + x; if (!bad && !near) ok[i] = 1; if (near) { use[i] = 1; T.push(i) } }
    const src = []; for (let i = 0; i < n; i++) if (ok[i]) src.push(i); if (src.length < 40) { if (li === L.length - 1) return null; continue }
    for (let i = 0; i < n; i++) if (m[i]) { const x = i % W, y = i / W | 0; if (P) { const X = Math.min(P.w - 1, x * P.w / W | 0), Y = Math.min(P.h - 1, y * P.h / H | 0), j = (Y * P.w + X) * 3; c[i * 3] = P.c[j]; c[i * 3 + 1] = P.c[j + 1]; c[i * 3 + 2] = P.c[j + 2] } else { const j = (Math.min(h - 1, y * h / H | 0) * w + Math.min(w - 1, x * w / W | 0)) * 3; for (let k = 0; k < 3; k++) c[i * 3 + k] = rough[j + k] * 255 } }
    const wt = new Float64Array(n); for (let i = 0; i < n; i++) wt[i] = m[i] ? 0.6 : 1.6; const cost = (a, b, lim) => match(c, wt, W, H, a, b, lim)
    const nn = new Int32Array(n).fill(-1), co = new Float32Array(n).fill(1e12)
    for (const i of T) { const x = i % W, y = i / W | 0; let b = -1; if (N) { const X = Math.min(N.w - 1, x * N.w / W | 0), Y = Math.min(N.h - 1, y * N.h / H | 0), q = N.nn[Y * N.w + X]; if (q >= 0) { const bx = clamp(Math.round((q % N.w) * W / N.w + x - X * W / N.w), R, W - R - 1), by = clamp(Math.round((q / N.w | 0) * H / N.h + y - Y * H / N.h), R, H - R - 1); if (ok[by * W + bx]) b = by * W + bx } } if (b < 0) for (let t = 0; t < 12 && b < 0; t++) { const Y = clamp(y + Math.round((rnd() - 0.5) * H * 0.12), R, H - R - 1), X = Math.floor(rnd() * W); if (ok[Y * W + X]) b = Y * W + X } if (b < 0) b = src[Math.floor(rnd() * src.length)]; nn[i] = b }
    const EM = li === L.length - 1 ? 2 : 5
    for (let e = 0; e < EM; e++) {
      for (const i of T) co[i] = cost(i, nn[i], 1e12)
      for (let it = 0; it < (e ? 2 : 4); it++) { const rev = it & 1, D = rev ? -1 : 1; for (let z = rev ? T.length - 1 : 0; z >= 0 && z < T.length; z += D) { const i = T[z], x = i % W, y = i / W | 0; for (let h = 0; h < 2; h++) { const j = h ? i - D * W : i - D, dx = h ? 0 : D, dy = h ? D : 0; if (j < 0 || j >= n || nn[j] < 0) continue; const bx = nn[j] % W + dx, by = (nn[j] / W | 0) + dy; if (bx < 0 || by < 0 || bx >= W || by >= H) continue; const b = by * W + bx; if (!ok[b] || b === nn[i]) continue; const s = cost(i, b, co[i]); if (s < co[i]) { co[i] = s; nn[i] = b } } const cx = nn[i] % W, cy = nn[i] / W | 0; for (let r = Math.max(W, H) * 0.5; r >= 1; r *= 0.4) { const bx = Math.round(cx + (rnd() * 2 - 1) * r), by = Math.round(cy + (rnd() * 2 - 1) * r * 0.6); if (bx < 0 || by < 0 || bx >= W || by >= H) continue; const b = by * W + bx; if (!ok[b]) continue; const s = cost(i, b, co[i]); if (s < co[i]) { co[i] = s; nn[i] = b } } } }
      const a = new Float32Array(n * 3), q = new Float32Array(n); for (let z = 0; z < T.length; z++) { const i = T[z]; const x = i % W, y = i / W | 0, bx = nn[i] % W, by = nn[i] / W | 0, g = 1 / (1 + co[i] / 6000); for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (!m[j]) continue; const k = ((by + v) * W + bx + u) * 3, f = g * E7[(v + 3) * 7 + u + 3]; a[j * 3] += c[k] * f; a[j * 3 + 1] += c[k + 1] * f; a[j * 3 + 2] += c[k + 2] * f; q[j] += f } }
      for (let i = 0; i < n; i++) if (m[i] && q[i] > 0) for (let k = 0; k < 3; k++) c[i * 3 + k] = a[i * 3 + k] / q[i]
    }
    P = l; N = { nn, w: W, h: H }
  }
  if (!N) return null
  // 원래 크기: 찾은 짝의 자리에서 원본 화소를 그대로 가져와 겹쳐 섞음
  const out = new Float32Array(w * h * 3), W = N.w, H = N.h, sx = w / W, sy = h / H
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!hole[i]) { out[i * 3] = d[i * 4] / 255; out[i * 3 + 1] = d[i * 4 + 1] / 255; out[i * 3 + 2] = d[i * 4 + 2] / 255; continue }
    const fx = (x + 0.5) / sx - 0.5, fy = (y + 0.5) / sy - 0.5, X0 = Math.floor(fx), Y0 = Math.floor(fy); let r = 0, g = 0, b = 0, q = 0
    for (let v = -1; v <= 2; v++) for (let u = -1; u <= 2; u++) { const X = X0 + u, Y = Y0 + v; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const t = N.nn[Y * W + X]; if (t < 0) continue; const SX = Math.round(x + ((t % W) - X) * sx), SY = Math.round(y + ((t / W | 0) - Y) * sy); if (SX < 0 || SY < 0 || SX >= w || SY >= h) continue; const j = SY * w + SX; if (hole[j]) continue; const f = Math.exp(-((X - fx) ** 2 + (Y - fy) ** 2) * 1.1); r += d[j * 4] * f; g += d[j * 4 + 1] * f; b += d[j * 4 + 2] * f; q += f }
    if (q > 0) { out[i * 3] = r / q / 255; out[i * 3 + 1] = g / q / 255; out[i * 3 + 2] = b / q / 255 } else for (let k = 0; k < 3; k++) out[i * 3 + k] = rough[i * 3 + k] }
  return out
}
