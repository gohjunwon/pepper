// 새로 담은 옷도 실제 사진처럼 그리기: 그리기 도구를 이 컴퓨터에 한 번 받아 두고, 이 컴퓨터의 그래픽카드로 그림
let W = null, seq = 0, job = null; const Q = new Map()
function hire(tell) { if (W) return W; W = new Worker('./draw/worker.js', { type: 'module' }); W.onmessage = ({ data: d }) => { if (!d.id) return tell(d); const q = Q.get(d.id); Q.delete(d.id); d.err ? q?.[1](new Error(d.err)) : q?.[0](d.ok) }; W.onerror = () => { for (const q of Q.values()) q[1](new Error('이 브라우저에서는 그리기 도구를 실행할 수 없습니다. 크롬이나 엣지 최신 버전에서 열어 주세요.')); Q.clear(); W = null }; return W }
const ask = (op, args) => new Promise((a, b) => { const w = hire((m) => job?.(m)); Q.set(++seq, [a, b]); w.postMessage({ id: seq, op, args }) })
export const stop = () => W?.postMessage({ op: 'stop' }), free = () => W && ask('free').catch(() => {}), wipe = () => ask('wipe')
/** 겉으로 보아 될 만한 컴퓨터인지(자세한 확인은 able). 메모리는 알려 주는 브라우저에서만 봄 */
export const maybe = !!navigator.gpu && !!navigator.storage?.getDirectory && (navigator.deviceMemory ?? 8) >= 8
export const able = () => ask('able')
export async function get(tell) { job = (m) => m.get && tell(m.get[0] / m.get[1]); try { await ask('get') } finally { job = null } }

const MAIN = [['dress'], ['top'], ['bottom', 'skirt'], ['outer'], ['shoes']], SMALL = ['hat', 'glasses', 'muffler', 'bag', 'socks']
/** 그림에 들어갈 옷(차례대로)과 소품. 반지처럼 아주 작은 것만 빠짐 */
export function plan(L) { const main = MAIN.map((s) => L.find((i) => s.includes(i.slot))).filter(Boolean), small = SMALL.map((s) => L.find((i) => i.slot === s)).filter(Boolean); return main.length + small.length ? { main, small, miss: L.filter((i) => !main.includes(i) && !small.includes(i)) } : null }
/** 상품 사진에서 옷이 있는 자리만 조금 넉넉하게 남김. bb: 0~1로 적은 자리 */
export async function crop(blob, bb) { const b = await createImageBitmap(blob), W = b.width, H = b.height, [x0, y0, x1, y1] = bb ?? [0, 0, 1, 1], m = 0.05 * Math.max((x1 - x0) * W, (y1 - y0) * H), l = Math.max(0, x0 * W - m), t = Math.max(0, y0 * H - m), w = Math.min(W, x1 * W + m) - l, h = Math.min(H, y1 * H + m) - t, c = new OffscreenCanvas(Math.round(w), Math.round(h)), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, l, t, w, h, 0, 0, c.width, c.height); b.close(); return c.convertToBlob({ type: 'image/png' }) }
/** 체형 모델 사진에서 얼굴만 크게. 모델 사진은 모두 같은 자리에 서 있음 */
export async function face(blob) { const b = await createImageBitmap(blob), s = b.height * 0.19, c = new OffscreenCanvas(256, 256), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, (b.width - s) / 2, b.height * 0.015, s, s, 0, 0, 256, 256); b.close(); return c.convertToBlob({ type: 'image/png' }) }
/** 그린 그림을 넣어 둔 코디 사진과 같은 크기로 넓힘. 양옆은 가장자리 색을 이음 */
async function widen(blob) { const b = await createImageBitmap(blob), c = new OffscreenCanvas(576, 864), x = c.getContext('2d'), l = (576 - b.width) / 2; x.drawImage(b, 0, 0, 1, b.height, 0, 0, l + 1, 864); x.drawImage(b, b.width - 1, 0, 1, b.height, l + b.width - 1, 0, l + 1, 864); x.drawImage(b, l, 0); b.close(); return c.convertToBlob({ type: 'image/png' }) }
const run = async (op, a, tell) => { job = (m) => m.at != null && tell(m.at, m.left); try { const r = await ask(op, a); return { ...r, blob: await widen(r.blob) } } finally { job = null } }
/** guide: 실측대로 맞춘 간단 미리보기, blobs: 옷 사진, small: 소품 사진 */
export const draw = (a, tell) => run('draw', a, tell)
/** 그린 정면 사진(z)을 다른 자세로. pose: quarter, side, back, over, pocket, walk */
export const turn = (a, tell) => run('turn', a, tell)
