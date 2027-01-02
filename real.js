// 새로 담은 옷도 실제 사진처럼 그리기: 그리기 도구를 이 컴퓨터에 한 번 받아 두고, 이 컴퓨터의 그래픽카드로 그림
let W = null, seq = 0, job = null; const Q = new Map()
function hire(tell) { if (W) return W; W = new Worker('./draw/worker.js', { type: 'module' }); W.onmessage = ({ data: d }) => { if (!d.id) return tell(d); const q = Q.get(d.id); Q.delete(d.id); d.err ? q?.[1](new Error(d.err)) : q?.[0](d.ok) }; W.onerror = () => { for (const q of Q.values()) q[1](new Error('이 브라우저에서는 그리기 도구를 실행할 수 없습니다. 크롬이나 엣지 최신 버전에서 열어 주세요.')); Q.clear(); W = null }; return W }
const ask = (op, args) => new Promise((a, b) => { const w = hire((m) => job?.(m)); Q.set(++seq, [a, b]); w.postMessage({ id: seq, op, args }) })
export const stop = () => W?.postMessage({ op: 'stop' }), free = () => W && ask('free').catch(() => {}), wipe = () => ask('wipe')
/** 겉으로 보아 될 만한 기기인지. 휴대폰과 태블릿은 메모리가 모자라 뺌 */
export const maybe = !!navigator.gpu && !!navigator.storage?.getDirectory && !/iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) && (navigator.deviceMemory ?? 8) >= 8
export const able = () => ask('able')
export async function get(tell) { job = (m) => m.get && tell(m.get[0] / m.get[1]); try { await ask('get') } finally { job = null } }

const has = (i, r) => r.test(i.name) || (!/[가-힣a-z]{2}/i.test(i.name) && r.test(i.words ?? ''))
// 소매 길이를 모르면 'top'이라고만 함. 긴팔을 티셔츠라고 하면 반팔 아래 긴팔을 겹쳐 입은 것처럼 그려짐
const TEE = (i) => has(i, /티셔츠|반팔(?!.*(셔츠|남방))|[가-힣]\s?티$|\s티(\s|$)|t-?shirt|\btee\b/i)
const TOP = (i) => (has(i, /후드|후디|hood/i) ? 'hoodie' : has(i, /니트|스웨터|가디건|knit|sweater|cardigan/i) ? 'knit-sweater' : has(i, /맨투맨|스웨트|sweatshirt/i) ? 'sweatshirt' : has(i, /블라우스|blouse/i) ? 'blouse' : has(i, /민소매|나시|슬리브리스|탱크|뷔스티에|sleeveless|tank|camisole/i) ? 'top' : TEE(i) ? (i.arm === 'long' || has(i, /긴팔|긴소매|롱슬리브|long.?sleeve/i) ? 'long-sleeve-t-shirt' : i.arm === 'short' || has(i, /반팔|반소매|short.?sleeve/i) ? 't-shirt' : 'top') : has(i, /셔츠|남방|shirt/i) ? 'shirt' : has(i, /긴팔|롱슬리브/i) ? 'long-sleeve-t-shirt' : 'top')
const LOW = (i) => (i.slot === 'skirt' || has(i, /스커트|치마|skirt/i) ? 'skirt' : has(i, /반바지|쇼츠|숏\s?팬츠|숏츠|버뮤다|shorts/i) ? 'shorts' : has(i, /청바지|데님|진$|jean|denim/i) ? 'jeans' : 'pants')
const OUT = (i) => (has(i, /블레이저|수트|정장|테일러드|blazer|suit/i) ? 'blazer' : has(i, /코트|coat/i) ? 'coat' : has(i, /가디건|cardigan/i) ? 'cardigan' : 'jacket')
/** 그림에 들어갈 옷과, 그 차림에 맞는 글 조건의 이름. 위아래 중 하나는 있어야 함 */
export function plan(L) { const g = (...s) => L.find((i) => s.includes(i.slot)), d = g('dress'), t = d ?? g('top'), b = d ? null : g('bottom', 'skirt'), o = g('outer'), s = g('shoes'); if (!t && !b) return null; return { items: [t, b, o, s].filter(Boolean), key: [d ? 'dress' : t ? TOP(t) : '0', b ? LOW(b) : '0', o ? OUT(o) : '0', s ? 'shoes' : '0'].join('_'), miss: L.filter((i) => ![t, b, o, s].includes(i)) } }
/** 상품 사진에서 옷이 있는 자리만 조금 넉넉하게 남김. bb: 0~1로 적은 자리 */
export async function crop(blob, bb) { const b = await createImageBitmap(blob), W = b.width, H = b.height, [x0, y0, x1, y1] = bb ?? [0, 0, 1, 1], m = 0.05 * Math.max((x1 - x0) * W, (y1 - y0) * H), l = Math.max(0, x0 * W - m), t = Math.max(0, y0 * H - m), w = Math.min(W, x1 * W + m) - l, h = Math.min(H, y1 * H + m) - t, c = new OffscreenCanvas(Math.round(w), Math.round(h)), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, l, t, w, h, 0, 0, c.width, c.height); b.close(); return c.convertToBlob({ type: 'image/png' }) }
/** 그린 그림을 넣어 둔 코디 사진과 같은 크기로 넓힘. 양옆은 가장자리 색을 이음 */
async function widen(blob) { const b = await createImageBitmap(blob), c = new OffscreenCanvas(576, 864), x = c.getContext('2d'), l = (576 - b.width) / 2; x.drawImage(b, 0, 0, 1, b.height, 0, 0, l + 1, 864); x.drawImage(b, b.width - 1, 0, 1, b.height, l + b.width - 1, 0, l + 1, 864); x.drawImage(b, l, 0); b.close(); return c.convertToBlob({ type: 'image/png' }) }
/** who: 모델, key: 글 조건, blobs: 옷 사진(위·아래·겉옷·신발 차례) */
export async function draw(a, tell) { job = (m) => m.at != null && tell(m.at, m.left, m.part); try { const r = await ask('draw', a); return { blob: await widen(r.blob), marks: r.marks } } finally { job = null } }
