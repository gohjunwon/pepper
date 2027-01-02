// 밖으로 나가는 접속은 세 곳뿐: 상품 페이지 읽기(r.jina.ai), 상품 사진(wsrv.nl), 날씨(open-meteo.com). 내 사진은 어디로도 보내지 않음
import { host, parse, sizesIn } from './parse.js'
export const photo = (u, w = 900) => (u?.startsWith('blob:') || u?.startsWith('data:') || u?.startsWith('samples/') ? u : `https://wsrv.nl/?w=${w}&output=webp&q=88&url=${encodeURIComponent(u)}`)
let busy = 0
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (m, code) => Object.assign(new Error(m), { code })
async function page(url) {
  let r; try { r = await fetch('https://r.jina.ai/' + url, { headers: { 'X-Return-Format': 'html', 'X-Timeout': '20' }, signal: AbortSignal.timeout(40000), referrerPolicy: 'no-referrer' }) } catch (e) { throw e.name === 'TimeoutError' ? fail('쇼핑몰이 40초 안에 응답하지 않았습니다.', 'slow') : fail('인터넷 연결을 확인해 주세요.', 'net') }
  if (r.status === 429) throw fail('짧은 시간에 많이 불러왔습니다. 1분 뒤에 다시 해 주세요.', 'busy')
  if (!r.ok) throw fail(`${host(url)}은(는) 주소만으로 읽을 수 없는 쇼핑몰입니다.`, 'blocked'); return r.text()
}
/** 읽어 주는 곳은 화면을 그리기 전의 페이지를 줌. 옷 정보가 그 안에 없거나 쇼핑몰이 막으면 이유를 code로 알림: blocked, empty, gone, busy, slow, net */
export async function readUrl(url) {
  while (busy >= 2) await wait(200); busy++
  try {
    const p = parse(await page(url), url)
    if (p.blocked) throw fail(`${host(url)}은(는) 주소만으로 읽을 수 없는 쇼핑몰입니다.`, 'blocked')
    if (!p.items.length) throw p.gone ? fail('판매가 끝났거나 없는 상품 주소입니다.', 'gone') : fail('이 페이지는 주소만으로는 옷 정보가 보이지 않습니다.', 'empty')
    const x = p.items[0]; if (p.type === 'product' && x.chart && !x.sizes.length) { const t = await page(x.chart).then((h) => sizesIn(h, x.slot)).catch(() => null); if (t) { x.sizes = t.rows; x.bodyChart = t.body } } delete x.chart
    return p
  } finally { busy-- }
}
export async function getPhoto(u) {
  if (u.startsWith('samples/') || u.startsWith('blob:') || u.startsWith('data:')) return (await fetch(u)).blob()
  const r = await fetch(photo(u), { signal: AbortSignal.timeout(25000), referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('사진을 불러오지 못했습니다.'); const b = await r.blob(); if (!b.type.startsWith('image')) throw new Error('사진을 불러오지 못했습니다.'); return b
}
export const CITY = { 서울: [37.57, 126.98], 인천: [37.46, 126.71], 수원: [37.26, 127.03], 춘천: [37.88, 127.73], 강릉: [37.75, 128.88], 청주: [36.64, 127.49], 대전: [36.35, 127.38], 세종: [36.48, 127.29], 천안: [36.82, 127.11], 전주: [35.82, 127.15], 광주: [35.16, 126.85], 목포: [34.81, 126.39], 대구: [35.87, 128.6], 포항: [36.02, 129.34], 울산: [35.54, 129.31], 부산: [35.18, 129.08], 창원: [35.23, 128.68], 제주: [33.5, 126.53] }
export async function weather(city) {
  const [a, b] = CITY[city], r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${a}&longitude=${b}&current=temperature_2m,apparent_temperature,precipitation,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=1`, { signal: AbortSignal.timeout(12000) })
  if (!r.ok) throw new Error('날씨를 불러오지 못했습니다.'); const j = await r.json()
  return { now: Math.round(j.current.temperature_2m), feel: Math.round(j.current.apparent_temperature), hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]), rain: j.daily.precipitation_probability_max?.[0] ?? null, city }
}

/** 쇼핑몰 화면에서 누르는 '담기 단추'(즐겨찾기). 보고 있는 화면의 상품 정보만 간추려 주소 뒤에 붙여 엶 */
function clip(site) {
  const D = document, q = (s) => [...D.querySelectorAll(s)], e = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), src = (i) => i.currentSrc || i.src || i.dataset.src || i.dataset.original || ''
  let h = '<title>' + e(D.title) + '</title>'; for (const m of q('meta[property^="og:"],meta[property^="product:"]')) h += `<meta property="${e(m.getAttribute('property'))}" content="${e(m.content)}">`
  for (const s of q('script[type="application/ld+json"]')) if (s.textContent.length < 30000) h += '<script type="application/ld+json">' + s.textContent.replace(/<\//g, '<\\/') + '</' + 'script>'
  const slim = (n) => { const c = n.cloneNode(true); for (const x of c.querySelectorAll('script,style,svg,iframe')) x.remove(); for (const x of [c, ...c.querySelectorAll('*')]) for (const a of [...x.attributes]) if (!['class', 'aria-hidden', 'aria-selected', 'colspan'].includes(a.name)) x.removeAttribute(a.name); return c.outerHTML }
  h += '<body>'; const seen = new Set()
  for (const t of q('table').slice(0, 14)) { let n = t; for (let i = 0; i < 2; i++) if (n.parentElement && n.parentElement.innerText.length < t.innerText.length + 160) n = n.parentElement; if (seen.has(n)) continue; seen.add(n); const s = slim(n); if (s.length < 40000) h += s }
  const card = q('a[href]').filter((a) => a.querySelector('img')).map((a) => { let c = a; for (let i = 0; i < 5 && !/\d{1,3},\d{3}/.test(c.innerText || '') && c.parentElement; i++) c = c.parentElement; const i = [...a.querySelectorAll('img')].find((x) => src(x)); return i && /\d{1,3},\d{3}/.test(c.innerText || '') && c.innerText.length < 400 ? `<div><a href="${e(a.href)}" aria-label="${e(a.getAttribute('aria-label') || '')}"><img src="${e(src(i))}" alt="${e(i.alt)}"></a><p>${c.innerText.split('\n').slice(0, 9).map((x) => `<span>${e(x)}</span>`).join('')}</p></div>` : '' }).filter(Boolean)
  const T = D.body.innerText, near = (r) => { const i = T.search(r); return i < 0 ? '' : T.slice(Math.max(0, i - 200), i + 1200) }
  h += '<div class="detail">' + q('img').filter((i) => (i.naturalWidth || i.width) > 280 && (i.naturalHeight || i.height) < (i.naturalWidth || i.width) * 2.2).slice(0, 14).map((i) => `<img src="${e(src(i))}">`).join('') + '</div><p>' + e(T.slice(0, 2500) + ' ' + near(/총장|총길이|허리단면|어깨\s*너비/) + ' ' + near(/혼용률|소재\s*[:：]|제품\s*소재|면\s*\d+\s*%/) + ' ' + near(/두께감?/)) + '</p><section>' + [...new Set(card)].slice(0, 70).join('') + '</section></body>'
  const go = (z) => { window.open(site + '#clip=' + z + '&u=' + encodeURIComponent(location.href), '_blank') }
  new Response(new Blob([h]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer().then((b) => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); go(btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')) })
}
export const bookmarklet = (site) => 'javascript:' + encodeURIComponent(`(${clip.toString().replace(/\n\s*/g, '\n')})(${JSON.stringify(site)})`)
export async function unclip(hash) {
  const m = hash.match(/clip=([\w-]+)(?:&u=([^&]+))?/); if (!m) return null
  const b = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), u = Uint8Array.from(b, (c) => c.charCodeAt(0)), html = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(), url = decodeURIComponent(m[2] ?? '')
  return parse(html, /^https?:/.test(url) ? url : 'https://shop.invalid/')
}
