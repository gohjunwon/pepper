// 픽셀 계산 도구. 층(layer)은 미리 곱한 RGBA(0~1) Float32Array
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-6)); return t * t * (3 - 2 * t) }
export const plane = (n, v = 0) => { const p = new Float32Array(n); if (v) p.fill(v); return p }

export function lum(d, n) { const o = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) o[i] = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) / 255; return o }

export function box(src, w, h, r) {
  r = Math.max(1, Math.round(r))
  const t = new Float32Array(src.length), o = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    let s = 0; const k = y * w
    for (let x = -r; x <= r; x++) s += src[k + clamp(x, 0, w - 1)]
    for (let x = 0; x < w; x++) { t[k + x] = s / (2 * r + 1); s += src[k + Math.min(w - 1, x + r + 1)] - src[k + Math.max(0, x - r)] }
  }
  const col = new Float32Array(w)
  for (let y = -r; y <= r; y++) { const k = clamp(y, 0, h - 1) * w; for (let x = 0; x < w; x++) col[x] += t[k + x] }
  for (let y = 0; y < h; y++) {
    const k = y * w, a = Math.min(h - 1, y + r + 1) * w, b = Math.max(0, y - r) * w
    for (let x = 0; x < w; x++) { o[k + x] = col[x] / (2 * r + 1); col[x] += t[a + x] - t[b + x] }
  }
  return o
}
export const blur = (s, w, h, r) => box(box(s, w, h, r), w, h, r)

/** 사진의 실제 윤곽을 따라 마스크 가장자리를 다듬음(guided filter) */
export function guided(I, p, w, h, r, eps) {
  const n = w * h, ip = new Float32Array(n), ii = new Float32Array(n)
  for (let i = 0; i < n; i++) { ip[i] = I[i] * p[i]; ii[i] = I[i] * I[i] }
  const mI = box(I, w, h, r), mp = box(p, w, h, r), mip = box(ip, w, h, r), mii = box(ii, w, h, r)
  const a = new Float32Array(n), b = new Float32Array(n)
  for (let i = 0; i < n; i++) { a[i] = (mip[i] - mI[i] * mp[i]) / (mii[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i] }
  const ma = box(a, w, h, r), mb = box(b, w, h, r), o = new Float32Array(n)
  for (let i = 0; i < n; i++) o[i] = clamp(ma[i] * I[i] + mb[i])
  return o
}

export function resizePlane(s, w, h, W, H) {
  const o = new Float32Array(W * H), fx = w / W, fy = h / H
  for (let y = 0; y < H; y++) {
    const v = clamp((y + 0.5) * fy - 0.5, 0, h - 1), y0 = v | 0, y1 = Math.min(h - 1, y0 + 1), b = v - y0
    for (let x = 0; x < W; x++) {
      const u = clamp((x + 0.5) * fx - 0.5, 0, w - 1), x0 = u | 0, x1 = Math.min(w - 1, x0 + 1), a = u - x0
      o[y * W + x] = (s[y0 * w + x0] * (1 - a) + s[y0 * w + x1] * a) * (1 - b) + (s[y1 * w + x0] * (1 - a) + s[y1 * w + x1] * a) * b
    }
  }
  return o
}

/** 아는 색만 가지고 빈 곳을 부드럽게 채움(피라미드 확산). weight: 아는 정도 0~1. 결과 RGB 0~1 */
export function fill(d, weight, w, h) {
  const lv = [], n = w * h
  const c = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) { const a = weight[i]; c[i * 4] = d[i * 4] / 255 * a; c[i * 4 + 1] = d[i * 4 + 1] / 255 * a; c[i * 4 + 2] = d[i * 4 + 2] / 255 * a; c[i * 4 + 3] = a }
  lv.push([c, w, h])
  while (lv.at(-1)[1] > 2 && lv.at(-1)[2] > 2) {
    const [s, sw, sh] = lv.at(-1), W = (sw + 1) >> 1, H = (sh + 1) >> 1, o = new Float32Array(W * H * 4)
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const i = (y * sw + x) * 4, j = ((y >> 1) * W + (x >> 1)) * 4; for (let k = 0; k < 4; k++) o[j + k] += s[i + k] }
    for (let i = 0; i < W * H; i++) { const a = o[i * 4 + 3], m = a > 1 ? 1 / a : 1; for (let k = 0; k < 4; k++) o[i * 4 + k] *= m }
    lv.push([o, W, H])
  }
  for (let l = lv.length - 2; l >= 0; l--) {
    const [s, sw, sh] = lv[l], [p, pw, ph] = lv[l + 1]
    for (let y = 0; y < sh; y++) {
      const v = clamp((y + 0.5) / 2 - 0.5, 0, ph - 1), y0 = v | 0, y1 = Math.min(ph - 1, y0 + 1), b = v - y0
      for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4, a = s[i + 3]; if (a >= 0.999) continue
        const u = clamp((x + 0.5) / 2 - 0.5, 0, pw - 1), x0 = u | 0, x1 = Math.min(pw - 1, x0 + 1), q = u - x0
        const A = (y0 * pw + x0) * 4, B = (y0 * pw + x1) * 4, C = (y1 * pw + x0) * 4, D = (y1 * pw + x1) * 4
        for (let k = 0; k < 4; k++) s[i + k] += ((p[A + k] * (1 - q) + p[B + k] * q) * (1 - b) + (p[C + k] * (1 - q) + p[D + k] * q) * b) * (1 - a)
      }
    }
  }
  const o = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const a = c[i * 4 + 3] || 1; for (let k = 0; k < 3; k++) o[i * 3 + k] = c[i * 4 + k] / a }
  return o
}

/** 가장 큰 덩어리들만 남김 */
export function keepBig(m, w, h, min = 0.12) {
  const n = w * h, id = new Int32Array(n), st = new Int32Array(n), size = [0]; let c = 0
  for (let s = 0; s < n; s++) {
    if (id[s] || m[s] < 0.5) continue
    let top = 0, k = 0; st[top++] = s; id[s] = ++c
    while (top) { const i = st[--top], x = i % w; k++; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !id[j] && m[j] >= 0.5) { id[j] = c; st[top++] = j } }
    size.push(k)
  }
  const mx = Math.max(...size); if (!mx) return m
  const near = box(Float32Array.from(id, (v) => (v && size[v] >= mx * min ? 1 : 0)), w, h, 2), o = new Float32Array(n)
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
