// 뒷면 사진이 없는 옷의 등판 짐작: 앞판 가운데에만 그림이나 로고가 있으면 그것을 지운 그림을 만듦
import { box, fill, rgb2lab } from './px.js'
/** g: 오려 낸 옷. 무늬가 옷 전체에 있거나 민무늬면 null. 결과: 미리 곱해 둔 RGBA(g.tex와 같은 꼴) */
export function behind(g) {
  const { w, h, tex, L, R } = g; if (!L || !g.pitA || !(g.hemY > g.pitA.y)) return null; const H = g.hemY - g.pitA.y, ya = Math.max(g.bb[1], Math.round(g.pitA.y - H * 0.25)), yb = Math.round(g.hemY - H * 0.1), at = (x, y) => { const j = (y * w + x) * 4, a = tex[j + 3]; return a < 0.9 ? null : rgb2lab(tex[j] / a, tex[j + 1] / a, tex[j + 2] / a) }, st = Math.max(1, Math.round(H / 130)), mid = (v) => v.sort((a, b) => a - b)[v.length >> 1]
  // 옆 띠(겨드랑이 아래 좌우)가 한 색인지 보고, 그 색을 바탕으로 삼음
  const S = []; for (let y = Math.round(g.pitA.y); y < yb; y += st) { const a = L[y], b = R[y], t = (b - a) * 0.13; for (const [s, e] of [[a + t * 0.25, a + t], [b - t, b - t * 0.25]]) for (let x = Math.round(s); x < e; x += st) { const c = at(x, y); if (c) S.push(c) } } if (S.length < 60) return null
  const B = [0, 1, 2].map((k) => mid(S.map((c) => c[k]))), off = (c) => Math.hypot((c[0] - B[0]) * (Math.abs(c[1] - B[1]) + Math.abs(c[2] - B[2]) > 10 ? 1 : 0.7), c[1] - B[1], c[2] - B[2]), sd = mid(S.map(off)), lim = Math.max(15, sd * 3.5); if (S.filter((c) => off(c) > lim).length > S.length * 0.07) return null
  const n = w * h, m = new Float32Array(n); let on = 0, all = 0; for (let y = ya; y < yb; y++) { const a = L[y], b = R[y], t = (b - a) * 0.1; for (let x = Math.round(a + t); x < b - t; x++) { const c = at(x, y); if (!c) continue; all++; if (off(c) > lim) { m[y * w + x] = 1; on++ } } }
  const r = Math.max(2, H * 0.02), k = box(m, w, h, r); let big = 0; for (let i = 0; i < n; i++) if (k[i] > 0.3) big++; if (big < all * 0.012) return null // 단추, 끈, 잔주름처럼 가느다란 것만 있으면 그대로 둠
  const q = box(m, w, h, r * 1.6), d = new Float32Array(n * 4), W = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) { const a = tex[j + 3], y = (i / w) | 0; if (a < 0.9) continue; for (let e = 0; e < 3; e++) d[j + e] = tex[j + e] / a * 255; W[i] = q[i] > 0.012 && y >= ya - r * 2 && y < yb + r * 2 ? 0 : 1 }
  const f = fill(d, W, w, h), o = new Float32Array(tex); for (let i = 0, j = 0; i < n; i++, j += 4) { if (W[i] || tex[j + 3] < 0.9) continue; const a = tex[j + 3]; for (let e = 0; e < 3; e++) o[j + e] = f[i * 3 + e] * a } return o
}
