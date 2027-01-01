// 입었을 때의 폭과 입체감. 항목마다 켜고 끌 수 있고, 끄면 예전 계산 그대로 그림
import { clamp, lerp, smooth } from './px.js'

export const VIS = 0.1735 // 둘레 1cm가 정면에서 보이는 반너비(cm): 타원 단면 기준. 단면 폭으로는 69.4%
/** proj 투영 폭과 상한, base 몸 기준 두께, sep 팔·다리 분리 그림자, cyl 옆면 명암과 허리선 */
export const FIT = { proj: true, base: true, sep: true, cyl: true, ratio: 0.66, sepK: 0.32, cylK: 0.2, slim: 0 }
export const fitOf = (o) => ({ ...FIT, ...(o ?? {}) })

// 윗옷 계수(ratio)를 1로 보았을 때 종류·부위별 비율, 몸보다 넓어도 되는 정도, 몸에서 띄우는 두께(cm, 한쪽)
const PART = { inner: 0.985, top: 1, dress: 1, outer: 1.03, waist: 1, hip: 1.03, thigh: 1.0, hem: 1.06, cuff: 1 }, CAP = { inner: 0.1, top: 0.12, dress: 0.12, outer: 0.16, waist: 0.06, hip: 0.08, thigh: 0.14 }, OFF = { inner: 0, top: 0.4, dress: 0.3, outer: 1, waist: 0.2, hip: 0.3, thigh: 0.3 }
const OLD = { inner: 4 * VIS, top: 4 * VIS, dress: 4 * VIS, outer: 4 * VIS, waist: 4 * VIS, hip: 4 * VIS * 1.04, thigh: 4 * VIS * 1.06, hem: 4 * VIS * 1.12 }

/** 단면 폭(cm) → 화면에 그릴 반너비(px). bd: 그 높이의 몸 반너비(px) */
export function half(F, kind, flat, px, bd = 0, wide = 1) {
  const s = 1 + F.slim
  if (!F.proj) return flat * OLD[kind] / 2 * px * wide * s
  let v = flat * F.ratio * PART[kind] / 2 * px * wide; const lim = CAP[kind] != null && bd ? bd * (1 + CAP[kind]) * Math.max(1, wide) : Infinity
  if (v > lim) v = lim + (v - lim) * 0.35 // 아주 큰 옷은 큰 티가 나되 옆으로만 부풀지 않게 눌러 줌
  return v * s
}
/** 몸보다 좁아지지 않는 가장 작은 반너비 */
export const floor = (F, kind, bd, px, old) => (F.base ? bd + OFF[kind] * px : bd * old) * (1 + F.slim)
/** 소매 굵기 배율, 어깨 폭 배율 */
export const limbK = (F) => (F.proj ? F.ratio * 1.0 / (4 * VIS) : 1) * (1 + F.slim)
export const shoulderK = (F) => (F.proj ? 0.97 : 1) * (1 + F.slim * 0.5)
/** 옆면 명암: u는 가운데 0, 옆선 ±1 */
export const edge = (F, u, worn, old) => (F.cyl ? 1 - F.cylK * (worn ? 0.85 : 1) * smooth(0.52, 1.02, Math.abs(u)) : old)
/** 각 잡힌 겉옷의 허리선: 명치와 배꼽 사이에서 살짝 들어감 */
export const TAILOR = /블레이저|자켓|재킷|쟈켓|수트|슈트|정장|코트|트렌치|blazer|jacket|coat|suit/i
export const waist = (F, name, t) => (F.cyl && TAILOR.test(name ?? '') && !/패딩|푸퍼|오버핏|oversize/i.test(name ?? '') ? 1 - 0.04 * Math.exp(-(((t - 0.66) / 0.2) ** 2)) : 1)
/** 바지 안쪽: 두 허벅지가 맞닿는 쪽(f=0)을 어둡게. t는 가랑이에서 밑단까지 */
export const inseam = (F, f, t) => (F.sep ? 1 - F.sepK * 0.85 * (1 - smooth(0, 0.3, f)) * lerp(0.35, 1, smooth(-0.12, 0.05, t)) * (1 - 0.55 * smooth(0.25, 0.8, t)) : 1)
export const pct = (a, b) => Math.round((b / a - 1) * 100)
export { clamp }
