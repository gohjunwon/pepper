// 픽셀 계산 도구. 층(layer)은 미리 곱한 RGBA(0~1) Float32Array
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-6)); return t * t * (3 - 2 * t) }
export const plane = (n, v = 0) => { const p = new Float32Array(n); if (v) p.fill(v); return p }

export function lum(d, n) { const o = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) o[i] = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) / 255; return o }

let T0 = new Float32Array(0) // 계산 도중에만 쓰는 자리(다시 씀)
/** 상자 흐림. area: [첫 줄, 끝 줄, 첫 칸, 끝 칸] 안만 계산함(그 밖은 모두 0인 그림일 때) */
export function box(src, W, H, r, area) {
  r = Math.max(1, Math.round(r))
  const n = src.length, N = 2 * r + 1, o = new Float32Array(n); if (T0.length < n) T0 = new Float32Array(n); const t = T0
  const ya = area ? area[0] : 0, yb = area ? area[1] : H, xa = area ? area[2] : 0, w = (area ? area[3] : W) - xa, h = yb - ya; if (w < 1 || h < 1) return o
  const x1 = Math.min(w, r + 1), x2 = Math.max(x1, w - r - 1)
  for (let y = ya; y < yb; y++) {
    const k = y * W + xa, e = k + w - 1, a = src[k], b = src[e]; let s = 0, x = 0
    for (let q = -r; q <= r; q++) s += q < 0 ? a : q < w ? src[k + q] : b
    for (; x < x1; x++) { t[k + x] = s / N; s += (x + r + 1 < w ? src[k + x + r + 1] : b) - a }
    for (let i = k + x, z = k + x2; i < z; i++) { t[i] = s / N; s += src[i + r + 1] - src[i - r] }
    for (x = x2 > x ? x2 : x; x < w; x++) { t[k + x] = s / N; s += b - src[k + x - r] }
  }
  const col = new Float32Array(w), K = ya * W + xa
  for (let y = -r; y <= r; y++) { const k = K + (y < 0 ? 0 : y > h - 1 ? h - 1 : y) * W; for (let x = 0; x < w; x++) col[x] += t[k + x] }
  for (let y = 0; y < h; y++) {
    const k = K + y * W, a = K + Math.min(h - 1, y + r + 1) * W, b = K + Math.max(0, y - r) * W
    for (let x = 0; x < w; x++) { const c = col[x]; o[k + x] = c / N; col[x] = c + (t[a + x] - t[b + x]) }
  }
  return o
}
export const blur = (s, w, h, r) => box(box(s, w, h, r), w, h, r)

/** 사진의 실제 윤곽을 따라 마스크 가장자리를 다듬음(guided filter) */
export function guided(I, p, w, h, r, eps, G = guide(I, w, h, r), area = null) {
  const n = w * h, ip = new Float32Array(n), { mI, mii } = G, [ya, yb, xa, xb] = area ?? [0, h, 0, w]
  for (let y = ya; y < yb; y++) for (let i = y * w + xa, e = y * w + xb; i < e; i++) ip[i] = I[i] * p[i]
  const mp = box(p, w, h, r, area), mip = box(ip, w, h, r, area), a = ip, b = mp
  for (let y = ya; y < yb; y++) for (let i = y * w + xa, e = y * w + xb; i < e; i++) { const m = mI[i], q = mp[i]; a[i] = (mip[i] - m * q) / (mii[i] - m * m + eps); b[i] = q - a[i] * m }
  const ma = box(a, w, h, r, area), mb = box(b, w, h, r, area)
  for (let y = ya; y < yb; y++) for (let i = y * w + xa, e = y * w + xb; i < e; i++) { const v = ma[i] * I[i] + mb[i]; mb[i] = v < 0 ? 0 : v > 1 ? 1 : v }
  return mb
}
/** 같은 사진으로 여러 마스크를 다듬을 때 한 번만 계산해 함께 쓰는 값 */
export function guide(I, w, h, r) { const ii = new Float32Array(w * h); for (let i = 0; i < ii.length; i++) ii[i] = I[i] * I[i]; return { mI: box(I, w, h, r), mii: box(ii, w, h, r) } }

export function resizePlane(s, w, h, W, H) {
  const o = new Float32Array(W * H), fx = w / W, fy = h / H, X0 = new Int32Array(W), X1 = new Int32Array(W), Q = new Float64Array(W)
  for (let x = 0; x < W; x++) { const u = clamp((x + 0.5) * fx - 0.5, 0, w - 1); X0[x] = u | 0; X1[x] = Math.min(w - 1, X0[x] + 1); Q[x] = u - X0[x] }
  for (let y = 0; y < H; y++) {
    const v = clamp((y + 0.5) * fy - 0.5, 0, h - 1), y0 = v | 0, A = y0 * w, B = Math.min(h - 1, y0 + 1) * w, b = v - y0, k = y * W
    for (let x = 0; x < W; x++) { const x0 = X0[x], x1 = X1[x], a = Q[x]; o[k + x] = (s[A + x0] * (1 - a) + s[A + x1] * a) * (1 - b) + (s[B + x0] * (1 - a) + s[B + x1] * a) * b }
  }
  return o
}

/** 아는 색만 가지고 빈 곳을 부드럽게 채움(피라미드 확산). weight: 아는 정도 0~1. 결과 RGB 0~1 */
export function fill(d, weight, w, h) {
  const lv = [], n = w * h
  const c = new Float32Array(n * 4)
  for (let i = 0, j = 0; i < n; i++, j += 4) { const a = weight[i]; if (!a) continue; c[j] = d[j] / 255 * a; c[j + 1] = d[j + 1] / 255 * a; c[j + 2] = d[j + 2] / 255 * a; c[j + 3] = a }
  lv.push([c, w, h])
  while (lv.at(-1)[1] > 2 && lv.at(-1)[2] > 2) {
    const [s, sw, sh] = lv.at(-1), W = (sw + 1) >> 1, H = (sh + 1) >> 1, o = new Float32Array(W * H * 4)
    for (let y = 0, i = 0; y < sh; y++) { const J = (y >> 1) * W; for (let x = 0; x < sw; x++, i += 4) { const j = (J + (x >> 1)) * 4; o[j] += s[i]; o[j + 1] += s[i + 1]; o[j + 2] += s[i + 2]; o[j + 3] += s[i + 3] } }
    for (let j = 0; j < o.length; j += 4) { const a = o[j + 3]; if (a > 1) { const m = 1 / a; o[j] *= m; o[j + 1] *= m; o[j + 2] *= m; o[j + 3] *= m } }
    lv.push([o, W, H])
  }
  for (let l = lv.length - 2; l >= 0; l--) {
    const [s, sw, sh] = lv[l], [p, pw, ph] = lv[l + 1], X0 = new Int32Array(sw), X1 = new Int32Array(sw), Q = new Float64Array(sw)
    for (let x = 0; x < sw; x++) { const u = clamp((x + 0.5) / 2 - 0.5, 0, pw - 1); X0[x] = u | 0; X1[x] = Math.min(pw - 1, X0[x] + 1); Q[x] = u - X0[x] }
    for (let y = 0; y < sh; y++) {
      const v = clamp((y + 0.5) / 2 - 0.5, 0, ph - 1), y0 = v | 0, y1 = Math.min(ph - 1, y0 + 1), b = v - y0, b1 = 1 - b
      for (let x = 0, i = y * sw * 4; x < sw; x++, i += 4) {
        const a = s[i + 3]; if (a >= 0.999) continue
        const x0 = X0[x], x1 = X1[x], q = Q[x], q1 = 1 - q, a1 = 1 - a, A = (y0 * pw + x0) * 4, B = (y0 * pw + x1) * 4, C = (y1 * pw + x0) * 4, D = (y1 * pw + x1) * 4
        s[i] += ((p[A] * q1 + p[B] * q) * b1 + (p[C] * q1 + p[D] * q) * b) * a1
        s[i + 1] += ((p[A + 1] * q1 + p[B + 1] * q) * b1 + (p[C + 1] * q1 + p[D + 1] * q) * b) * a1
        s[i + 2] += ((p[A + 2] * q1 + p[B + 2] * q) * b1 + (p[C + 2] * q1 + p[D + 2] * q) * b) * a1
        s[i + 3] += ((p[A + 3] * q1 + p[B + 3] * q) * b1 + (p[C + 3] * q1 + p[D + 3] * q) * b) * a1
      }
    }
  }
  const o = new Float32Array(n * 3)
  for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { const a = c[j + 3] || 1; o[k] = c[j] / a; o[k + 1] = c[j + 1] / a; o[k + 2] = c[j + 2] / a }
  return o
}

/** 가장 큰 덩어리들만 남김 */
export function keepBig(m, w, h, min = 0.12) {
  const n = w * h, id = new Int32Array(n), st = new Int32Array(n), size = [0]; let c = 0
  for (let s = 0; s < n; s++) {
    if (!(m[s] >= 0.5) || id[s]) continue
    let top = 0, k = 0; st[top++] = s; id[s] = ++c
    while (top) { const i = st[--top], x = i % w; k++; let j = i - 1
      if (x && !id[j] && m[j] >= 0.5) { id[j] = c; st[top++] = j }
      if (x < w - 1 && !id[j = i + 1] && m[j] >= 0.5) { id[j] = c; st[top++] = j }
      if ((j = i - w) >= 0 && !id[j] && m[j] >= 0.5) { id[j] = c; st[top++] = j }
      if ((j = i + w) < n && !id[j] && m[j] >= 0.5) { id[j] = c; st[top++] = j } }
    size.push(k)
  }
  let mx = 0; for (const v of size) if (v > mx) mx = v; if (!mx) return m
  const on = new Float32Array(n); for (let i = 0; i < n; i++) if (id[i] && size[id[i]] >= mx * min) on[i] = 1
  const near = box(on, w, h, 2), o = new Float32Array(n)
  for (let i = 0; i < n; i++) o[i] = near[i] > 0.02 ? m[i] : 0
  return o
}

/** 삼각형 그물로 옷감을 옮겨 그림. tex: 미리 곱한 RGBA(0~1) */
export function drawMesh(out, W, H, tex, tw, th, V, tris) {
  const done = new Uint8Array(W * H)
  for (const [a, b, c] of tris) {
    const ax = V[a * 5], ay = V[a * 5 + 1], bx = V[b * 5], by = V[b * 5 + 1], cx = V[c * 5], cy = V[c * 5 + 1]
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-3) continue
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)))
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, l3 = 1 - l1 - l2
      if (l1 < -4e-3 || l2 < -4e-3 || l3 < -4e-3) continue
      const u = l1 * V[a * 5 + 2] + l2 * V[b * 5 + 2] + l3 * V[c * 5 + 2], v = l1 * V[a * 5 + 3] + l2 * V[b * 5 + 3] + l3 * V[c * 5 + 3]
      if (u < 0 || v < 0 || u > tw - 1 || v > th - 1) continue
      const X = u | 0, Y = v | 0, p = u - X, q = v - Y, X1 = Math.min(tw - 1, X + 1), Y1 = Math.min(th - 1, Y + 1)
      const A = (Y * tw + X) * 4, B = (Y * tw + X1) * 4, C = (Y1 * tw + X) * 4, D = (Y1 * tw + X1) * 4, w1 = (1 - p) * (1 - q), w2 = p * (1 - q), w3 = (1 - p) * q, w4 = p * q
      const al = tex[A + 3] * w1 + tex[B + 3] * w2 + tex[C + 3] * w3 + tex[D + 3] * w4; if (al < 0.004) continue
      const o = (y * W + x) * 4, sh = l1 * V[a * 5 + 4] + l2 * V[b * 5 + 4] + l3 * V[c * 5 + 4]
      if (done[y * W + x]) continue // 이웃 삼각형과 겹친 선에서 두 번 섞이지 않게
      done[y * W + x] = 1
      const k = 1 - al
      for (let z = 0; z < 3; z++) out[o + z] = (tex[A + z] * w1 + tex[B + z] * w2 + tex[C + z] * w3 + tex[D + z] * w4) * sh + out[o + z] * k
      out[o + 3] = al + out[o + 3] * k
    }
  }
}

export function rgb2lab(r, g, b) {
  const f = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); r = f(r); g = f(g); b = f(b)
  const g2 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = g2((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = g2(0.2126 * r + 0.7152 * g + 0.0722 * b), z = g2((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
