// 입은 사진에서 소매와 몸통의 경계 찾기
// 자세 인식은 마네킹이나 어두운 옷에서 팔꿈치를 몸통 안쪽으로 잘못 짚는 일이 잦음. 그러면 주머니나 앞판이 소매로 잘려 나가므로,
// 팔과 몸통 사이의 어두운 골(또는 틈)을 사진에서 직접 따라가 경계를 정함. 확실하지 않으면 null 을 돌려 원래 방식을 씀
import { box, plane, clamp } from './px.js'

/** k: -1 왼쪽, 1 오른쪽. ya~yb: 겨드랑이~밑단, sw: 어깨너비(px), tx: 어깨 끝 x, own: 안감을 비운 뒤의 옷, arm: 자세 인식이 짚은 팔의 x(y) */
export function armSeam(lum, al, w, h, k, ya, yb, sw, tx, own, arm) {
  ya = Math.round(ya); yb = Math.min(h - 1, Math.round(yb)); const N = yb - ya + 1; if (N < 24 || sw < 24) return null
  const e = new Float32Array(h).fill(-1)
  for (let y = ya; y <= yb; y++) { if (k < 0) { for (let x = 0; x < w; x++) if (al[y * w + x] > 0.5) { e[y] = x; break } } else for (let x = w - 1; x >= 0; x--) if (al[y * w + x] > 0.5) { e[y] = x; break } if (e[y] < 0) { yb = y - 1; break } }
  const D = Math.max(3, Math.round(N * 0.025)); let ye = yb // 소매 끝: 바깥 윤곽이 안으로 꺾이는 줄
  for (let y = Math.round(ya + N * 0.4); y <= yb - D; y++) if ((e[y - D] - e[y + D]) * k > sw * 0.09) { ye = y; break }
  const M = ye - ya + 1; if (M < 20) return null
  const lo = Math.round(sw * 0.09), hi = Math.round(sw * 0.5), K = hi - lo + 1, wide = box(lum, w, h, Math.max(3, Math.round(sw * 0.045))), fine = box(lum, w, h, 1), near = plane(w * h); for (let i = 0; i < near.length; i++) near[i] = al[i] > 0.5 && own[i] < 0.5 ? 0 : 1; near.set(box(near, w, h, Math.max(2, Math.round(sw * 0.035))))
  const val = (x, y) => { if (x < 2 || x >= w - 2) return -1; const i = y * w + x; if (al[i] < 0.5) return 1; if (near[i] < 0.96) return -1; // 앞이 열린 자리(안에 입은 옷)는 소매 경계가 아님
    return clamp((wide[i] - fine[i]) / (wide[i] * 0.5 + 0.055), -0.5, 1) + 0.35 * clamp(Math.abs(fine[i + 2] - fine[i - 2]) / (wide[i] * 0.6 + 0.063)) }
  // 바깥 윤곽에서 안쪽으로 t 만큼 들어간 곳을 위에서 아래로 이어 감(동적 계획법)
  // 기대 폭: 바깥 윤곽에서 팔 중심까지의 두 배. 팔 중심이 너무 안쪽이면 자세가 틀린 것이므로 보통 소매 폭을 씀
  const cen = (y) => { const q = 2 * (arm(y) - e[y]) * -k / sw; return q > 0.06 && q < 0.45 ? q : 0.25 }
  const V = new Float32Array(M * K), B = new Int16Array(M * K); let C = new Float32Array(K)
  for (let r = 0; r < M; r++) { const y = ya + r, E = e[y], c = cen(y); for (let t = 0; t < K; t++) { const x = Math.round(E - k * (lo + t)), f = (lo + t) / sw; V[r * K + t] = val(x, y) - 6 * Math.max(0, f - c - 0.08) - 1.5 * Math.max(0, c - 0.1 - f) - (r < M * 0.12 ? 0.5 * Math.abs(x - (tx - k * sw * 0.05)) / sw : 0) } }
  for (let t = 0; t < K; t++) C[t] = V[t]
  for (let r = 1; r < M; r++) { const sh = Math.round((e[ya + r] - e[ya + r - 1]) * k), N2 = new Float32Array(K); for (let t = 0; t < K; t++) { let b = -1e9, j = t; for (let q = -2; q <= 2; q++) { const z = t - sh + q; if (z < 0 || z >= K) continue; const v = C[z] - Math.abs(q) * 0.16; if (v > b) { b = v; j = z } } N2[t] = b + V[r * K + t]; B[r * K + t] = j } C = N2 }
  let t = 0; for (let q = 1; q < K; q++) if (C[q] > C[t]) t = q
  const X = new Float32Array(h); let on = 0, s = 0; for (let r = M - 1; r >= 0; r--) { const y = ya + r, v = val(Math.round(e[y] - k * (lo + t)), y); X[y] = e[y] - k * (lo + t); s += v; if (v > 0.1) on++; t = B[r * K + t] }
  if ((X[Math.min(ye, ya + 3)] - X[ye - 2]) * k > sw * 0.14) return null // 앉거나 손을 모아 팔이 몸통 앞을 가린 자세: 몸통 옆선은 이 선이 아님
  return s / M > 0.55 && on / M > 0.85 ? { X, e, ya, ye, conf: s / M } : null
}
