// 쇼핑몰 화면에서 상품 이름·가격·사진·실측표·소재·두께를 읽고 종류를 나눔
export const SLOT = { top: '상의', outer: '아우터', dress: '원피스', bottom: '바지', skirt: '치마', shoes: '신발', hat: '모자', socks: '양말', glasses: '안경', ring: '반지', muffler: '목도리', bag: '가방', acc: '기타 악세서리' }
export const GROUPS = [['상의', ['top', 'dress']], ['아우터', ['outer']], ['하의', ['bottom', 'skirt']], ['신발', ['shoes']], ['모자', ['hat']], ['양말', ['socks']], ['악세서리', ['glasses', 'ring', 'muffler', 'bag', 'acc']]]
const W = [
  ['dress', '원피스|드레스|점프수트|점프슈트|dress|one-?piece|jumpsuit'],
  ['outer', '자켓|재킷|쟈켓|블레이저|코트|패딩|점퍼|잠바|가디건|카디건|집업|파카|블루종|무스탕|바람막이|윈드브레이커|아노락|야상|트렌치|플리스|후리스|베스트|조끼|다운|MA-?1|jacket|coat|blazer|parka|cardigan|blouson|vest|hoodie zip|windbreaker|fleece|puffer'],
  ['skirt', '스커트|치마|skirt'],
  ['bottom', '팬츠|바지|멜빵바지|오버롤|overalls?|dungarees|데님팬츠|청바지|진|슬랙스|조거|쇼츠|반바지|레깅스|트라우저|치노|카고|버뮤다|pants|jeans|slacks|trousers|shorts|leggings|chinos?|joggers?|denim'],
  ['shoes', '스니커즈|운동화|구두|로퍼|부츠|샌들|슬리퍼|뮬|단화|플랫슈즈|힐|펌프스|워커|더비|옥스포드화|슬립온|캔버스화|러닝화|슈즈|신발|sneakers?|shoes?|loafers?|boots?|sandals?|slippers?|mules?|heels?'],
  ['hat', '모자|볼캡|스냅백|바이저|캡|비니|버킷햇|햇|베레모|버킷|군밤모자|바라클라바|cap|hat|beanie|beret|balaclava'],
  ['socks', '양말|삭스|스타킹|타이츠|덧신|socks?|stockings?|tights'],
  ['glasses', '안경|선글라스|안경테|고글|아이웨어|glasses|sunglasses|eyewear'],
  ['ring', '반지|링|ring'],
  ['muffler', '머플러|목도리|스카프|넥워머|숄|muffler|scarf'],
  ['bag', '가방|백팩|숄더백|토트백|크로스백|에코백|클러치|메신저백|보스턴백|버킷백|미니백|호보백|장바구니|백|backpack|bag|tote'],
  ['acc', '목걸이|팔찌|귀걸이|이어링|이어커프|귀찌|벨트|시계|장갑|넥타이|타이|헤어핀|헤어밴드|키링|브로치|파우치|necklace|bracelet|earrings?|belt|watch|gloves?'],
  ['top', '티셔츠|셔츠|티|맨투맨|스웨트셔츠|스웻셔츠|후드|후디|후드티|니트|스웨터|블라우스|나시|민소매|탱크탑|슬리브리스|폴로|피케|롱슬리브|긴팔|반팔|터틀넥|폴라|크롭탑|뷔스티에|상의|탑|크루넥|풀오버|t-?shirts?|tee|shirts?|sweater|sweatshirt|hoodie|knit|blouse|top|tank|pullover|turtleneck'],
].map(([s, r]) => [s, r.split('|')])

/** 한국어 상품명은 뒤에 오는 말이 종류이므로 가장 뒤에 나온 낱말을 믿음 */
export function classify(name, crumb = '') {
  const find = (t) => {
    t = ' ' + t.toLowerCase().replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|<[^>]*>/g, ' ').replace(/[_/|·,+-]/g, ' ') + ' '; let best = null
    for (const [slot, ws] of W) for (const w of ws) {
      const en = /^[a-z?-]+/.test(w), re = new RegExp(en ? `(?<![a-z])${w}(?![a-z])` : w.toLowerCase(), 'g'); let m
      while ((m = re.exec(t))) {
        const e = m.index + m[0].length, nx = t[e] ?? ' '
        if (!en && w.length === 1 && !(/\s/.test(nx) && (w !== '티' || true))) continue // '진', '링', '캡'처럼 짧은 말은 낱말 끝일 때만
        if (!en && w.length === 2 && /[가-힣]/.test(nx) && !/팩|세|종|용|류|\d/.test(nx) && slot !== 'top') { if (!W.some(([, v]) => v.some((q) => q !== w && t.startsWith(q.toLowerCase(), m.index)))) continue }
        if (!best || e > best.e || (e === best.e && m[0].length > best.l)) best = { e, l: m[0].length, slot, w: m[0] }
      }
    }
    return best
  }
  const a = find(name), b = crumb ? find(crumb) : null
  let slot = a?.slot ?? b?.slot ?? null
  // 집업: 앞이 다 열리면 아우터, 목만 열리는 하프집업은 상의. 낱말 순서와 상관없이 같게 나눔
  const half = /(하프|반|쿼터|half|quarter)[\s-]*(집업|zip)/i.test(name), zip = /집업|zip[\s-]*up|full[\s-]*zip/i.test(name)
  if (half && slot === 'outer' && a?.w === '집업') slot = 'top'
  else if (zip && !half && slot === 'top' && /후드|후디|니트|스웨터|맨투맨|스웨트|스웻|티|hoodie|knit|sweat/i.test(a?.w ?? '')) slot = 'outer'
  if (b && a && a.slot !== b.slot && a.l <= 2 && b.l > 2) slot = b.slot
  if (/이불|커튼|쿠션|러그|화장품|크림|향수|세럼|샴푸|마스크팩|조명|접시|머그|수건|담요|강아지|반려|책상|의자/.test(name) && !a) slot = null
  if (/반려견|강아지|인형/.test(name)) slot = null
  return slot
}

const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/\d+(?:\.\d+)?/); return m ? +m[0] : null }
const abs = (u, base) => { try { u = String(u || '').trim(); if (!u || u.startsWith('data:')) return ''; if (u.startsWith('//')) u = 'https:' + u; const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : '' } catch { return '' } }
const txt = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim()

const M = [['length', /총\s*장|총\s*기장|총\s*길이|전체\s*길이|옷\s*길이|기장|^길이|body length|^length/i], ['shoulder', /어깨|shoulder/i], ['chest', /가슴|품(?!질)|chest|bust/i], ['sleeve', /소매\s*(?:길이|장)?$|소매길이|팔\s*길이|화장|sleeve/i], ['waist', /허리|waist/i], ['hip', /엉덩이|힙|hip/i], ['thigh', /허벅지|thigh/i], ['rise', /밑위|rise/i], ['hem', /밑단|hem|leg opening/i], ['foot', /발\s*길이|foot|굽\s*제외|mm/i], ['heel', /굽|heel/i], ['height', /발목\s*길이|목\s*길이/i]]
export const meas = (t) => { t = t.replace(/^\s*\d+\s*/, '').replace(/\(.*?\)/g, ' ').trim(); if (!t || t.length > 22) return null; if (/소매\s*(밑단|통|단)|암홀/.test(t)) return 'x'; for (const [k, r] of M) if (r.test(t)) return k; return null }
const val = (t) => { t = t.replace(/,/g, '.'); const r = t.match(/(\d+(?:\.\d+)?)\s*(?:-|~|–|부터)\s*(\d+(?:\.\d+)?)/); if (r) return [+r[1], +r[2]]; const m = t.match(/^\D{0,6}(\d+(?:\.\d+)?)/); return m ? +m[1] : null }

/** 재는 방법: f 단면(펴 놓고 잰 너비), r 둘레 */
const how = (t) => (/단면|반품|half|flat/i.test(t) ? 'f' : /둘레|round|circum/i.test(t) ? 'r' : '')

/** 실측표 읽기 */
export function sizeTables(doc) {
  const out = []
  for (const t of doc.querySelectorAll('table')) {
    const g = [...t.rows].map((r) => [...r.cells].map((c) => { const h = c.querySelector('[aria-hidden=true]'); return txt(h && /\d/.test(h.textContent) ? h : c) })).filter((r) => r.length); if (g.length < 2 || g.length > 40) continue
    const head = g.findIndex((r) => r.filter((c) => meas(c)).length >= Math.min(2, Math.max(1, r.length - 1)))
    let cols = null, rows = []
    const near = [t.caption, t.previousElementSibling, t.parentElement?.previousElementSibling, t.nextElementSibling].map((e) => { const x = txt(e); return x.length < 200 ? x : '' }).join(' '), all = /단면\s*(기준|측정|사이즈|치수|실측|으로)/.test(near) ? 'f' : /둘레\s*(기준|측정|사이즈|치수|실측|으로)/.test(near) ? 'r' : ''
    if (head >= 0) {
      cols = g[head].map(meas); const ways = Object.fromEntries(cols.map((c, j) => [c, how(g[head][j]) || all])), free = cols[0] != null // 사이즈 이름 칸이 표 밖에 따로 있는 경우
      let body = g.slice(head + 1).filter((r) => r.filter((c) => val(c) != null).length >= Math.max(1, cols.filter(Boolean).length * 0.5)), names = null
      if (free) { let p = t; for (let i = 0; i < 4 && p && !names; i++) { p = p.parentElement; for (const u of p?.querySelectorAll('ul,ol') ?? []) { const v = [...u.children].map(txt).filter((x) => x && x.length < 16 && !/^(cm|inch|mm|내 사이즈)$/i.test(x)); if (v.length === body.length) { names = v; break } } } }
      rows = body.map((r, i) => ({ label: free ? names?.[i] ?? `사이즈 ${i + 1}` : r[0], v: Object.fromEntries(cols.map((c, j) => [c, val(r[j] ?? '')]).filter(([c, x]) => c && c !== 'x' && x != null)), m: ways }))
    } else {
      const m = g.map((r) => meas(r[0])), ways = Object.fromEntries(g.map((r, i) => [m[i], how(r[0]) || all])); if (m.filter(Boolean).length < 2) continue
      const h = g.find((r, i) => !m[i] && r.length > 1) ?? g[0]; const n = Math.max(...g.map((r) => r.length))
      for (let j = 1; j < n; j++) rows.push({ label: h[j] ?? `사이즈 ${j}`, v: Object.fromEntries(g.map((r, i) => [m[i], val(r[j] ?? '')]).filter(([c, x]) => c && c !== 'x' && x != null)), m: ways })
    }
    rows = rows.filter((r) => Object.keys(r.v).length && r.label && r.label.length < 24 && !/내 사이즈/.test(r.label)); if (rows.length) out.push(rows)
  }
  return out
}
const LAB = /^(?:XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|FREE|F|ONE(?:\s*SIZE)?|OS|\d{1,3}(?:호|인치|inch)?)(?:\s*[(/]\s*[\w~-]+\s*\)?)?$/i
/** 복사해 붙인 실측표를 읽음. 칸이 탭·줄바꿈·빈칸 어느 것으로 나뉘어 있어도, 가로세로가 바뀌어 있어도 됨 */
export function sizePaste(text, slot, strict) {
  const K = /(총\s*기장|총\s*길이|총\s*장|전체\s*길이|기장|어깨\s*(?:너비|넓이|단면)?|가슴\s*(?:둘레|단면|너비)?|소매\s*(?:길이|기장|장|밑단|통|단)?|화장|암홀\s*(?:단면|둘레)?|허리\s*(?:둘레|단면)?|엉덩이\s*(?:둘레|단면)?|힙\s*(?:둘레|단면)?|허벅지\s*(?:둘레|단면)?|밑위\s*(?:길이)?|밑단\s*(?:둘레|단면|너비)?|발\s*길이|굽\s*(?:높이)?)/g
  const t = String(text).replace(/\((?:cm|inch|단위[^)]*)\)|(?<=\d)\s*cm\b|단위\s*[:：]?\s*(?:cm|센티(?:미터)?)|[±]\s*\d+(?:\s*[~-]\s*\d+)?/gi, ' ').replace(K, (m) => `\t${m.replace(/\s+/g, '')}\t`).replace(/[|,:：/](?=\s|\t|$)|(?<=\s|\t)[|:：/-](?=\s|\t|$)/g, ' ')
  const tk = t.split(/[\t\n\r]+|\s+/).map((x) => x.trim()).filter((x) => x && !/^(cm|inch|사이즈|size|치수|단면|둘레|실측|구분|호칭)$/i.test(x)), isM = (x) => meas(x), isN = (x) => /^\d{1,3}(?:[.,]\d+)?(?:[~-]\d{1,3}(?:\.\d+)?)?$/.test(x), ways = /단면\s*(기준|측정|사이즈|치수|실측|으로)/.test(text) ? 'f' : /둘레\s*(기준|측정|사이즈|치수|실측|으로)/.test(text) ? 'r' : ''
  const ok = (rows) => rows.length && rows.every((r) => Object.keys(r.v).length) && (!strict || (rows.every((r) => LAB.test(r.label)) && Object.keys(rows[0].v).length > 1)); let best = null
  for (let i = 0; i < tk.length && !best; i++) {
    if (!isM(tk[i])) continue; let n = 1; while (i + n < tk.length && isM(tk[i + n])) n++
    const cols = tk.slice(i, i + n).map(meas), m = Object.fromEntries(cols.map((c, j) => [c, how(tk[i + j]) || ways])), rows = []
    if (n > 1) { // 위에 항목 이름, 아래로 사이즈
      let j = i + n; while (j + n < tk.length + 0 || j + n === tk.length - 0) { const l = tk[j], v = tk.slice(j + 1, j + 1 + n); if (!l || v.length < n || !v.every((x) => isN(x) || /^[-–x]$/i.test(x)) || (!LAB.test(l) && isN(l))) break; rows.push({ label: l, v: Object.fromEntries(cols.map((c, q) => [c, val(v[q])]).filter(([c, x]) => c !== 'x' && x != null)), m }); j += n + 1 }
      if (ok(rows)) best = rows
    } else { // 왼쪽에 항목 이름, 옆으로 사이즈
      let j = i; const R = []; while (j < tk.length && isM(tk[j])) { const a = []; let q = j + 1; while (q < tk.length && isN(tk[q])) a.push(tk[q++]); if (!a.length || (R.length && a.length !== R[0].a.length)) break; R.push({ k: meas(tk[j]), w: how(tk[j]) || ways, a }); j = q }
      const c = R[0]?.a.length, b0 = c === 1 && /^[-–]$/.test(tk[i - 1] ?? '') ? i - 1 : i, L = tk.slice(Math.max(0, b0 - (c ?? 0)), b0); if (R.length > 1 && c) { const nm = L.length === c && L.every((x) => LAB.test(x)) ? L : null; if (!nm && strict) continue; const mm = Object.fromEntries(R.map((r) => [r.k, r.w])); for (let q = 0; q < c; q++) rows.push({ label: nm?.[q] ?? (c === 1 ? 'FREE' : `사이즈 ${q + 1}`), v: Object.fromEntries(R.map((r) => [r.k, val(r.a[q])]).filter(([k, x]) => k !== 'x' && x != null)), m: mm }); if (ok(rows)) best = rows }
    }
    i += n - 1
  }
  if (!best || best.length === 1) { const r = sizeText(text); if (r.length > (best?.length ?? 0)) best = r }
  return best ? normRows(best, slot) : null
}
/** "M 어깨 45 가슴 52 총장 70"처럼 글로 적힌 실측 */
export function sizeText(t) {
  const K = '(?:총장|총기장|총길이|기장|어깨(?:너비|단면)?|가슴(?:둘레|단면|너비)?|소매(?:길이|장)?|허리(?:둘레|단면)?|엉덩이(?:둘레|단면)?|힙|허벅지(?:단면|둘레)?|밑위(?:길이)?|밑단(?:단면|둘레)?)', re = new RegExp(`(?<![A-Za-z0-9가-힣.])((?:XXS|XS|S|M|L|XL|XXL|2XL|3XL|FREE|F|ONE|\\d{2,3})(?:\\s*사이즈)?)\\s*[\\])]?\\s*[:\\-–]?\\s*((?:${K}\\s*[:\\-]?\\s*\\d{1,3}(?:\\.\\d+)?\\s*(?:cm)?[\\s,/·|]*){2,})`, 'gi'), rows = []; let m
  while ((m = re.exec(t)) && rows.length < 12) { const v = {}, w = {}; for (const q of m[2].matchAll(new RegExp(`(${K})\\s*[:\\-]?\\s*(\\d{1,3}(?:\\.\\d+)?)`, 'g'))) { const k = meas(q[1]); if (k && k !== 'x') { v[k] = +q[2]; w[k] = how(q[1]) } } if (Object.keys(v).length > 1) rows.push({ label: m[1].replace('사이즈', '').trim(), v, m: w }) }
  return rows
}
/** 표 값의 뜻을 맞춤: 가슴·허리·엉덩이와 상의 밑단은 둘레로, 허벅지와 바지 밑단은 단면으로. 몸 치수표는 따로 구분
 *  '단면/둘레' 표기를 먼저 믿고, 없으면 표 전체의 가운데 값과 다른 부위와의 비율로 판단(사이즈마다 판단이 갈리지 않게) */
export function normRows(rows, slot) {
  const body = rows.some((r) => Object.values(r.v).some(Array.isArray)), out = rows.map((r) => ({ label: r.label.replace(/\s+/g, ' '), v: { ...r.v } }))
  const mid = (k) => { const v = rows.map((r) => r.v[k]).filter((x) => typeof x === 'number' && x > 0).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0 }
  if (!body) {
    // [둘레라면 이보다 작을 수 없음, 단면이라면 이보다 클 수 없음]: 쇼핑몰이 이름을 잘못 적은 경우를 거름
    const LIM = { chest: [60, 92], waist: [48, 74], hip: [68, 92], thigh: [36, 50], hem: [20, 130] }, R = {}, pants = slot === 'bottom', skirt = slot === 'skirt'
    const flat = (k, guess) => { const M = mid(k), w = rows.map((r) => r.m?.[k]).find(Boolean); if (!M) return null; const f = w === 'f' && M <= LIM[k][1] ? true : w === 'r' && M >= LIM[k][0] ? false : guess(M); R[k] = f ? M * 2 : M; return f }
    const sh = mid('shoulder'), F = {}
    F.hip = flat('hip', (M) => M < 72)
    F.chest = flat('chest', (M) => M < 60 || (sh ? M < sh * 1.5 : M < 75))
    F.waist = flat('waist', (M) => M < 48 || (R.hip ? M < R.hip * 0.5 : M < 54))
    F.thigh = flat('thigh', (M) => (R.hip ? M <= R.hip * 0.43 : M <= 46))
    F.hem = flat('hem', (M) => (pants ? (F.thigh === false ? false : R.thigh ? M <= R.thigh * 0.6 : M <= 42) : skirt ? M < 76 : R.chest ? M < R.chest * (slot === 'dress' ? 0.95 : 0.66) : M < 75))
    const toR = (k) => { if (F[k]) for (const r of out) if (r.v[k]) r.v[k] = Math.round(r.v[k] * 20) / 10 }, toF = (k) => { if (F[k] === false) for (const r of out) if (r.v[k]) r.v[k] = Math.round(r.v[k] * 5) / 10 }
    toR('chest'); toR('waist'); toR('hip'); toF('thigh'); if (pants || skirt) toF('hem'); else toR('hem')
  }
  for (const r of out) if (r.v.foot > 100) r.v.foot /= 10
  return { body, rows: out }
}

export const FIBER = { 면: '면|코튼|cotton', 폴리에스터: '폴리에스터|폴리에스테르|폴리|polyester', 나일론: '나일론|nylon', 울: '울|모(?!달|헤|델)|양모|메리노|램스울|wool|merino', 캐시미어: '캐시미어|cashmere', 아크릴: '아크릴|acrylic', 레이온: '레이온|비스코스|rayon|viscose', 린넨: '린넨|리넨|마(?=\\s*\\d)|linen', 스판: '스판덱스|스판|폴리우레탄|엘라스탄|spandex|elastane|polyurethane', 다운: '거위\\s*솜털|오리\\s*솜털|다운|솜털|down', 텐셀: '텐셀|리오셀|모달|tencel|lyocell|modal', 가죽: '천연\\s*가죽|소가죽|양가죽|leather', 실크: '실크|silk', 앙고라: '앙고라|모헤어|알파카|mohair|alpaca' }
export function materials(t) {
  const o = {}; t = t.replace(/\s+/g, ' ')
  for (const [k, r] of Object.entries(FIBER)) { const m = t.match(new RegExp(`(?:${r})\\s*[:(]?\\s*(\\d{1,3})\\s*%`, 'i')) ?? t.match(new RegExp(`(\\d{1,3})\\s*%\\s*(?:${r})`, 'i')); if (m && +m[1] <= 100 && +m[1] > 0) o[k] = +m[1] }
  return Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5)
}
const THICK = ['얇음', '약간 얇음', '보통', '약간 두꺼움', '두꺼움']
function facts(doc, text, name) {
  const o = { thick: null, thickBy: '', season: [], stretch: null }; let on = null
  const odd = (cells) => { const c = {}; for (const x of cells) { const k = x.className + '|' + (x.getAttribute('data-on') ?? '') + (x.getAttribute('aria-selected') ?? ''); (c[k] ??= []).push(x) } const g = Object.values(c); return g.length > 1 ? g.sort((a, b) => a.length - b.length)[0].map(txt) : [] }
  for (const r of doc.querySelectorAll('tr,ul,dl')) { const c = [...r.children].slice(r.children[0]?.tagName === 'TH' ? 1 : 0), t = c.map(txt); if (t.length > 7 || t.length < 3) continue
    if (t.includes('얇음') && t.includes('두꺼움')) { const v = odd(c)[0], i = THICK.indexOf(v); on = c.find((x) => txt(x) === v)?.className ?? null; if (i >= 0) { o.thick = i; o.thickBy = '쇼핑몰 표기' } else if (v && t.length === 3) { o.thick = { 얇음: 0, 보통: 2, 두꺼움: 4 }[v] ?? null; o.thickBy = '쇼핑몰 표기' } }
    if (t.includes('봄') && t.includes('겨울')) o.season = (on != null ? c.filter((x) => x.className === on).map(txt) : odd(c)).filter((x) => /봄|여름|가을|겨울/.test(x))
    if (t.includes('있음') && t.includes('없음') && t.includes('약간 있음') && o.stretch == null) { const v = odd(c)[0]; o.stretch = v ? { 있음: 2, '약간 있음': 1, 보통: 1 }[v] ?? 0 : null } }
  if (o.thick == null) { const m = text.match(/두께(?:감)?\s*[:：]?\s*(얇음|약간\s*얇음|보통|적당|약간\s*두꺼움|두꺼움|도톰|얇은|두꺼운)/); if (m && !/두께(?:감)?\s*[:：]?\s*얇음\s*(약간|보통|적당)/.test(text)) { o.thick = /약간\s*얇/.test(m[1]) ? 1 : /얇/.test(m[1]) ? 0 : /약간\s*두/.test(m[1]) || /도톰/.test(m[1]) ? 3 : /두꺼/.test(m[1]) ? 4 : 2; o.thickBy = '상품 설명' } }
  if (o.thick == null) { const g = text.match(/(\d{3})\s*(?:g\/?m²|gsm|g\/㎡)/i), z = text.match(/(\d{1,2}(?:\.\d)?)\s*(?:온스|oz)/i), w = g ? +g[1] : z ? +z[1] * 33.9 : 0; if (w > 60) { o.thick = w < 150 ? 0 : w < 190 ? 1 : w < 260 ? 2 : w < 340 ? 3 : 4; o.thickBy = `원단 무게 ${Math.round(w)}g/㎡` } }
  if (o.thick == null) { const s = name + ' ' + text.slice(0, 1500); const k = /기모|헤비\s*웨이트|heavy|도톰|두툼|본딩/i.test(s) ? 3 : /시어|시스루|쿨|린넨|리넨|썸머|여름용|얇은/i.test(name) ? 0 : null; if (k != null) { o.thick = k; o.thickBy = '상품 이름·설명' } }
  if (!o.season.length) { const m = text.match(/(?:시즌|계절)(?:감)?\s*[:：]?\s*((?:봄|여름|가을|겨울|사계절|간절기)[\s,/·]*)+/); if (m) o.season = m[0].match(/봄|여름|가을|겨울/g) ?? [] }
  return o
}

const PK = ['salePrice', 'discountedSalePrice', 'discountPrice', 'discountedPrice', 'finalPrice', 'sellPrice', 'sellingPrice', 'lastSalePrice', 'saleAmt', 'goodsPrice', 'dispPrice', 'price', 'priceInfo', 'prices', 'consumerPrice', 'originPrice', 'originalPrice', 'normalPrice', 'retailPrice'], NK = ['goodsName', 'productName', 'itemName', 'goodsNm', 'prdNm', 'prdName', 'godNm', 'dispName', 'product_name', 'translated_name', 'name', 'title'], IK = ['thumbnail', 'thumbnailImageUrl', 'imageUrl', 'goodsImage', 'image', 'imageURL', 'img', 'imgUrl', 'mainImageUrl', 'representativeImageUrl', 'thumbnailUrl', 'repImgUrl', 'image_url', 'productImages', 'images', 'mainImage', 'media'], UK = ['goodsLinkUrl', 'productUrl', 'landingUrl', 'link', 'url', 'webUrl', 'href']
const IMG = /\.(?:jpe?g|png|webp|avif)(?:$|[?#@/])|\/images?\/|[/.]img|phinf|cdn/i
/** 여는 괄호에서 짝이 맞는 닫는 괄호까지(글 안의 괄호는 세지 않음) */
function block(t, i) { let d = 0, q = 0; for (let k = i; k < t.length; k++) { const c = t.charCodeAt(k); if (q) { if (c === 92) k++; else if (c === 34) q = 0 } else if (c === 34) q = 1; else if (c === 123 || c === 91) d++; else if (c === 125 || c === 93) { if (!--d) return t.slice(i, k + 1) } } return '' }
/** 화면을 그리기 전 페이지에는 상품 정보가 글이 아니라 스크립트 안의 자료로 들어 있음: JSON, window.이름 = {…}, Next.js 조각, Nuxt 자료 */
function states(doc) {
  const out = []; let fl = ''; const put = (t) => { try { const v = JSON.parse(t); if (v && typeof v === 'object') out.push(v) } catch { /* JSON이 아님 */ } }
  for (const s of doc.querySelectorAll('script:not([src])')) {
    const t = s.textContent, ty = s.type || ''; if (t.length < 120 || t.length > 9e6 || ty.includes('ld+json')) continue
    if (/json/.test(ty) || s.id === '__NUXT_DATA__') { try { const v = JSON.parse(t); out.push(s.id === '__NUXT_DATA__' && Array.isArray(v) ? nuxt(v) : v) } catch { /* 다른 형식 */ } continue }
    if (t.includes('__next_f.push')) { for (const m of t.matchAll(/__next_f\.push\(\[\d+,("(?:[^"\\]|\\.)*")\]\)/g)) try { fl += JSON.parse(m[1]) } catch { /* 깨진 조각 */ } continue }
    if (!/price|이름|goods|product/i.test(t)) continue; let n = 0
    for (const m of t.matchAll(/(?:=|\()\s*([{[])\s*["{[]/g)) { if (n++ > 24) break; const b = block(t, m.index + m[0].indexOf(m[1])); if (b.length > 120) put(b.replace(/:\s*undefined\b/g, ':null')) }
    for (const m of t.matchAll(/JSON\.parse\(("(?:[^"\\]|\\.)*")\)/g)) try { put(JSON.parse(m[1])) } catch { /* 깨진 글 */ }
  }
  for (const l of fl.split('\n')) { const k = l.search(/[[{]/); if (k >= 0 && k < 12 && l.length > 120) put(l.slice(k)) }
  return out
}
/** Nuxt는 값을 번호로 가리키는 표로 적어 둠 */
function nuxt(a) { const C = new Map(), go = (i, d) => { if (typeof i !== 'number' || i < 0 || d > 40) return null; if (C.has(i)) return C.get(i); const v = a[i]; if (!v || typeof v !== 'object') return v; if (Array.isArray(v)) { if (typeof v[0] === 'string') { return /Reactive|Ref|Set/i.test(v[0]) ? go(v[1], d + 1) : null } const o = []; C.set(i, o); for (const x of v) o.push(go(x, d + 1)); return o } const o = {}; C.set(i, o); for (const k in v) o[k] = go(v[k], d + 1); return o }; return go(0, 0) }
const pick = (o, K) => { for (const k of K) if (o[k] != null && o[k] !== '') return o[k] }
const pr = (v) => { if (Array.isArray(v)) v = v[0]; for (let i = 0; i < 3 && v && typeof v === 'object'; i++) v = pick(v, PK) ?? v.amount ?? v.value ?? v.sale ?? v.final; const n = typeof v === 'number' ? v : typeof v === 'string' && /^[\d,.\s원₩]+$/.test(v) ? num(v) : null; return n >= 500 && n < 3e7 ? n : null }
const im = (v, base) => { for (let i = 0; i < 3 && v && typeof v === 'object'; i++) v = Array.isArray(v) ? v[0] : pick(v, ['url', 'imageUrl', 'image_url', 'src', 'path', 'originalUrl', 'image']); return typeof v === 'string' && v.length < 600 && IMG.test(v) ? abs(v, base) : '' }
function fromJson(S, base) {
  const out = []; let left = 90000; const seen = new Set()
  const go = (x, d) => { if (!x || typeof x !== 'object' || d > 24 || left-- < 0 || seen.has(x)) return; seen.add(x); if (!Array.isArray(x)) { const n = pick(x, NK), P = PK.filter((k) => !/consumer|origin|normal|retail/.test(k)).map((k) => pr(x[k])).filter(Boolean), p = P.length ? Math.min(...P) : PK.map((k) => pr(x[k])).find(Boolean), i = IK.map((k) => im(x[k], base)).find(Boolean); if (typeof n === 'string' && n.length > 2 && n.length < 140 && p && i) { const u = pick(x, UK); out.push({ name: n.replace(/<[^>]*>/g, ''), price: p, img: i, url: typeof u === 'string' ? abs(u, base) : '', brand: typeof x.brandName === 'string' ? x.brandName : typeof x.brand === 'string' ? x.brand : '', raw: x }) } } for (const v of Object.values(x)) go(v, d + 1) }
  for (const v of S) go(v, 0)
  return out
}
/** 이 주소의 상품에 해당하는 자료: 주소의 번호가 들어 있거나 이름이 같은 것 */
function ofPage(J, url, names) { const id = (url.match(/\d{5,}|[A-Z]{2,}\d{4,}\w*/g) ?? []).sort((a, b) => b.length - a.length)[0], T = names.join(' ').replace(/\s+/g, ''); return J.filter((o) => (id && Object.values(o.raw).some((v) => (typeof v === 'number' || typeof v === 'string') && String(v).length < 300 && String(v).includes(id))) || (o.name.length > 5 && T.includes(o.name.replace(/\s+/g, '')))).sort((a, b) => Object.keys(b.raw).length - Object.keys(a.raw).length)[0] ?? null }
const pics = (o, base) => { const r = []; const go = (x, d, k) => { if (r.length > 11 || d > 4) return; if (typeof x === 'string') { if (/im(?:g|age)|photo|thumb|url|src|^\d+$/i.test(k) && /^(?:https?:)?\/\/\S+\.(?:jpe?g|png|webp|avif)(?:$|[?#@/])/i.test(x)) { const u = abs(x, base); if (u && !r.includes(u)) r.push(u) } } else if (x && typeof x === 'object') for (const [q, v] of Object.entries(x)) if (!/review|recommend|related|banner|brand|seller|logo|icon|badge/i.test(q)) go(v, d + 1, q) }; go(o, 0, ''); return r }
/** 실측표가 다른 주소에 따로 있는 쇼핑몰(유니클로 등) */
const chartUrl = (S, base) => { let u = '', left = 60000; const go = (x, d) => { if (u || !x || typeof x !== 'object' || d > 20 || left-- < 0) return; for (const [k, v] of Object.entries(x)) { if (typeof v === 'string' && /size.?chart.?url|size.?guide.?url|size.?table.?url/i.test(k) && /^(?:https?:)?\/\/|^\//.test(v)) { u = abs(v, base); return } go(v, d + 1) } }; for (const v of S) go(v, 0); return u }
/** 자료 안의 실측: [{부위, 사이즈, 값}] 또는 {사이즈, items:[{부위, 값}]} 꼴을 모아 표로 만듦 */
function sizeJson(S) {
  const R = new Map(), W = {}; let left = 200000, n = 0; const seen = new Set(), str = (x) => Object.values(x).filter((v) => typeof v === 'string' && v.length && v.length < 24)
  const add = (lab, k, v, w) => { const q = val(String(v ?? '')); if (q == null || Array.isArray(q) || q < 2 || q > 200) return; const r = R.get(lab) ?? {}; if (r[k] == null) { r[k] = q; R.set(lab, r); W[k] ??= w; n++ } }
  const lk = (k) => (/size$|size_?(?:name|nm|label)$/i.test(k) ? 1 : 0), isLab = (v) => LAB.test(v) || /^\d{2,3}(?:[-/]\w+)?$/.test(v)
  const go = (x, lab, d) => { if (!x || typeof x !== 'object' || d > 26 || left-- < 0 || seen.has(x)) return; seen.add(x)
    if (!Array.isArray(x)) { const st = str(x), mk = st.find((v) => /[가-힣]/.test(v) && meas(v) && meas(v) !== 'x' && !/cm\s*$/.test(v)), nv = Object.entries(x).find(([k, v]) => /val|value|size|cm|length/i.test(k) && (typeof v === 'number' || /^\d{1,3}(?:\.\d+)?(?:\s*cm)?$/.test(v)) && !isLab(String(v) === String(lab) ? String(v) : '')), lb = Object.entries(x).sort(([p], [q]) => lk(q) - lk(p)).find(([k, v]) => /size|name|label|option|title/i.test(k) && !/(?:gb|cd|code|type|seq|order|qty|count|id)$/i.test(k) && (typeof v === 'string' || typeof v === 'number') && isLab(String(v)) && v !== nv?.[1])?.[1]; if (lb != null) lab = String(lb); if (mk && nv && lab) add(lab, meas(mk), nv[1], how(mk)) }
    for (const v of Object.values(x)) go(v, lab, d + 1) }
  for (const v of S) go(v, null, 0); if (n < 3) return null
  const rows = [...R].map(([label, v]) => ({ label, v, m: W })).filter((r) => Object.keys(r.v).length > 1); return rows.length && rows.length < 16 ? rows : null
}
const bestSrc = (i) => i?.getAttribute('data-original') || i?.getAttribute('data-src') || i?.getAttribute('data-lazy') || i?.getAttribute('ec-data-src') || (i?.getAttribute('src')?.startsWith('data:') ? '' : i?.getAttribute('src')) || (i?.getAttribute('srcset') || '').split(',')[0].trim().split(' ')[0]
const big = (u) => u.replace(/([?&])(width|w|RS|sw)=\d+/i, '$1$2=900').replace(/thumbnails\/images/, 'images').replace(/\?w=\d+$/, '')
const junk = /no_?-?image|no_?img|logo|icon|sprite|banner|blank|spacer|loading|badge|chip|swatch|profile|review|btn_|\.svg|\.gif/i
/** 칸 사이를 띄운 글. 붙여 읽으면 정가와 할인가가 한 숫자로 이어짐 */
const apart = (e) => { const o = [], w = e.ownerDocument.createTreeWalker(e, 4); while (w.nextNode()) { const t = w.currentNode.data.trim(); if (t) o.push(t) } return o.join(' ') }
/** 한 칸의 가격 후보 */
const costs = (e) => { const p = prices(apart(e)); return p.length ? p : prices(e.textContent) }
/** 한 상품 칸의 글에서 가격 후보. 배송비·적립·쿠폰·상품 번호는 뺌 */
const prices = (t) => {
  t = t.replace(/(?:배송비?|적립|쿠폰|포인트|리뷰|후기|찜|무료)[^\d]{0,8}[\d,]+\s*원?/g, ' ').replace(/[\d,]+\s*원?\s*(?:이상|적립|할인|쿠폰|배송|첫\s*구매|에\s*구매)|[\d,]+\s*\+|\([\d,]+\)|[\d,]+\s*(?:개|명|건|p|P|점)/g, ' ')
  const g = [...t.matchAll(/(?<![\w-])(\d{1,3}(?:,\d{3})+)|(?<![\w,-])(\d{4,7})\s*원|₩\s*(\d{4,7})/g)].map((m) => num(m[1] ?? m[2] ?? m[3])).filter((n) => n >= 900 && n < 2e7).slice(0, 4), mx = Math.max(...g); return g.filter((n) => n >= mx * 0.12)
}

const GONE = /찾을 수 없|존재하지 않|없는 (?:상품|페이지)|판매(?:가|기간이)? ?(?:종료|중지|끝)|에러\s?페이지|시스템\s?오류|404|not found|점검 ?중/i, WALL = /access denied|attention required|just a moment|403 forbidden|robot|captcha|보안 ?확인|security check|접근이? ?(?:제한|차단)|비정상적인 접근/i
/** 상품 이름에서 쇼핑몰 이름과 꾸밈말을 뗌 */
const tidy = (n) => String(n ?? '').replace(/\s+/g, ' ').replace(/\s*[|–:]\s*[^|–:]{1,24}$/, '').replace(/\s*-\s*사이즈.*$/, '').replace(/\s+-\s+[^-]{1,16}$/, (m) => (classify(m) ? m : '')).replace(/^(?:\s*(?:\[[^\]]*\]|\([^)]*\)|【[^】]*】))+(?=.{5})/, '').replace(/^[\s\-–|:]+/, '').trim()
/** 이름으로 쓸 수 없는 글: 쇼핑몰 이름, 빈 꾸밈말, 오류 안내 */
const empty = (n, site) => { const q = n.replace(/[\s[\]()]/g, '').toLowerCase(); return q.length < 2 || GONE.test(n) || WALL.test(n) || q === site.replace(/\s/g, '').toLowerCase() || (!classify(n) && /쇼핑|공식|온라인|스토어|포털|mall|shop|store|concept/i.test(n) && n.length < 34) }
export function parsePage(html, url, S = [], copied) {
  const doc = typeof html === 'string' ? new DOMParser().parseFromString(html, 'text/html') : html, og = (p) => doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.getAttribute('content')?.trim() ?? ''
  const title = txt(doc.querySelector('title')); if (WALL.test(title) || (typeof html === 'string' && html.length < 900 && /denied|forbidden|blocked/i.test(html))) return { blocked: true, items: [] }
  const ld = []; for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) try { const w = (x) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(w); ld.push(x); w(x['@graph']); w(x.itemListElement); if (x.item && typeof x.item === 'object') w(x.item) }; w(JSON.parse(s.textContent)) } catch { /* 깨진 정보 */ }
  const is = (x, t) => [].concat(x['@type'] ?? []).some((k) => k === t), prod = ld.find((x) => is(x, 'Product') || is(x, 'ProductGroup')), crumb = ld.filter((x) => is(x, 'ListItem') && typeof x.name === 'string').map((x) => x.name).slice(-4, 99).join(' > ')
  for (const s of doc.querySelectorAll('script,style,noscript,svg,template')) s.remove()
  const J = fromJson(S, url), site = og('og:site_name') || host(url), path = url.replace(/^https?:\/\/[^/]+/, '')
  let looks = !!prod || og('og:type') === 'product' || !!og('product:price:amount') || (/product|goods|item|prd|\/p\/|detail|view|\/\d{6,}(?:$|[/?#])|\d{6,}\.html/i.test(path) && !/categor|\/list|search|\/brands?\/?$|\/main|ranking/i.test(path))
  if (copied && !looks && /구매하기|바로\s*구매|장바구니|사이즈\s*선택|옵션\s*선택|add to (?:cart|bag)|buy now/i.test(txt(doc.body).slice(0, 80000))) looks = true
  const list = looks && (prod || og('product:price:amount')) ? [] : listing(doc, url, J)
  if (looks && (list.length < 12 || og('og:type') === 'product' || /\/(?:products?|goods|items?|vp\/products)\/[\w-]*\d{4,}|product_no=|goodsNo=|goods_no=|itemId=|branduid=/i.test(path) || (copied && list.length < 60))) {
    const heads = [...doc.querySelectorAll('h1,h2,h3,[class*=title i],[class*=name i],[class*=goods i] strong')].slice(0, 90).map(txt).filter((t) => t.length > 3 && t.length < 110), raws = [prod?.name, og('og:title'), og('twitter:title'), og('og:description').slice(0, 90), og('description').slice(0, 90), title].filter((x) => typeof x === 'string' && x)
    const jp = ofPage(J, url, [...raws, ...heads.slice(0, 20)]), cand = [...raws.slice(0, prod?.name ? 2 : 3), jp?.name, ...(copied ? copyNames(doc) : []), ...raws.slice(prod?.name ? 2 : 3), ...heads].map(tidy).filter((n) => n && !empty(n, site)), name = cand.find((n) => classify(n)) ?? cand[0] ?? ''
    const body = doc.body, T = txt(body).slice(0, 60000), offers = [].concat(prod?.offers ?? prod?.hasVariant?.map?.((v) => v.offers) ?? []).flat().map((x) => num(x?.price ?? x?.lowPrice)).filter(Boolean)
    const now = num(og('product:sale_price:amount')) || (offers.length ? Math.min(...offers) : 0) || num(og('product:price:amount')) || (copied ? copyPrice(doc, name) : 0) || jp?.price || wonIn([...doc.querySelectorAll('[class*=price i],[class*=Price],[id*=price i],[data-testid*=price i]')].slice(0, 12).map(txt).join(' ')) || wonIn(T.slice(0, 20000)) || null
    const imgs = []; const put = (u) => { u = abs(u, url); if (u && !junk.test(u) && !/^https?:\/\/[^/]+\/?$/.test(u)) { u = big(u); if (!imgs.includes(u)) imgs.push(u) } }
    put(og('og:image')); for (const i of [].concat(prod?.image ?? [])) put(typeof i === 'string' ? i : i?.url); if (jp) { if (!imgs.length) put(jp.img); for (const u of pics(jp.raw, url)) if (imgs.length < 12) put(u) }
    if (copied) for (const u of copyPics(doc, name)) if (imgs.length < 12) put(u)
    const key = (imgs[0]?.match(/\d{5,}/g) ?? []).sort((a, b) => b.length - a.length)[0]; for (const i of doc.images) { if (imgs.length > 11) break; const s = bestSrc(i); if (s && key && s.includes(key)) put(s) }
    if (imgs.length < 3) for (const i of doc.querySelectorAll('[class*=thumb] img,[class*=swiper] img,[class*=detail] img,[class*=product] img')) { if (imgs.length > 7) break; put(bestSrc(i)) }
    if (!name || !imgs.length) return { type: 'product', items: [], gone: GONE.test(title) || GONE.test(T.slice(0, 600)) }
    const slot = classify(name, (typeof prod?.category === 'string' ? prod.category : '') + ' ' + crumb) ?? classify(T.slice(0, 200)) ?? 'top', tb = sizeTables(doc).map((r) => normRows(r, slot)).sort((a, b) => a.body - b.body || Math.max(...b.rows.map((r) => Object.keys(r.v).length)) - Math.max(...a.rows.map((r) => Object.keys(r.v).length)))
    let sz = tb[0]; if (!sz) { const r = sizeJson(S); if (r) sz = normRows(r, slot) } if (!sz) { const r = sizeText(T); if (r.length) sz = normRows(r, slot) } if (!sz) for (const m of T.matchAll(/총\s*장|총\s*기장|총\s*길이|허리\s*(?:단면|둘레)|어깨\s*(?:너비|단면)/g)) { const r = sizePaste(T.slice(Math.max(0, m.index - 160), m.index + 900), slot, true); if (r) { sz = r; break } }
    const brand = (typeof prod?.brand === 'string' ? prod.brand : prod?.brand?.name) || og('product:brand') || jp?.brand || site, mt = materials([typeof prod?.material === 'string' ? prod.material : '', prod?.description ?? '', T].join(' ')), f = facts(doc, (prod?.description ?? '') + ' ' + T, name)
    const mv = T.match(/모델[^.]{0,40}?(\d{3})\s*cm[^.]{0,30}?(\d{2})\s*kg[^.]{0,40}?(XS|S|M|L|XL|FREE|\d{2,3})/i)
    return { type: 'product', items: [{ name: name.slice(0, 90), brand, price: now, url, imgs, slot, sizes: sz?.rows ?? [], bodyChart: !!sz?.body, material: mt, ...f, model: mv ? `모델 ${mv[1]}cm ${mv[2]}kg, ${mv[3]} 착용` : '', full: true, chart: sz ? '' : chartUrl(S, url), words: (name + ' ' + (typeof prod?.category === 'string' ? prod.category : '') + ' ' + crumb).slice(0, 300) }] }
  }
  const its = list.length >= 2 ? list : listing(doc, url, J)
  return { type: 'list', items: its, skipped: its.skipped ?? 0, gone: GONE.test(title) }
}
// ── 상품 화면을 통째로 복사해 붙여넣은 것 ── 제목 정보가 없으므로 글의 자리와 크기로 찾음
const near = (e) => { let n = e; for (let i = 0; i < 4 && n.parentElement; i++) { n = n.parentElement; const p = costs(n); if (p.length) return n.textContent.length < 1500 ? p.length : 0 } return 0 }
/** 여러 상품이 늘어선 칸(다른 상품 추천 등) 안인지: 가까운 둘레에 다른 상품으로 가는 사진 링크가 있음 */
const seenCard = new WeakMap(), isCard = (n) => { if (seenCard.has(n)) return seenCard.get(n); const v = n.textContent.length < 500 && !!n.querySelector('img') && costs(n).length > 0; seenCard.set(n, v); return v }
const inCard = (e) => {
  const a = e.closest('a[href]'); if (a && costs(a).length) return true
  for (let n = e, i = 0; i < 9 && n.parentElement && n.textContent.length < 500; i++, n = n.parentElement) { const P = n.parentElement; if (P.children.length > 2 && isCard(n) && [...P.children].filter((c) => c.tagName === n.tagName && isCard(c)).length > 2) return true }
  return false
}
function copyNames(doc) {
  const C = new Map(); let k = 0; for (const e of doc.querySelectorAll('h1,h2,h3,h4,strong,b,p,span,div,dt,td,a')) { if (k > 4000) break; k++; if (e.children.length > 2) continue; const t = txt(e); if (t.length < 4 || t.length > 110 || /^[\d,.%\s원₩+()-]+$/.test(t) || costs(e).length || /장바구니|바로\s*구매|구매하기|총\s*금액|쿠폰|배송|로그인|리뷰\s*\d/.test(t) || !classify(t) || inCard(e)) continue; const c = C.get(t) ?? { t, s: 0, at: k }; const fs = num((e.getAttribute('style') || e.parentElement?.getAttribute('style') || '').match(/font-size:\s*([\d.]+)px/)?.[1]) ?? 14; c.s += (/^H[1-3]$/.test(e.tagName) ? 4 : 0) + (/name|title|tit\b|goods|prd|product/i.test(e.className + ' ' + (e.parentElement?.className ?? '')) ? 2 : 0) + Math.min(3, Math.max(0, (fs - 14) / 3)) + (near(e) ? 3 : 0) + (t.length > 7 ? 1 : 0) - (/[>›]/.test(t) || (t.length < 24 && t.includes('/')) ? 3 : 0) - (e.closest('nav,header,footer') ? 4 : 0) - at(k); C.set(t, c) }
  for (const i of doc.images) { const t = (i.getAttribute('alt') || '').trim(), c = C.get(t); if (c) c.s += 2; else if (t.length > 6 && t.length < 110 && classify(t) && !inCard(i) && (num(i.getAttribute('width')) ?? 300) >= 200) C.set(t, { t, s: 3, at: 0 }) }
  return [...C.values()].sort((a, b) => b.s - a.s).slice(0, 4).map((c) => c.t); function at(n) { return Math.min(3, n / 900) }
}
function copyPrice(doc, name) { for (const e of doc.querySelectorAll('h1,h2,h3,h4,strong,b,p,span,div,dt,td')) { if (e.children.length > 2 || !txt(e).includes(name) || inCard(e)) continue; let n = e; for (let i = 0; i < 6 && n.parentElement; i++) { n = n.parentElement; const p = costs(n); if (p.length) return Math.min(...p) } } return 0 }
function copyPics(doc, name) {
  const key = name.replace(/\s+/g, '').slice(0, 12), L = []; let k = 0; for (const i of doc.images) { k++; const s = bestSrc(i); if (!s || !/^(?:https?:)?\/\//.test(s) || junk.test(s) || inCard(i)) continue; const st = i.getAttribute('style') || '', w = num(i.getAttribute('width')) ?? num(st.match(/(?:^|[;\s])width:\s*([\d.]+)px/)?.[1]) ?? 0, h = num(i.getAttribute('height')) ?? 0; if ((w && w < 60) || (w && h && h > w * 2.4)) continue; L.push([s, (key && (i.getAttribute('alt') || '').replace(/\s+/g, '').includes(key) ? 4 : 0) + (w >= 300 ? 3 : w ? 0 : 1) + (/상품|대표|썸네일|product|goods|item/i.test((i.getAttribute('alt') || '') + s) ? 1.5 : 0) - Math.min(2.5, k / 40)]) }
  return L.sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0])
}
const wonIn = (t) => { const m = t.match(/(\d{1,3}(?:,\d{3})+)\s*원|₩\s*(\d{1,3}(?:,\d{3})+)/); return m ? num(m[1] ?? m[2]) : null }
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\.|^m\.|^store\./, '') } catch { return '' } }

function listing(doc, url, J = []) {
  const seen = new Map(), brand = doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || host(url); let skip = 0
  const put = (o) => { const slot = classify(o.name); if (!slot) { skip++; return } const k = (o.url || o.img).replace(/[?#].*$/, '') + (o.url.match(/(?:goodsNo|product_no|branduid|goods_no|idx|no|id)=\w+/i)?.[0] ?? ''); if (seen.has(k)) return; seen.set(k, { name: o.name.slice(0, 90), brand: o.brand || brand, price: o.price, url: o.url || url, imgs: o.img ? [big(o.img)] : [], slot, sizes: [], material: [], thick: null, season: [], full: false, words: o.name }) }
  for (const a of doc.querySelectorAll('a[href],[data-href]')) {
    const all = [...a.querySelectorAll('img')], im = all.find((i) => { const s = bestSrc(i); return s && !junk.test(s) }) ?? all.find((i) => /no_?-?image/i.test(bestSrc(i) ?? '')); if (!im) continue
    const href = a.getAttribute('href') || '', u = /^javascript|^#/.test(href) ? '' : abs(href, url); let card = a, p = costs(a); if (!p.length) p = prices(a.getAttribute('aria-label') ?? '')
    for (let i = 0; i < 5 && !p.length && card.parentElement; i++) { card = card.parentElement; if (new Set([...card.querySelectorAll('a[href]')].filter((x) => x.querySelector('img')).map((x) => x.getAttribute('href').split('?')[0])).size > 1) break; p = costs(card) }
    if (!p.length) continue
    const lab = (a.getAttribute('aria-label') || '').split(',')[0].trim(), alt = (im.getAttribute('alt') || '').trim(), lines = [...card.querySelectorAll('*')].filter((e) => !e.children.length).map(txt).filter((t) => t.length > 3 && t.length < 90 && !/^[\d,.%\s원₩+()-]+$/.test(t) && !/^(무료배송|품절|쿠폰|단독|신상|NEW|BEST|SALE|좋아요|리뷰)/i.test(t))
    const cand = [lab, alt, ...lines].filter((t) => t && t.length > 2), name = cand.find((t) => classify(t)) ?? cand[0]; if (!name) continue
    if (/^[^\s]{1,6}\/[^\s]{1,8}$/.test(name)) continue // '재킷/베스트' 같은 분류 이름
    put({ name, price: Math.min(...p), img: junk.test(bestSrc(im)) ? '' : abs(bestSrc(im), url), url: u })
  }
  if (seen.size < 4) for (const o of J) put(o)
  const r = [...seen.values()].slice(0, 80); r.skipped = skip; return r
}
/** 페이지에서 실측표만 */
export function sizesIn(html, slot) { const d = new DOMParser().parseFromString(html, 'text/html'), t = sizeTables(d).map((r) => normRows(r, slot)).sort((a, b) => a.body - b.body || Math.max(...b.rows.map((r) => Object.keys(r.v).length)) - Math.max(...a.rows.map((r) => Object.keys(r.v).length)))[0]; if (t) return t; const r = sizeJson(states(d)); return r ? normRows(r, slot) : null }
/** copied: 주소로 읽은 것이 아니라 화면을 복사해 붙여넣은 것 */
export function parse(html, url, copied) { const d = new DOMParser().parseFromString(html, 'text/html'); return parsePage(copied ? d : html, url, copied ? [] : states(d), copied) }
