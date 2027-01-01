// 사이즈·기온·조합 판단. 모두 공개된 옷 치수 상식과 단열값(clo)을 바탕으로 한 어림셈
import { SLOT } from './parse.js'
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t

/** 키·몸무게로 몸 치수 추정. 직접 잰 값이 있으면 그 값을 씀 */
export function bodyOf(me) {
  const h = +me.h || (me.sex === 'f' ? 161 : 174), w = +me.w || (me.sex === 'f' ? 54 : 71), f = me.sex === 'f'
  const e = f ? { chest: 84 + 0.95 * (w - 54) - 0.2 * (h - 161), waist: 69 + 1.0 * (w - 54) - 0.25 * (h - 161), hip: 92 + 0.75 * (w - 54) - 0.05 * (h - 161), shoulder: 37.5 + 0.1 * (w - 54) + 0.15 * (h - 161), foot: 0.147 * h } : { chest: 97 + 0.8 * (w - 72) - 0.2 * (h - 174), waist: 81 + 0.95 * (w - 72) - 0.25 * (h - 174), hip: 96 + 0.6 * (w - 72) - 0.05 * (h - 174), shoulder: 44.5 + 0.12 * (w - 72) + 0.15 * (h - 174), foot: 0.151 * h }
  const o = { h, w, sex: me.sex }, est = []
  for (const k in e) { const v = +me[k]; if (v > 10) o[k] = k === 'foot' && v > 100 ? v / 10 : v; else { o[k] = Math.round(e[k] * 10) / 10; est.push(k) } }
  o.thigh = o.hip * 0.585; o.arm = h * 0.335; o.inseam = h * (f ? 0.452 : 0.45); o.est = est; return o
}

const T = { m: { top: [['S', 44, 100, 67], ['M', 46, 106, 69], ['L', 48, 112, 71], ['XL', 50, 118, 73], ['2XL', 52, 124, 75], ['3XL', 54, 130, 76], ['4XL', 56, 137, 77]], bottom: [['28', 72, 97, 29, 27, 100, 18], ['30', 77, 101, 30, 28, 102, 18.5], ['32', 82, 105, 31, 29, 104, 19], ['34', 87, 109, 32, 29.5, 105, 19.5], ['36', 92, 113, 33, 30, 106, 20], ['38', 97, 118, 34.5, 30.5, 106, 20.5], ['40', 103, 123, 36, 31, 107, 21], ['42', 110, 129, 37.5, 32, 107, 21.5]] }, f: { top: [['XS', 35.5, 83, 57], ['S', 37, 88, 58], ['M', 39, 94, 60], ['L', 41, 100, 62], ['XL', 43, 107, 64], ['2XL', 45, 114, 66], ['3XL', 47, 121, 67], ['4XL', 49, 129, 68]], bottom: [['XS', 60, 85, 25.5, 25.5, 95, 16.5], ['S', 64, 90, 27, 26, 96, 17], ['M', 69, 95, 28.5, 27, 98, 17.5], ['L', 74, 100, 30, 28, 99, 18], ['XL', 80, 106, 31.5, 29, 100, 18.5], ['2XL', 87, 112, 33.5, 30, 101, 19], ['3XL', 94, 118, 35.5, 31, 101, 19.5], ['4XL', 102, 125, 37.5, 32, 102, 20]] } }
const has = (it, r) => r.test(it.words || it.name || '')
const SHORT = /반팔|숏슬리브|하프(?!\s*(집업|zip|넥|코트))|민소매|나시|탱크|슬리브리스|short.?sleeve/i, LONG = /긴팔|롱슬리브|long/i, MID = /[5-9]부(?!\s*(바지|팬츠|레깅스|슬랙스))|[오육칠팔구]부\s*(소매|티|셔츠|블라우스|니트)|쿼터\s*슬리브|3\/4|three.?quarter/i
/** 이름에 소매 길이가 안 적힌 옷은 상품 사진에서 잰 소매(it.arm)를 따름 */
export const isShort = (it) => it.slot === 'bottom' ? has(it, /쇼츠|반바지|숏팬츠|버뮤다|shorts/i) : has(it, LONG) || (has(it, MID) && !has(it, SHORT)) ? false : has(it, SHORT) ? true : it.arm ? it.arm === 'short' : has(it, /티셔츠/i)
const sleeveless = (it) => has(it, /민소매|나시|탱크|슬리브리스|베스트|조끼|vest|sleeveless|tank/i)

/** 사이즈표가 없을 때 쓰는 표준 치수 */
export function standard(it, sex) {
  const s = T[sex === 'f' ? 'f' : 'm'], over = has(it, /오버|루즈|빅|박시|와이드|벌룬|over|loose|wide|boxy/i), slim = has(it, /슬림|스키니|머슬|타이트|slim|skinny/i), crop = has(it, /크롭|crop/i), long = has(it, /롱|맥시|long|maxi/i)
  if (it.slot === 'shoes') return Array.from({ length: 13 }, (_, i) => ({ label: String((sex === 'f' ? 220 : 240) + i * 5), v: { foot: ((sex === 'f' ? 220 : 240) + i * 5) / 10 } }))
  if (['top', 'outer', 'dress'].includes(it.slot)) return s.top.map(([l, sh, c, len], i) => { const o = it.slot === 'outer'; const v = { shoulder: sh + (o ? 2 : 0) + (over ? 5 : 0), chest: c + (o ? 9 : 0) + (over ? 12 : 0) - (slim ? 7 : 0), length: len + (o ? 2 : 0) - (crop ? 12 : 0) }; if (it.slot === 'dress') v.length = long ? 120 + i * 1.5 : 92 + i * 1.5; if (o && has(it, /코트|롱패딩|coat/i)) v.length = has(it, /하프|숏/) ? 82 + i * 2 : 108 + i * 2; v.sleeve = sleeveless(it) ? 0 : isShort(it) && !o ? (sex === 'f' ? 17 : 21) + i * 0.7 : has(it, MID) && !has(it, LONG) ? (sex === 'f' ? 42 : 45) + i * 0.7 : (sex === 'f' ? 57 : 60) + i; return { label: l, v } })
  if (it.slot === 'bottom') return s.bottom.map(([l, w, h, t, r, len, hem]) => ({ label: l, v: isShort(it) ? { waist: w, hip: h + 4, thigh: t + 3, rise: r, length: r + 19, hem: t } : { waist: w, hip: h + (over ? 8 : 0) - (slim ? 3 : 0), thigh: t + (over ? 6 : 0) - (slim ? 3 : 0), rise: r + (over ? 2 : 0), length: len, hem: hem + (over ? 7 : 0) - (slim ? 3 : 0) } }))
  if (it.slot === 'skirt') return s.bottom.map(([l, w, h]) => ({ label: l, v: { waist: w, hip: h + 2, length: has(it, /미니|숏|mini/i) ? 40 : has(it, /롱|맥시|long|maxi/i) ? 85 : 65 } }))
  return []
}
/** 표에 빠진 항목을 표준 비율로 채워 그림을 그릴 수 있게 함 */
export function rowsOf(it, sex) {
  const st = standard(it, sex)
  if (it.bodyChart && it.sizes?.length) return it.sizes.map((r, i) => { const s = st[Math.min(st.length - 1, Math.max(0, i + (st.length > it.sizes.length ? 0 : 0)))] ?? { v: {} }, v = { ...s.v }, c = r.v.chest, w = r.v.waist, h = r.v.hip, m = (x) => (Array.isArray(x) ? (x[0] + x[1]) / 2 : x); if (c) { v.chest = m(c) + (it.slot === 'outer' ? 18 : 12); v.shoulder = 44.5 + (m(c) - 97) * 0.22 - (sex === 'f' ? 4 : 0) } if (w) v.waist = m(w) + 1; if (h) v.hip = m(h) + 6; return { label: r.label, v, body: r.v, est: true } })
  if (!it.sizes?.length) return st.map((r) => ({ ...r, est: true }))
  return it.sizes.map((r) => { const key = ['chest', 'waist', 'length', 'foot'].find((k) => r.v[k] && st[0]?.v[k]), s = key ? [...st].sort((a, b) => Math.abs(a.v[key] - r.v[key]) - Math.abs(b.v[key] - r.v[key]))[0] : st.find((r) => /^(M|32)$/.test(r.label)) ?? st[1] ?? st[0], v = { ...(s?.v ?? {}) }; for (const k in r.v) if (!Array.isArray(r.v[k])) v[k] = r.v[k]; if (sleeveless(it)) v.sleeve = r.v.sleeve ?? 0; if (r.v.sleeve > 66 && ['top', 'outer', 'dress'].includes(it.slot)) v.sleeve = r.v.sleeve - (v.shoulder ?? 46) / 2; return { label: r.label, v, seen: Object.keys(r.v) } })
}

// ── 라벨이 아니라 실측으로 ── 같은 L이라도 옷마다 크기가 달라, 쇼핑몰 실측을 흔한 치수와 견줌
const PLAIN = /오버\s*(?:사이즈|핏)?|루즈\s*핏?|박시|빅(?=\s|사이즈|핏)|와이드|벌룬|세미|슬림\s*핏?|스키니|머슬\s*핏?|타이트|크롭|over\s*(?:sized?|fit)?|loose|wide|boxy|slim|skinny|cropp?e?d?/gi
/** 핏 이름을 뺀, 같은 종류 옷의 흔한 치수 */
const plain = (it, sex) => { const q = (t) => String(t ?? '').replace(PLAIN, ' '); return standard({ ...it, name: q(it.name), words: q(it.words || it.name) }, sex) }
const isLow = (it) => it.slot === 'bottom' || it.slot === 'skirt', isTop = (it) => ['top', 'outer', 'dress'].includes(it.slot)
/** 값 v가 표준표의 몇 번째 칸쯤인지(칸 사이는 소수) */
const at = (st, k, v) => { const a = st.map((r) => r.v[k]); let i = 0; while (i < a.length - 2 && v > a[i + 1]) i++; const d = a[i + 1] - a[i]; return d > 0 ? cl(i + (v - a[i]) / d, -3, a.length + 2) : null }
/** "L(100)", "XXL", "95", "66", "28" 같은 표기가 표준표의 몇 번째 칸인지 */
export function labelAt(label, it, sex, st = plain(it, sex)) {
  const t = String(label).toUpperCase(), low = isLow(it), f = sex === 'f', ix = (n) => { const i = st.findIndex((r) => r.label === n); return i < 0 ? null : { x: i, name: n } }
  const a = t.match(/(?<![A-Z\d])(XXXL|XXL|[2-4]XL|XXS|XS|XL|S|M|L)(?![A-Z])/)?.[1], k = a && ({ XXL: '2XL', XXXL: '3XL', XXS: 'XS' }[a] ?? a)
  if (k) { const r = low && !f ? ix({ XS: '28', S: '30', M: '32', L: '34', XL: '36', '2XL': '38', '3XL': '40', '4XL': '42' }[k]) : ix(k === 'XS' && !f ? 'S' : k); return r && { ...r, name: k } }
  const n = +(t.match(/\d{2,3}/)?.[0] ?? 0); if (!n) return null
  const w = f && { 44: 'XS', 55: 'S', 66: 'M', 77: 'L', 88: 'XL', 99: '2XL' }[n]; if (w) return { ...ix(w), name: String(n) }
  if (low) { const x = n < 24 || n > 130 ? null : f ? at(st, 'waist', n < 50 ? n * 2.54 + 1 : n) : n < 50 ? cl((n - 28) / 2, -2, st.length) : at(st, 'waist', n); return x == null ? null : { x, name: String(n) } }
  const c = (f ? { 80: 'XS', 85: 'S', 90: 'M', 95: 'L', 100: 'XL', 105: '2XL', 110: '3XL', 115: '4XL' } : { 85: 'S', 90: 'S', 95: 'M', 100: 'L', 105: 'XL', 110: '2XL', 115: '3XL', 120: '4XL' })[n]; return c ? { ...ix(c), name: String(n) } : null
}
const PN = { shoulder: '어깨너비', chest: '가슴둘레', sleeve: '소매', length: '총장', waist: '허리둘레', hip: '엉덩이둘레', thigh: '허벅지 단면', rise: '밑위', hem: '밑단' }, r1 = (v) => Math.round(v * 10) / 10
/** 이 사이즈가 같은 표기의 흔한 옷보다 얼마나 크게·작게 나왔는지. 실측이 있는 옷만 */
export function runs(it, r, sex) {
  if (!r?.seen || it.bodyChart || !(isLow(it) || isTop(it))) return null
  const st = plain(it, sex), band = it.stretch >= 1 || has(it, /밴딩|고무줄|조거|이지\s*팬츠/), W = isLow(it) ? { waist: band ? 0 : 1.5, hip: 2, thigh: 1 } : { chest: 2, shoulder: 1 }; let p = 0, w = 0
  for (const k in W) if (W[k] && r.seen.includes(k) && r.v[k]) { const x = at(st, k, r.v[k]); if (x != null) { p += x * W[k]; w += W[k] } } if (!w) return null
  const pos = p / w, L = labelAt(r.label, it, sex, st), near = st[cl(Math.round(pos), 0, st.length - 1)].label, base = (k) => { const i = cl(Math.floor(L.x), 0, st.length - 2); return lerp(st[i].v[k], st[i + 1].v[k], L.x - i) }
  const parts = L ? ['shoulder', 'chest', 'waist', 'hip', 'thigh', 'sleeve', 'length'].filter((k) => r.seen.includes(k) && r.v[k] && base(k)).map((k) => ({ k, name: PN[k], d: r1(r.v[k] - base(k)) })) : [], diff = L ? r1(pos - L.x) : null
  return { label: r.label, name: L?.name ?? '', near, pos, diff, level: diff == null ? 0 : diff >= 1.5 ? 2 : diff >= 0.5 ? 1 : diff <= -1.5 ? -2 : diff <= -0.5 ? -1 : 0, parts }
}
/** 평소 사이즈나 잘 맞는 내 옷의 실측에서 읽은 내 기준 */
export function refOf(it, me) {
  const low = isLow(it), v = {}, n = (k) => +me[k] || 0, put = (k, x) => { if (x > 0) v[k] = x }, both = (x, m) => (x > m ? x : x * 2); if (!low && !isTop(it)) return null
  if (low) { put('waist', both(n('l_waist'), 55)); put('thigh', n('l_thigh') > 45 ? n('l_thigh') / 2 : n('l_thigh')); if (!isShort(it) && it.slot === 'bottom') put('length', n('l_length')) } else { put('shoulder', n('g_shoulder')); put('chest', both(n('g_chest'), 78)); put('sleeve', n('g_sleeve')); if (it.slot === 'top') put('length', n('g_length')) }
  if (Object.keys(v).length) return { by: 'mine', v }
  const u = low ? me.us_low : me.us_top, st = u && plain({ slot: it.slot === 'dress' ? 'top' : it.slot, name: '' }, me.sex), r = u && st.find((x) => x.label === u); return r ? { by: 'usual', v: low ? { waist: r.v.waist, hip: r.v.hip } : { chest: r.v.chest - (it.slot === 'outer' ? 9 : 0), shoulder: r.v.shoulder - (it.slot === 'outer' ? 2 : 0) } } : null
}
/** 평소 입을 법한 표기: 직접 고른 것이 먼저, 없으면 흔한 옷에서 가장 잘 맞는 칸 */
export function usual(it, me) { const u = isLow(it) ? me.us_low : me.us_top; if (u) return u; return fit({ slot: it.slot === 'dress' ? 'top' : it.slot, name: '', words: ' ', stretch: 0 }, me).best?.label ?? '' }
/** 잘 맞는 내 옷과의 차이(펴 놓고 잰 너비 기준) */
export function vsMine(it, r, me) { const f = refOf(it, me); if (f?.by !== 'mine' || !r?.seen) return []; return Object.keys(f.v).filter((k) => r.seen.includes(k) && r.v[k] && !(k === 'sleeve' && r.v[k] < 40 !== f.v[k] < 40)).map((k) => { const h = k === 'chest' || k === 'waist' ? 2 : 1; return { k, name: { chest: '가슴 단면', waist: '허리 단면' }[k] ?? PN[k], d: r1((r.v[k] - f.v[k]) / h) } }) }
/** 표준표의 이름을 그 상품이 쓰는 표기 방식(66·95·L)으로 바꿔 부름 */
const KR = { XS: '44', S: '55', M: '66', L: '77', XL: '88', '2XL': '99' }, KM = { S: '90', M: '95', L: '100', XL: '105', '2XL': '110', '3XL': '115', '4XL': '120' }, KP = { 28: 'XS', 30: 'S', 32: 'M', 34: 'L', 36: 'XL', 38: '2XL', 40: '3XL', 42: '4XL' }
const like = (near, label, it, sex) => { const t = String(label).toUpperCase(), abc = /(?<![A-Z\d])(\dXL|X*[SL]|M)(?![A-Z])/.test(t), n = +(t.match(/\d{2,3}/)?.[0] ?? 0); if (sex === 'f') return !abc && [44, 55, 66, 77, 88, 99].includes(n) ? KR[near] ?? near : near; if (isLow(it)) return abc ? KP[near] ?? near : near; return !abc && n >= 85 && n <= 120 ? KM[near] ?? near : near }
/** 받침에 맞춘 조사 */
const josa = (w, a, b) => { const c = String(w).trim().slice(-1).toUpperCase(), h = c.charCodeAt(0) - 0xac00; return w + ((h >= 0 && h < 11172 ? h % 28 > 0 : /[LMNR013678]/.test(c)) ? a : b) }
/** 사이즈 안내 글: 크게·작게 나왔는지, 평소와 다른 사이즈를 골라야 하는지 */
export function advise(it, me, f, r = f.best) {
  if (!(isLow(it) || isTop(it)) || !r) return null
  if (!it.sizes?.length) return { level: 0, est: true, head: '', text: '이 상품의 실측을 찾지 못해 흔한 치수로 어림했습니다. 같은 표기라도 옷마다 다르니 실측을 넣어 주세요.' }
  const q = runs(it, r, me.sex); if (!q) return null; q.near = like(q.near, r.label, it, me.sex)
  const top = [...q.parts].filter((p) => p.k !== 'length' && p.k !== 'sleeve').sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 2).map((p) => `${p.name} ${p.d > 0 ? '+' : p.d < 0 ? '−' : ''}${Math.abs(p.d)}cm`).join(', '), far = Math.abs(q.level) > 1 ? '훨씬 ' : ''
  const head = !q.name ? `보통 ${q.near} 크기` : q.level > 0 ? '크게 나온 옷' : q.level < 0 ? '작게 나온 옷' : '표기대로 나온 옷'
  let text = !q.name ? `이 옷의 ${josa(r.label, '은', '는')} 보통 ${josa(q.near, '과', '와')} 비슷한 크기입니다.` : q.level ? `이 옷의 ${josa(r.label, '은', '는')} 보통 ${q.name}보다 ${far}${q.level > 0 ? '크게' : '작게'} 나왔습니다(${top}). 보통 ${josa(q.near, '과', '와')} 비슷한 크기입니다.` : `이 옷의 ${josa(r.label, '은', '는')} 보통 ${josa(q.name, '과', '와')} 비슷한 크기입니다${top ? `(${top})` : ''}.`
  const u0 = usual(it, me), u = u0 && like(u0, f.best?.label ?? '', it, me.sex), b = f.best && labelAt(f.best.label, it, me.sex), ux = u0 && labelAt(u0, it, me.sex); let pick = ''
  const same = ux && f.rows.find((x) => { const y = labelAt(x.label, it, me.sex); return y && Math.abs(y.x - ux.x) < 0.5 }) // 평소 표기와 점수 차이가 작으면 굳이 바꾸라고 하지 않음
  if (r === f.best && b && ux && Math.abs(b.x - ux.x) >= 0.75 && !(same && f.best.raw - same.raw < 4)) pick = `${(isLow(it) ? me.us_low : me.us_top) ? `평소 ${josa(u, '을', '를')} 입으시지만` : `이 체형이면 보통 ${josa(u, '을', '를')} 입지만`} 이 옷은 ${josa(r.label, '이', '가')} 더 맞습니다.`
  return { level: q.level, head, text, pick, run: q }
}

const HEAVY = 0.5 // 보온 값이 이 이상이면 겨울 겉옷
const EASE = { slim: { top: 4, outer: 12, dress: 4, hip: 2 }, regular: { top: 11, outer: 19, dress: 8, hip: 7 }, over: { top: 23, outer: 31, dress: 16, hip: 16 } }
/** 각 사이즈가 내 몸에 맞는 정도 */
export function fit(it, me, body = bodyOf(me)) {
  const pref = me.fit ?? 'regular', st = it.stretch ?? (it.material?.some(([k, p]) => k === '스판' && p >= 2) || has(it, /밴딩|스트레치|고무줄|조거|스웨트|니트/) ? 1 : 0), rows = rowsOf(it, me.sex), rf = refOf(it, me)?.v ?? {}
  const R = rows.map((r) => {
    const v = r.v, P = []; let pen = 0, W = 0
    const add = (k, name, d, ideal, lo, hi, w, unit, words) => { const e = d < lo ? (lo - d) * 6 + 12 + Math.abs(ideal - lo) * 0.8 : Math.abs(d - ideal) * (d > hi ? 1.8 : 1.1); pen += w * Math.min(70, e); W += w; P.push({ k, name, d: Math.round(d * 10) / 10, bad: d < lo ? 'small' : d > hi ? 'big' : '', word: d < lo ? words[0] : d < ideal - (ideal - lo) * 0.5 ? words[1] : d <= hi ? words[2] : words[3], unit }) }
    if (it.slot === 'shoes') { const d = v.foot - body.foot; add('foot', '발길이 여유', d, 0.7, 0.2, 1.3, 1, 'cm', ['발이 눌려요', '딱 맞아요', '편해요', '헐거워요']); return done(r, P, pen, W) }
    if (r.body) { // 몸 치수표: 내 치수가 든 칸
      for (const [k, n] of [['chest', '가슴'], ['waist', '허리'], ['hip', '엉덩이']]) { const x = r.body[k]; if (!x) continue; const [a, b] = Array.isArray(x) ? x : [x - 3, x + 3], q = body[k], d = q < a ? a - q : q > b ? b - q : 0; pen += d ? Math.min(60, 10 + Math.abs(d) * 5) : Math.abs(q - (a + b) / 2) * 0.8; W++; P.push({ k, name: n, d: Math.round(d * 10) / 10, bad: q > b ? 'small' : q < a ? 'big' : '', word: d ? (q > b ? '권장보다 작아요' : '권장보다 커요') : `권장 범위(${a}~${b}) 안`, range: true }) }
      return done(r, P, pen, W)
    }
    if (['top', 'outer', 'dress'].includes(it.slot)) {
      const E = EASE[pref][it.slot], ov = has(it, /오버|루즈|빅|박시|over|loose|boxy/i) ? 1 : 0, o9 = ov && pref !== 'over' ? 1 : 0, n = rf.chest ? rf.chest - body.chest + E - EASE.regular.top + o9 * 7 : E + o9 * 9
      add('chest', '가슴 여유', v.chest - body.chest, n, Math.min(st ? -2 : 2, n - 5), n + (ov ? 11 : 14), 4, 'cm', ['끼어요', '몸에 붙어요', '편해요', '많이 커요'])
      const si = (rf.shoulder ? rf.shoulder - body.shoulder + (it.slot === 'outer' ? 1.5 : 0) + (pref === 'over' ? 4.5 : pref === 'slim' ? -1.5 : 0) : pref === 'over' ? 6 : pref === 'slim' ? 0 : 1.5) + o9 * 4.5
      add('shoulder', '어깨', v.shoulder - body.shoulder, si, Math.min(-2.5, si - 3), Math.max(pref === 'over' ? 13 : ov ? 11 : 7, si + 5), 3, 'cm', ['좁아요', '딱 맞아요', '잘 맞아요', '흘러내려요'])
      if (it.slot !== 'dress') { const L = has(it, /크롭|crop/i) ? 0.33 : has(it, /코트|롱패딩|coat/i) ? 0.6 : 0.4; const ln = rf.length && !has(it, /크롭|crop/i) ? rf.length : body.h * L; add('length', '총장', v.length - ln, 0, -body.h * 0.05, body.h * 0.06, 1.2, 'cm', ['짧아요', '살짝 짧아요', '알맞아요', '길어요']) }
      if (v.sleeve > 40) add('sleeve', '소매', rf.sleeve > 40 ? v.sleeve - rf.sleeve + ((v.shoulder - (rf.shoulder ?? v.shoulder)) / 2) + 1.5 : v.sleeve - body.arm + Math.max(0, v.shoulder - body.shoulder) / 2, it.slot === 'outer' ? 2.5 : 1.5, -3, 5 + (it.slot === 'outer' ? 1.5 : 0) + (ov ? 2 : 0), 1.2, 'cm', ['짧아요', '살짝 짧아요', '알맞아요', '손등을 덮어요'])
    } else {
      const wi = rf.waist ? rf.waist - body.waist + (pref === 'over' ? 2 : pref === 'slim' ? -1 : 0) : st ? -3 : 2
      add('waist', st ? '허리(밴딩)' : '허리 여유', v.waist - body.waist, wi, st ? -15 : Math.min(-1, wi - 3), st ? 7 : Math.max(6, wi + 4), 4, 'cm', ['안 잠길 수 있어요', '딱 맞아요', '편해요', '벨트가 필요해요'])
      add('hip', '엉덩이 여유', v.hip - body.hip, rf.hip ? rf.hip - body.hip + EASE[pref].hip - EASE.regular.hip : EASE[pref].hip, st ? -3 : 0, 20, 2.4, 'cm', ['끼어요', '몸에 붙어요', '편해요', '넉넉해요'])
      if (it.slot === 'bottom') { add('thigh', '허벅지', v.thigh * 2 - body.thigh, rf.thigh ? rf.thigh * 2 - body.thigh + (pref === 'over' ? 6 : 0) : pref === 'over' ? 12 : 6, st ? -3 : 0, 26, rf.thigh ? 2 : 1.2, 'cm', ['끼어요', '붙어요', '편해요', '아주 넓어요']); if (!isShort(it)) { const ins = v.length - v.rise; add('length', '밑단', rf.length ? v.length - rf.length : ins - body.inseam, 0, -8, 5, 1.6, 'cm', ['발목이 보여요', '복숭아뼈 위', '알맞아요', '바닥에 끌려요']) } }
    }
    return done(r, P, pen, W)
  })
  function done(r, P, pen, W) {
    const raw = cl(100 - (W ? pen / W : 40) * 1.6, 5, 99); let top = 99 // 맞지 않는 부위가 있으면 총점이 높아도 '잘 맞아요'로 부르지 않음
    for (const p of P) if (p.bad) { const big = ['chest', 'shoulder', 'waist', 'hip', 'foot'].includes(p.k); top = Math.min(top, p.range ? 99 : big ? (p.bad === 'small' && p.k !== 'shoulder' ? 51 : 66) : p.k === 'sleeve' && p.d > 8 ? 69 : 84) }
    const s = Math.round(Math.min(raw, top)); return { ...r, parts: P, raw, score: s, verdict: s >= 85 ? '아주 잘 맞아요' : s >= 70 ? '잘 맞아요' : s >= 52 ? '입을 수 있어요' : P.some((p) => p.bad === 'small') ? '작아요' : '커요' }
  }
  const best = R.length ? R.reduce((a, b) => (b.raw > a.raw ? b : a)) : null
  return { rows: R, best, est: rows.some((r) => r.est) }
}

// ── 기온 ──
const CLO = { sleeveless: [0.05, 0.06, 0.07, 0.09, 0.12], tee: [0.06, 0.07, 0.09, 0.11, 0.14], long: [0.14, 0.18, 0.22, 0.27, 0.32], knit: [0.2, 0.25, 0.3, 0.36, 0.42], dress: [0.14, 0.18, 0.24, 0.32, 0.4], light: [0.2, 0.25, 0.3, 0.36, 0.42], jacket: [0.3, 0.36, 0.42, 0.48, 0.55], coat: [0.5, 0.6, 0.7, 0.8, 0.9], puffer: [0.55, 0.7, 0.88, 1.02, 1.15], shorts: [0.06, 0.07, 0.08, 0.1, 0.12], skirt: [0.1, 0.13, 0.16, 0.2, 0.25], pants: [0.14, 0.18, 0.22, 0.28, 0.36] }
const FM = { 울: 1.12, 캐시미어: 1.2, 다운: 1.12, 앙고라: 1.15, 아크릴: 1.05, 린넨: 0.85, 실크: 0.95, 텐셀: 0.94, 레이온: 0.94 }
export function clo(it) {
  const t = it.thick ?? (has(it, /기모|헤비/) ? 3 : 2); let k
  switch (it.slot) { case 'top': k = sleeveless(it) ? 'sleeveless' : has(it, /니트|스웨터|맨투맨|스웨트|스웻|후드|후디|플리스|후리스|집업|sweat|knit|hood/i) ? 'knit' : isShort(it) ? 'tee' : 'long'; break; case 'outer': k = has(it, /패딩|다운|푸퍼|puffer|down/i) ? 'puffer' : has(it, /코트|무스탕|coat/i) ? 'coat' : has(it, /가디건|카디건|베스트|조끼|셔츠|바람막이|윈드|cardigan|vest|wind/i) ? 'light' : 'jacket'; break; case 'dress': k = 'dress'; break; case 'bottom': k = isShort(it) ? 'shorts' : 'pants'; break; case 'skirt': k = 'skirt'; break
    case 'socks': return 0.03; case 'shoes': return has(it, /부츠|워커|방한|boots/i) ? 0.08 : has(it, /샌들|슬리퍼|뮬/) ? 0.01 : 0.03; case 'hat': return has(it, /비니|방한|니트|군밤|beanie/i) ? 0.07 : 0.02; case 'muffler': return 0.1; default: return 0 }
  let m = 1, q = 0; for (const [f, p] of it.material ?? []) if (FM[f]) { m += (FM[f] - 1) * p / 100; q = 1 } if (!q && has(it, /울|캐시미어|wool/i)) m = 1.1; if (!q && has(it, /린넨|linen/i)) m = 0.86
  return CLO[k][t] * m
}
const TB = [[0.3, 31], [0.36, 28], [0.46, 23], [0.55, 20], [0.68, 17], [0.92, 12], [1.08, 9], [1.3, 5], [1.65, 0], [1.95, -5], [2.25, -10], [2.7, -17]]
const toTemp = (c) => { if (c <= TB[0][0]) return 32; for (let i = 1; i < TB.length; i++) if (c <= TB[i][0]) { const [a, x] = TB[i - 1], [b, y] = TB[i]; return lerp(x, y, (c - a) / (b - a)) } return -17 }
export function outfitTemp(items, me = {}) { const s = items.reduce((a, i) => a + clo(i), 0.04), t = toTemp(0.835 * s + 0.161) + (me.cold === 'cold' ? 3 : me.cold === 'hot' ? -3 : 0); return { mid: Math.round(t), lo: Math.round(t - 4), hi: Math.round(t + 4), clo: Math.round((0.835 * s + 0.161) * 100) / 100 } }
/** 고른 옷이 일부뿐이면 빠진 자리에 기본 옷을 더해 어림. 소품만 있으면 판단하지 않음 */
export function wornTemp(items, me) {
  const on = (...s) => items.some((i) => s.includes(i.slot)); if (!on('top', 'outer', 'dress', 'bottom', 'skirt')) return null
  const add = []; if (!on('dress')) { if (!on('bottom', 'skirt')) add.push({ name: '팬츠', slot: 'bottom', thick: 2, as: '기본 바지' }); if (!on('top')) add.push({ name: '반팔 티셔츠', slot: 'top', thick: 2, as: '기본 티셔츠' }) }
  return { ...outfitTemp([...items, ...add], me), add: add.map((i) => i.as) }
}
/** 이 옷 하나를 흔한 차림에 섞어 입을 때 알맞은 기온 */
export function itemTemp(it, me) {
  const b = { name: '팬츠', slot: 'bottom', thick: 2 }, sh = { name: '반바지', slot: 'bottom', thick: 1 }, tee = { name: '반팔 티셔츠', slot: 'top', thick: 2 }, kn = { name: '니트', slot: 'top', thick: 3 }, x = { name: '스니커즈', slot: 'shoes' }, big = { name: '코트', slot: 'outer', thick: 2 }
  let a, c; if (it.slot === 'top') { a = [it, clo(it) < 0.13 ? sh : b, x]; c = clo(it) < 0.13 ? [it, b, x] : [it, b, x, big] } else if (it.slot === 'outer') { a = [tee, b, x, it]; c = [kn, { ...b, thick: 3 }, x, it] } else if (it.slot === 'dress') { a = [it, x]; c = [it, x, big] } else if (['bottom', 'skirt'].includes(it.slot)) { a = [tee, it, x]; c = isShort(it) ? [tee, it, x] : [kn, it, x, big] } else return null
  const p = outfitTemp(a, me).mid, q = outfitTemp(c, me).mid; return { hi: Math.round(p + 2), lo: Math.round(q - 2) }
}

// ── 색과 분위기 ──
const lch = (l) => ({ L: l[0], C: Math.hypot(l[1], l[2]), h: (Math.atan2(l[2], l[1]) * 180 / Math.PI + 360) % 360 })
const col = (it) => (it.colors?.[0] ? lch(it.colors[0].lab) : null)
export const colorName = (lab) => { const { L, C, h } = lch(lab); if (C < 9) return L > 88 ? '흰색' : L > 62 ? '연회색' : L > 32 ? '회색' : '검정'; if (L > 80 && C < 24 && h > 50 && h < 110) return '아이보리'; if (h > 45 && h < 100 && C < 40) return L > 62 ? '베이지' : L > 32 ? '브라운' : '다크브라운'; if (h > 230 && h < 310) return L < 28 ? '네이비' : C < 25 ? '블루그레이' : '블루'; if (h < 25 || h > 340) return L > 65 ? '핑크' : L < 32 ? '버건디' : '레드'; if (h < 60) return L > 60 ? '코랄' : '브릭'; if (h < 100) return '옐로우'; if (h < 175) return L < 45 || C < 25 ? '카키' : '그린'; if (h < 230) return '청록'; return '퍼플' }
const PC = { spring: { L: 74, C: 38, warm: 1 }, summer: { L: 74, C: 24, warm: -1 }, autumn: { L: 48, C: 34, warm: 1 }, winter: { L: 38, C: 46, warm: -1 } }
export const MOOD = { all: '전체', minimal: '미니멀', casual: '캐주얼', chic: '모던 시크', natural: '내추럴', street: '스트릿', formal: '단정한 차림', mix: '믹스매치' }
export const TPO = { any: '상관없음', school: '학교·일상', work: '출근', date: '데이트', interview: '면접', wedding: '하객', trip: '여행' }
function trait(it) { // [격식, 스트릿, 포근함]
  let f = 0.45, s = 0.3, n = 0.35; const q = it.words || it.name, a = (r, x, y, z) => { if (r.test(q)) { f += x; s += y; n += z } }
  a(/셔츠(?!.*티)|블라우스|슬랙스|로퍼|블레이저|더비|구두|트라우저|펌프스|원피스/i, 0.3, -0.2, 0); a(/코트|자켓|재킷/i, 0.15, -0.05, 0); a(/티셔츠|데님|청바지|진|스니커즈|맨투맨/i, -0.12, 0.05, 0.05); a(/후드|조거|카고|트레이닝|스웨트|바람막이|볼캡|나일론|그래픽/i, -0.28, 0.35, -0.05); a(/오버|와이드|벌룬|빅/i, -0.05, 0.2, 0.05); a(/니트|린넨|코튼|가디건|플리스|울|코듀로이/i, 0, -0.1, 0.35)
  return [cl(f, 0, 1), cl(s, 0, 1), cl(n, 0, 1)]
}
const MT = { minimal: [0.6, 0.1, 0.35], casual: [0.35, 0.35, 0.4], chic: [0.7, 0.2, 0.15], natural: [0.4, 0.1, 0.8], street: [0.12, 0.85, 0.3], formal: [0.88, 0.02, 0.3] }, TT = { school: 0.35, work: 0.65, date: 0.55, interview: 0.92, wedding: 0.85, trip: 0.28 }

const pale = (it) => { const c = it && col(it); return !!it && ((c && c.L > 86 && c.C < 15) || /화이트|아이보리|오프화이트|크림/.test(it.name ?? '')) }
/** 색과 기온이 맞아도 함께 입기 어색한 조합의 감점 */
function clash(set, me, want) {
  const g = (...s) => set.find((i) => s.includes(i.slot)), outer = g('outer'), top = g('top'), dress = g('dress'), low = g('bottom', 'skirt'), hat = g('hat'), why = []; let p = 0
  const heavy = outer && !sleeveless(outer) && clo(outer) >= HEAVY, easy = ['street', 'casual', 'mix'].includes(want.mood), cold = want.temp == null || want.temp < 15
  if (heavy && cold && top && isShort(top)) { p += 28; why.push('두꺼운 겉옷 안에 반팔이라 추울 수 있음') }
  if (heavy && low && low.slot === 'bottom' && isShort(low)) p += 24
  const strict = want.tpo === 'interview' || want.tpo === 'wedding' ? 1 : want.tpo === 'work' || want.mood === 'formal' ? 0.6 : 0, cap = hat && /볼캡|스냅백|캠프캡|버킷|비니|캡(?!\S)/.test(hat.name ?? ''), sporty = low && low.slot === 'bottom' && (isShort(low) || has(low, /트레이닝|조거|스웨트|스웻|레깅스/))
  if (strict) for (const i of set) { if (i === hat ? cap : i === low ? sporty || has(i, /찢|디스트로이드|카고/) : has(i, /후드|후디|맨투맨|스웨트|스웻|트레이닝|민소매|나시|탱크|바람막이|슬리퍼|뮬|러닝화|운동화/)) p += 25 * strict; else if (has(i, /티셔츠|데님|청바지|스니커즈/)) p += 9 * strict }
  else if (outer && !easy) { const suit = has(outer, /블레이저|수트|정장|트위드/), coat = has(outer, /코트|coat/i); if (cap) p += suit ? 12 : coat ? 6 : 0; if (sporty) p += suit ? 12 : coat ? 8 : 0 }
  if (want.tpo === 'wedding' && me.sex === 'f') { const w = pale(dress) ? 40 : pale(top) ? (outer && !pale(outer) ? 14 : 32) : pale(outer) ? 25 : 0; if (w) { p += w; why.push('하객 차림에는 흰옷을 피하는 편이 좋음') } }
  return { p, why }
}
export function rate(set, me, want) {
  const why = [], C = set.filter((i) => ['top', 'outer', 'dress', 'bottom', 'skirt', 'shoes', 'hat', 'bag', 'muffler'].includes(i.slot)).map((i) => ({ i, c: col(i) })).filter((x) => x.c); let s = 50
  // 색
  const vivid = C.filter((x) => x.c.C > 22), main = C.filter((x) => ['top', 'dress', 'outer', 'bottom', 'skirt'].includes(x.i.slot))
  if (vivid.length <= 1) { s += 12; why.push(vivid.length ? `${colorName(vivid[0].i.colors[0].lab)}만 포인트로 두고 나머지는 차분한 색` : '차분한 색끼리 맞춘 조합') } else { let worst = 0; for (let a = 0; a < vivid.length; a++) for (let b = a + 1; b < vivid.length; b++) { let d = Math.abs(vivid[a].c.h - vivid[b].c.h); d = Math.min(d, 360 - d); worst = Math.max(worst, d < 35 ? 0 : d > 150 ? 5 : 14) } s += 8 - worst; if (!worst) why.push('비슷한 색감끼리 이어지는 톤온톤') ; else if (worst <= 5) why.push('반대색을 대비시킨 조합') }
  if (main.length > 1) { const L = main.map((x) => x.c.L), d = Math.max(...L) - Math.min(...L); if (d > 25) { s += 5; why.push('위아래 밝기 차이가 있어 비율이 또렷함') } else if (d < 9 && !vivid.length) { s += want.mood === 'chic' ? 6 : 1; why.push('위아래를 비슷한 색으로 맞춰 길어 보임') } }
  if (set.filter((i) => (i.colors?.length ?? 0) > 2).length > 1) s -= 8
  // 퍼스널 컬러(얼굴과 가까운 옷)
  const face = set.find((i) => i.slot === 'top' || i.slot === 'dress'), pc = PC[me.tone]
  if (pc && face && col(face)) { const c = col(face), a = face.colors[0].lab, warm = a[2] > 4 ? 1 : a[2] < -2 ? -1 : 0, k = (warm * pc.warm >= 0 ? 5 : -6) + 4 - Math.abs(c.L - pc.L) / 12; s += k; if (k > 4) why.push('얼굴 가까이에 내 퍼스널 컬러와 맞는 색') }
  // 기온
  const t = outfitTemp(set, me); if (want.temp != null) { const d = Math.abs(t.mid - want.temp); s += d <= 3 ? 14 : d <= 6 ? 6 : -Math.min(34, (d - 6) * 2.6); if (d <= 4) why.unshift(`${want.temp}°C에 알맞은 두께`); else if (t.mid - want.temp > 6) why.unshift('이 기온에는 추울 수 있음'); else if (want.temp - t.mid > 6) why.unshift('이 기온에는 더울 수 있음') }
  // 분위기와 자리
  const tr = set.filter((i) => !['socks', 'ring', 'acc'].includes(i.slot)).map(trait), av = [0, 1, 2].map((k) => tr.reduce((a, x) => a + x[k], 0) / tr.length)
  if (MT[want.mood]) { const m = MT[want.mood], d = Math.hypot(av[0] - m[0], av[1] - m[1], (av[2] - m[2]) * 0.6); s += 12 - d * 34; if (d < 0.32) why.push(`${MOOD[want.mood]} 분위기에 가까움`) }
  if (want.mood === 'mix') { const f = tr.map((x) => x[0]); const d = Math.max(...f) - Math.min(...f); s += d * 22 - 4; if (d > 0.4) why.push('단정한 옷과 편한 옷을 섞음') }
  if (TT[want.tpo] != null) { const d = Math.abs(av[0] - TT[want.tpo]); s += 9 - d * 30; if (d < 0.16) why.push(`${TPO[want.tpo]} 자리에 어울림`) }
  // 핏 균형과 사이즈
  const wide = (i) => i && has(i, /오버|와이드|루즈|벌룬|빅|wide|over/i), low = set.find((i) => i.slot === 'bottom' || i.slot === 'skirt')
  if (face && low && wide(face) !== wide(low)) { s += 3; why.push(wide(low) ? '아래는 넉넉하고 위는 단정한 균형' : '위는 넉넉하고 아래는 깔끔한 균형') }
  const wrong = me.sex === 'f' ? /\b(MEN|MENS|MAN)\b|남성|남자|맨즈/i : /\b(WOMEN|WOMENS|WOMAN)\b|여성|여자|우먼|브라우스|스커트|치마|원피스/i; s -= set.filter((i) => has(i, wrong) || (me.sex !== 'f' && ['skirt', 'dress'].includes(i.slot))).length * 14
  const f = set.map((i) => i.fitScore).filter((v) => v != null); if (f.length) s += (Math.min(...f) - 65) / 6
  const cost = set.reduce((a, i) => a + (i.own ? 0 : i.price || 0), 0), unknown = set.filter((i) => !i.own && !i.price).length
  if (want.budget && cost > want.budget) s -= 60
  const bad = clash(set, me, want); s -= bad.p; why.unshift(...bad.why)
  return { set, raw: s, score: Math.round(cl(s, 1, 99)), why: [...new Set(why)].slice(0, 4), cost, unknown, temp: t }
}
/** 담은 옷으로 만들 수 있는 조합 중 좋은 것부터. lock: 꼭 넣을 옷 id */
export function combos(items, me, want, n = 8, lock = []) {
  const by = (s) => { const l = items.filter((i) => [].concat(s).includes(i.slot)), k = l.filter((i) => lock.includes(i.id)); return (k.length ? k : l).sort((a, b) => (b.fitScore ?? 60) - (a.fitScore ?? 60)).slice(0, 14) }
  const tops = by('top'), dr = by('dress'), low = by(['bottom', 'skirt']), sh = by('shoes'), ou = by('outer'), ex = ['hat', 'socks', 'glasses', 'muffler', 'bag', 'ring', 'acc'].map((s) => (['bag', 'ring', 'acc'].includes(s) ? by(s).filter((i) => lock.includes(i.id)) : by(s)))
  const base = []; for (const t of tops) for (const b of low) base.push([t, b]); for (const d of dr) base.push([d]); if (!base.length) { for (const t of tops) base.push([t]); for (const b of low) base.push([b]) } if (!base.length && ou.length) for (const o of ou) base.push([o])
  // 겉옷까지 걸친 모습으로 먼저 추림(안에 입는 옷만 보면 추운 날의 얇은 상의가 살아남음)
  const oLock = ou.some((o) => lock.includes(o.id)), outs = oLock ? ou : [null, ...ou]; let out = []
  const P = base.map((s) => { let b = -1e9; for (const o of outs) if (s[0] !== o) b = Math.max(b, rate(o ? [...s, o] : s, me, want).raw); return [b, s] }).sort((a, b) => b[0] - a[0]).slice(0, 90).map((r) => r[1])
  for (const s of P) for (const o of outs) { if (s[0] === o) continue; const q = o ? [...s, o] : s; for (const x of sh.length ? sh : [null]) out.push(rate(x ? [...q, x] : q, me, want)) }
  if (want.budget) out = out.filter((r) => r.cost <= want.budget && !r.unknown) // 가격을 모르면 예산에 맞는지 알 수 없음
  out.sort((a, b) => b.raw - a.raw)
  const pick = [], used = new Map(); for (const r of out) { const main = r.set.filter((i) => i.slot !== 'shoes'), k = main.map((i) => i.id).join(); if (used.has(k)) continue; const rep = main.reduce((a, i) => a + (used.get('i' + i.id) ?? 0), 0); r.rank = r.raw - rep * 7; used.set(k, 1); pick.push(r); for (const i of main) used.set('i' + i.id, (used.get('i' + i.id) ?? 0) + 1); if (pick.length > n * 12) break }
  pick.sort((a, b) => b.rank - a.rank)
  return pick.slice(0, n).map((r, k) => { // 소품은 하나만. 꼭 넣기로 고른 것과, 추운 날의 목도리는 따로
    let best = null, extra = 0
    for (const l of ex) for (const x of l) {
      const must = lock.includes(x.id), cold = x.slot === 'muffler' && want.temp != null && want.temp <= 7
      if (x.slot === 'muffler' && !must && want.temp != null && want.temp > 12) continue
      const q = rate([...r.set, x], me, want); if (want.budget && (q.cost > want.budget || q.unknown > r.unknown) && !must) continue
      if (must || cold) { r = q; continue }
      const v = q.raw + ((k + ex.indexOf(l)) % 3 === 0 ? 3 : 0); if (q.raw >= r.raw && (!best || v > extra)) { best = x; extra = v }
    }
    return best && k % 2 === 0 ? rate([...r.set, best], me, want) : r })
}
export const won = (n) => (n == null ? '가격 확인' : Math.round(n).toLocaleString('ko-KR') + '원')
export const label = (s) => SLOT[s]
