// 미리 그려 둔 코디 사진을 화면에 얹기. 다른 계산이 도는 동안에도 바로 되도록 화면 쪽에서 함
import { clamp, smooth } from './px.js'
import { studio } from './wear.js'
/** 배경을 떼어 둔 코디 사진을 고른 배경색 위에 얹음. 도구를 내려받지 않아도 됨. k: 내 몸 폭에 맞춘 배율(머리와 발은 그대로) */
export async function place(blob, hex, k = 1) {
  const b = await createImageBitmap(blob), w = b.width, h = b.height, c = new OffscreenCanvas(w, h), q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(b, 0, 0); b.close(); const d = q.getImageData(0, 0, w, h).data, n = w * h; let top = h, bot = 0, l = w, r = 0; for (let i = 0; i < n; i++) if (d[i * 4 + 3] > 200) { const x = i % w, y = i / w | 0; if (y < top) top = y; bot = y; if (x < l) l = x; if (x > r) r = x }
    const px = (bot - top) / 172, ax = (l + r) / 2, H = bot - top, B = studio(w, h, hex || '#dcdfe3', { heel: bot, px, hip: { x: ax } }), o = new Uint8ClampedArray(n * 4)
    for (let y = 0; y < h; y++) { const v = (y - top) / H, s = 1 + (k - 1) * smooth(0.125, 0.215, v) * (1 - 0.6 * smooth(0.88, 0.94, v)); for (let x = 0; x < w; x++) { const u = clamp(ax + (x - ax) / s, 0, w - 1.001), a = u | 0, f = u - a, i = (y * w + x) * 4, j = (y * w + a) * 4, A0 = d[j + 3] * (1 - f), A1 = d[j + 7] * f, A = A0 + A1; for (let c = 0; c < 3; c++) o[i + c] = (d[j + c] * A0 + d[j + 4 + c] * A1) / 255 + B[(i >> 2) * 3 + c] * (255 - A); o[i + 3] = 255 } }
    q.putImageData(new ImageData(o, w, h), 0, 0); return { blob: await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 }), px, heel: bot / h, w, h }
}
