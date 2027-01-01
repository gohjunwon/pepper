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

const PK = ['salePrice', 'discountPrice', 'discountedPrice', 'finalPrice', 'sellPrice', 'sellingPrice', 'lastSalePrice', 'goodsPrice', 'dispPrice', 'price', 'consumerPrice', 'originPrice', 'normalPrice'], NK = ['goodsName', 'productName', 'itemName', 'goodsNm', 'prdNm', 'prdName', 'godNm', 'name', 'title'], IK = ['thumbnail', 'thumbnailImageUrl', 'imageUrl', 'goodsImage', 'image', 'imageURL', 'img', 'imgUrl', 'mainImageUrl', 'thumbnailUrl', 'repImgUrl', 'images'], UK = ['goodsLinkUrl', 'productUrl', 'landingUrl', 'link', 'url', 'webUrl', 'href']
function fromJson(doc, base) {
  const out = []; let left = 60000
  const pick = (o, K) => { for (const k of K) if (o[k] != null && o[k] !== '') return o[k] }
  const pr = (v) => { if (v && typeof v === 'object') v = pick(v, PK) ?? v.amount ?? v.value; const n = typeof v === 'number' ? v : typeof v === 'string' && /^[\d,.\s원₩]+$/.test(v) ? num(v) : null; return n >= 500 && n < 3e7 ? n : null }
  const im = (v) => { if (Array.isArray(v)) v = v[0]; if (v && typeof v === 'object') v = pick(v, ['url', 'imageUrl', 'src', 'path']); return typeof v === 'string' && /\.(jpe?g|png|webp|avif)|\/image|img/i.test(v) ? abs(v, base) : '' }
  const go = (x, d) => { if (!x || typeof x !== 'object' || d > 14 || left-- < 0) return; if (!Array.isArray(x)) { const n = pick(x, NK), p = pr(pick(x, PK)), i = im(pick(x, IK)); if (typeof n === 'string' && n.length > 2 && n.length < 140 && p && i) { const u = pick(x, UK); out.push({ name: n, price: p, img: i, url: typeof u === 'string' ? abs(u, base) : '', brand: typeof x.brandName === 'string' ? x.brandName : '' }) } } for (const v of Object.values(x)) go(v, d + 1) }
  for (const s of doc.querySelectorAll('script#__NEXT_DATA__,script[type="application/json"]')) try { go(JSON.parse(s.textContent), 0) } catch { /* 다른 형식 */ }
  return out
}
const bestSrc = (i) => i?.getAttribute('data-original') || i?.getAttribute('data-src') || i?.getAttribute('data-lazy') || i?.getAttribute('ec-data-src') || (i?.getAttribute('src')?.startsWith('data:') ? '' : i?.getAttribute('src')) || (i?.getAttribute('srcset') || '').split(',')[0].trim().split(' ')[0]
const big = (u) => u.replace(/([?&])(width|w|RS|sw)=\d+/i, '$1$2=900').replace(/thumbnails\/images/, 'images').replace(/\?w=\d+$/, '')
const junk = /no_?-?image|no_?img|logo|icon|sprite|banner|blank|spacer|loading|badge|chip|swatch|profile|review|btn_|\.svg|\.gif/i
/** 한 상품 칸의 글에서 가격 후보. 배송비·적립·쿠폰·상품 번호는 뺌 */
const prices = (t) => {
  t = t.replace(/(?:배송비?|적립|쿠폰|포인트|리뷰|후기|찜|무료)[^\d]{0,8}[\d,]+\s*원?/g, ' ').replace(/[\d,]+\s*원?\s*(?:이상|적립|할인|쿠폰|배송)|[\d,]+\s*\+|\([\d,]+\)|[\d,]+\s*(?:개|명|건|p|P|점)/g, ' ')
  const g = [...t.matchAll(/(?<![\w-])(\d{1,3}(?:,\d{3})+)|(?<![\w,-])(\d{4,7})\s*원|₩\s*(\d{4,7})/g)].map((m) => num(m[1] ?? m[2] ?? m[3])).filter((n) => n >= 900 && n < 2e7).slice(0, 4), mx = Math.max(...g); return g.filter((n) => n >= mx * 0.12)
}

export function parsePage(html, url) {
  const doc = typeof html === 'string' ? new DOMParser().parseFromString(html, 'text/html') : html, og = (p) => doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.getAttribute('content')?.trim() ?? ''
  const title = txt(doc.querySelector('title')); if (/access denied|attention required|just a moment|403 forbidden|robot|captcha/i.test(title) || (html.length < 900 && /denied|forbidden|blocked/i.test(html))) return { blocked: true, items: [] }
  const ld = []; for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) try { const w = (x) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(w); ld.push(x); w(x['@graph']); w(x.itemListElement); if (x.item && typeof x.item === 'object') w(x.item) }; w(JSON.parse(s.textContent)) } catch { /* 깨진 정보 */ }
  const is = (x, t) => [].concat(x['@type'] ?? []).some((k) => k === t), prod = ld.find((x) => is(x, 'Product') || is(x, 'ProductGroup')), crumb = ld.filter((x) => is(x, 'ListItem') && typeof x.name === 'string').map((x) => x.name).slice(-4, 99).join(' > ')
  for (const s of doc.querySelectorAll('script,style,noscript,svg')) s.remove()
  const brandOf = () => { const b = prod?.brand; return (typeof b === 'string' ? b : b?.name) || og('product:brand') || og('og:site_name') || host(url) }
  const looks = !!prod || og('og:type') === 'product' || !!og('product:price:amount') || /product|goods|item|prd/i.test(url.replace(/^https?:\/\/[^/]+/, '')) && !/categor|list|search|brand|main|ranking/i.test(url)
  const list = looks && (prod || og('product:price:amount')) ? [] : listing(doc, url)
  if (looks && list.length < 12) {
    let name = (prod?.name || og('og:title') || title).replace(/\s*[|–]\s*[^|–]*$/, '').replace(/\s*-\s*사이즈.*$/, '').trim()
    const body = doc.body, T = txt(body).slice(0, 60000), offers = [].concat(prod?.offers ?? prod?.hasVariant?.map?.((v) => v.offers) ?? []).flat().map((x) => num(x?.price ?? x?.lowPrice)).filter(Boolean)
    const now = num(og('product:sale_price:amount')) || (offers.length ? Math.min(...offers) : 0) || num(og('product:price:amount')) || wonIn([...doc.querySelectorAll('[class*=price i],[class*=Price],[id*=price i],[data-testid*=price i]')].slice(0, 12).map(txt).join(' ')) || wonIn(T.slice(0, 20000)) || null
    const imgs = []; const put = (u) => { u = abs(u, url); if (u && !junk.test(u)) { u = big(u); if (!imgs.includes(u)) imgs.push(u) } }
    put(og('og:image')); for (const i of [].concat(prod?.image ?? [])) put(typeof i === 'string' ? i : i?.url)
    const key = (imgs[0]?.match(/\d{5,}/g) ?? []).sort((a, b) => b.length - a.length)[0]; for (const i of doc.images) { if (imgs.length > 11) break; const s = bestSrc(i); if (s && key && s.includes(key)) put(s) }
    if (imgs.length < 3) for (const i of doc.querySelectorAll('[class*=thumb] img,[class*=swiper] img,[class*=detail] img,[class*=product] img')) { if (imgs.length > 7) break; put(bestSrc(i)) }
    const slot = classify(name, (prod?.category ?? '') + ' ' + crumb) ?? classify(T.slice(0, 200)) ?? 'top', tb = sizeTables(doc).map((r) => normRows(r, slot)).sort((a, b) => a.body - b.body || Math.max(...b.rows.map((r) => Object.keys(r.v).length)) - Math.max(...a.rows.map((r) => Object.keys(r.v).length)))
    let sz = tb[0]; if (!sz) { const r = sizeText(T); if (r.length) sz = normRows(r, slot) } if (!sz) for (const m of T.matchAll(/총\s*장|총\s*기장|총\s*길이|허리\s*(?:단면|둘레)|어깨\s*(?:너비|단면)/g)) { const r = sizePaste(T.slice(Math.max(0, m.index - 160), m.index + 900), slot, true); if (r) { sz = r; break } }
    const mt = materials([typeof prod?.material === 'string' ? prod.material : '', prod?.description ?? '', T].join(' ')), f = facts(doc, (prod?.description ?? '') + ' ' + T, name)
    const mv = T.match(/모델[^.]{0,40}?(\d{3})\s*cm[^.]{0,30}?(\d{2})\s*kg[^.]{0,40}?(XS|S|M|L|XL|FREE|\d{2,3})/i)
    return { type: 'product', items: [{ name: name.slice(0, 90) || '이름 없는 상품', brand: brandOf(), price: now, url, imgs, slot, sizes: sz?.rows ?? [], bodyChart: !!sz?.body, material: mt, ...f, model: mv ? `모델 ${mv[1]}cm ${mv[2]}kg, ${mv[3]} 착용` : '', full: true, words: (name + ' ' + (typeof prod?.category === 'string' ? prod.category : '') + ' ' + crumb).slice(0, 300) }] }
  }
  const its = list.length >= 2 ? list : listing(doc, url)
  return { type: 'list', items: its, skipped: its.skipped ?? 0 }
}
const wonIn = (t) => { const m = t.match(/(\d{1,3}(?:,\d{3})+)\s*원|₩\s*(\d{1,3}(?:,\d{3})+)/); return m ? num(m[1] ?? m[2]) : null }
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\.|^m\.|^store\./, '') } catch { return '' } }

function listing(doc, url) {
  const seen = new Map(), brand = doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || host(url); let skip = 0
  const put = (o) => { const slot = classify(o.name); if (!slot) { skip++; return } const k = (o.url || o.img).replace(/[?#].*$/, '') + (o.url.match(/(?:goodsNo|product_no|branduid|goods_no|idx|no|id)=\w+/i)?.[0] ?? ''); if (seen.has(k)) return; seen.set(k, { name: o.name.slice(0, 90), brand: o.brand || brand, price: o.price, url: o.url || url, imgs: o.img ? [big(o.img)] : [], slot, sizes: [], material: [], thick: null, season: [], full: false, words: o.name }) }
  for (const a of doc.querySelectorAll('a[href],[data-href]')) {
    const all = [...a.querySelectorAll('img')], im = all.find((i) => { const s = bestSrc(i); return s && !junk.test(s) }) ?? all.find((i) => /no_?-?image/i.test(bestSrc(i) ?? '')); if (!im) continue
    const href = a.getAttribute('href') || '', u = /^javascript|^#/.test(href) ? '' : abs(href, url); let card = a, p = prices(a.textContent + ' ' + (a.getAttribute('aria-label') ?? ''))
    for (let i = 0; i < 5 && !p.length && card.parentElement; i++) { card = card.parentElement; if (new Set([...card.querySelectorAll('a[href]')].filter((x) => x.querySelector('img')).map((x) => x.getAttribute('href').split('?')[0])).size > 1) break; p = prices(card.textContent) }
    if (!p.length) continue
    const lab = (a.getAttribute('aria-label') || '').split(',')[0].trim(), alt = (im.getAttribute('alt') || '').trim(), lines = [...card.querySelectorAll('*')].filter((e) => !e.children.length).map(txt).filter((t) => t.length > 3 && t.length < 90 && !/^[\d,.%\s원₩+()-]+$/.test(t) && !/^(무료배송|품절|쿠폰|단독|신상|NEW|BEST|SALE|좋아요|리뷰)/i.test(t))
    const cand = [lab, alt, ...lines].filter((t) => t && t.length > 2), name = cand.find((t) => classify(t)) ?? cand[0]; if (!name) continue
    if (/^[^\s]{1,6}\/[^\s]{1,8}$/.test(name)) continue // '재킷/베스트' 같은 분류 이름
    put({ name, price: Math.min(...p), img: junk.test(bestSrc(im)) ? '' : abs(bestSrc(im), url), url: u })
  }
  if (seen.size < 4) for (const o of fromJson_(doc, url)) put(o)
  const r = [...seen.values()].slice(0, 80); r.skipped = skip; return r
}
let fromJson_ = () => []
/** 스크립트를 지우기 전에 안에 든 상품 자료를 챙겨 둠 */
export function parse(html, url) { const d = new DOMParser().parseFromString(html, 'text/html'), j = fromJson(d, url); fromJson_ = () => j; return parsePage(html, url) }
