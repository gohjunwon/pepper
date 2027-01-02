import { GROUPS, SLOT, classify, host, normRows, parse, sizeText, sizePaste } from './parse.js'
import { MOOD, TPO, advise, bodyOf, colorName, combos, fit, itemTemp, runs, standard, usual, vsMine, won, wornTemp } from './judge.js'
import { CITY, bookmarklet, getPhoto, photo, readUrl, unclip, weather } from './net.js'
import * as db from './db.js'
import { FIT } from './engine/fit.js'
import * as real from './real.js'

const $ = (s, r = document) => r.querySelector(s), esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const S = { me: { sex: 'm', h: '', w: '', fit: 'regular', cold: 'mid', tone: '' }, items: [], on: {}, size: {}, adj: {}, lock: [], want: { temp: null, mood: 'all', tpo: 'any', budget: 0 }, city: '', wx: null, back: '#dbe8f6', bgv: 2, tuck: false, looks: [], keep: true, sel: null, fold: {}, person: null, info: {}, busy: '', recs: [], tip: true, tune: { ...FIT, light: true }, src: '', who: '', real: [] }
const url = new Map() // 화면에 쓰는 임시 주소
let photoBlob = null, shown = null, origin = null

// ── 작업 스레드 ──
// 코어와 메모리가 넉넉한 기기에서는 둘로 나눔: W는 사진 읽기와 입히기, V는 옷 오려내기와 입체. 작은 기기에서는 W 하나가 모두 맡음
const SMALL = (navigator.deviceMemory ?? 8) < 4 || (navigator.hardwareConcurrency || 1) < 4, LINK = navigator.connection
/** 쓰기 전에 미리 받아 두어도 되는 연결인지 */
const roomy = () => navigator.onLine && !LINK?.saveData && LINK?.type !== 'cellular' && !/2g|3g/.test(LINK?.effectiveType ?? '') && (!SMALL || LINK?.type === 'wifi')
const waits = new Map(), GPU = 'ibeobom-gpu', GV = '1.31.1a', mark = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch { return null } }; let seq = 0, got = new Set(), running = 0
function hire(main) {
  const w = new Worker('./engine/worker.js', { type: 'module' })
  w.onmessage = ({ data: d }) => { if (d.id) { const q = waits.get(d.id); if (!q) return; waits.delete(d.id); if (q[2] === V) running--; d.err ? q[1](new Error(d.err)) : q[0](d.ok) } else if (d.load) loading(d.load); else if (d.gpu === 'no') mark(GPU, null); else if (d.ready) { if (!main) return; S.ready = true; rest(); if (V !== W) V.postMessage({ start: 1 }); if (/내려받는/.test(S.busy)) busy('준비하는 중') } else if (d.error) { if (!main) return alone(); S.dead = d.error; toast(d.error) } }
  w.onerror = () => { if (!main) return alone(); S.dead = '이 브라우저에서는 입혀 보기 도구를 실행할 수 없습니다. 크롬이나 엣지 최신 버전에서 열어 주세요.'; toast(S.dead) }
  return w
}
/** 둘째 작업 스레드를 켤 수 없으면 맡긴 일을 모두 W가 이어서 함 */
function alone() { if (V === W) return; const old = V; V = W; TWO = false; for (const [id, q] of waits) if (q[2] === old) { q[2] = W; W.postMessage({ id, op: q[3], args: q[4] }) } old.terminate() }
const W = hire(true); let V = SMALL ? W : hire(false), TWO = V !== W
if (TWO) { const c = new MessageChannel(); W.postMessage({ port: c.port1 }, [c.port1]); V.postMessage({ port: c.port2 }, [c.port2]) }
if (!SMALL && mark(GPU) === GV) V.postMessage({ gpu: 1 })
W.postMessage({ start: 1 }); if (TWO) self.caches?.has('ibeobom-models-v1').then((y) => y && V.postMessage({ start: 1 })).catch(() => {}) // 처음 여는 날은 W가 도구를 다 받은 뒤에 V를 켜서 같은 파일을 두 번 받지 않음
const SIDE = new Set(['garment', 'face', 'rig', 'stock', 'probe', 'recolor', 'plain'])
const ask = (w, op, args) => new Promise((a, b) => { waits.set(++seq, [a, b, w, op, args]); if (w === V) running++; w.postMessage({ id: seq, op, args }) })
const call = (op, args) => { if (op === 'drop' && TWO) ask(V, op, args); return ask(SIDE.has(op) ? V : W, op, args) }

let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), Math.max(2600, m.length * 85)) }
function busy(m) { S.busy = m; const b = $('.busy'); if (b) { b.hidden = !m; b.textContent = busyText() } }
/** 내려받는 정도를 안내 문구에 붙임 */
function loading({ name, got, all }) { S.pct = got < all ? Math.floor(got / all * 100) : null; S.pctOf = name; if (S.busy) busy(S.busy) }
function busyText() { const p = S.pct == null ? '' : ` ${S.pct}%`; return S.pctOf === 'cutout.onnx' && p ? `옷을 오려 내는 도구를 내려받는 중(처음 한 번, 43MB)${p}` : /내려받는/.test(S.busy) ? S.busy + p : S.busy }
let st; const save = () => { clearTimeout(st); st = setTimeout(() => { const { me, on, size, adj, lock, want, city, back, bgv, tuck, keep, tune, src, who, real } = S; db.set('state', { me, on, size, adj, lock, want, city, back, bgv, tuck, keep, tune, src, who, real }); db.set('items', S.items.map(({ busy: _, err: __, ...i }) => i)) }, 300) }
const it = (id) => S.items.find((i) => i.id === id), worn = () => Object.values(S.on).map(it).filter(Boolean), body = () => bodyOf(S.me)
const fits = (i) => { const f = fit(i, S.me, body()); i.fitScore = f.best ? f.best.score : null; return f }
const rowOf = (i) => { const f = fits(i); return f.rows.find((r) => r.label === S.size[i.id]) ?? f.best }
const thumb = (i, w = 240) => (url.get('cut' + i.id) ?? (i.imgs[i.pick ?? 0] ? photo(url.get('up' + i.id) ?? i.imgs[i.pick ?? 0], w) : ''))
const img = (i, w, c = '') => { const s = thumb(i, w); return s ? `<img src="${esc(s)}" alt="" loading="lazy" ${s.startsWith('https') ? 'crossorigin="anonymous" referrerpolicy="no-referrer"' : ''} class="${c} ${url.has('cut' + i.id) ? 'cut' : ''}">` : `<span class="ph"></span>` }

// ── 옷 담기 ──
const KEY = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'
function addItems(list, quiet) {
  let n = 0, first = null, again = 0
  for (const x of list) {
    const same = S.items.find((i) => (x.url && i.url === x.url && x.full && i.url !== '' && !/^https:\/\/shop\.invalid/.test(x.url)) || (i.name === x.name && i.price === x.price && i.imgs[0] === x.imgs[0]))
    if (same) { if (x.full) { const { imgs, ...q } = x; for (const k in q) if (q[k] == null || (Array.isArray(q[k]) && !q[k].length) || k === 'slot') delete q[k]; Object.assign(same, q); if (!same.imgs.length || !same.full) same.imgs = [...new Set([...same.imgs, ...imgs])].slice(0, 12) } first ??= same; again++; continue }
    const i = { ...x, id: 'i' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now() }; S.items.unshift(i); first ??= i
  }
  const g = GROUPS.find(([, s]) => first && s.includes(first.slot)); if (g) S.fold[g[0]] = false
  if (!quiet) { const c = {}; for (const x of list) c[SLOT[x.slot]] = (c[SLOT[x.slot]] ?? 0) + 1; toast(again === list.length ? '이미 담은 옷이라 정보를 새로 고쳤습니다.' : list.length === 1 ? `${SLOT[list[0].slot]}에 담았습니다.` : `${list.length}개를 나눠 담았습니다: ${Object.entries(c).map(([k, v]) => `${k} ${v}`).join(', ')}`) }
  save(); side(); recs(); return first
}
async function addUrl(t) {
  const m = String(t).match(/https?:\/\/[^\s"'<>]+/i) ?? (/^[\w-]+(\.[\w-]+)+\/?\S*$/.test(String(t).trim()) ? ['https://' + String(t).trim()] : null)
  if (!m) return toast('쇼핑몰 주소(https://…)를 붙여넣어 주세요.')
  const u = m[0]; S.fail = null; S.loading = u; side()
  try { const p = await readUrl(u); S.loading = null; $('#url') && ($('#url').value = ''); taken(p) } catch (e) { S.loading = null; S.fail = { u, m: e.message, code: e.code ?? 'empty' }; side() }
}
/** 읽은 옷을 목록에 넣고, 한 벌이면 바로 입힘 */
function taken(p) { const f = addItems(p.items); S.fail = null; if (p.type === 'product' && f) { S.sel = f.id; if (S.person) wear(f.id) } side() }
/** 쇼핑몰 화면을 복사해 붙여넣거나 끌어온 것. 내 브라우저에 이미 보이는 내용이라 어느 쇼핑몰이든 됨 */
function takeHtml(h, t = '') {
  const u = S.fail?.u ?? (t.length < 400 ? t.match(/https?:\/\/\S+/)?.[0] : null) ?? 'https://shop.invalid/', p = parse(h, u, true); if (p.items.length) { taken(p); return true }
  dialog(`<h2>옷을 찾지 못했습니다</h2><p>복사한 내용에 상품 사진이나 이름이 없었습니다. 상품 화면의 빈 곳을 한 번 누른 뒤 <b>${KEY}+A</b>, <b>${KEY}+C</b>를 다시 눌러 주세요.</p><p class="small mute">복사를 막아 둔 쇼핑몰이면 상품 사진을 마우스로 끌어 이 화면에 놓거나, <b>사진으로 담기</b>를 쓰세요.</p><button class="btn line w" data-a="manual" style="margin-top:14px">사진으로 담기</button>`); return false
}
async function detail(i, again) { // 목록에서 담은 옷은 고를 때 상품 페이지를 읽어 실측과 소재를 채움
  if ((i.full || i.tried) && !again || !/^https?:/.test(i.url) || i.sample) return
  i.more = true; side(); try { const p = await readUrl(i.url); i.tried = true; if (p.type === 'product') { const x = p.items[0]; if (again && !x.sizes.length) toast(`주소만으로는 실측표가 보이지 않습니다. 상품 화면에서 ${KEY}+A, ${KEY}+C를 누르고 여기서 ${KEY}+V를 누르면 읽습니다.`); Object.assign(i, { sizes: x.sizes.length ? x.sizes : i.sizes, bodyChart: x.bodyChart, material: x.material, thick: x.thick, thickBy: x.thickBy, season: x.season, stretch: x.stretch, model: x.model, words: x.words, full: true, imgs: [...new Set([...i.imgs, ...x.imgs])].slice(0, 12), price: x.price ?? i.price }); if (S.on[i.slot] === i.id) draw() } } catch (e) { i.miss = (i.miss ?? 0) + 1; i.tried = e.code === 'blocked' || i.miss > 2; if (again) toast(e.message) } // 잠깐 끊긴 것이면 다음에 다시 읽음. 그동안은 표준 치수로 계속
  i.more = false; save(); side(); recs()
}

/** 사진에서 옷을 오려 냄. 여러 장이면 가장 알맞은 장을 고름 */
const prepping = new Map()
function prep(i, still) { // still: 쉬는 동안 미리 하는 것이라 화면에 표시하지 않음
  if (got.has(i.id)) return Promise.resolve(true); if (prepping.has(i.id)) return prepping.get(i.id)
  const p = (async () => {
    if (!i.imgs.length && !i.up) await detail(i)
    if (!still) { i.busy = true; side() } const src = (k) => url.get('up' + i.id) ?? i.imgs[k], slot = i.slot; let best = null, blobs = {}
    const test = async (k) => { try { const b = await getPhoto(src(k)); blobs[k] = b; const r = await call('garment', { id: i.id, blob: b, slot, name: i.name }); if (r.ok && (!best || r.score > best.r.score + 0.02)) best = { k, r } ; return r } catch (e) { i.why = e.message; return null } }
    if (slot === 'acc') { i.busy = false; return false }
    if (i.pick != null) await test(i.pick); else { const N = Math.min(3, i.imgs.length || 1); for (let k = 0; k < N; k++) { const r = await test(k); if (r?.ok && r.score > 0.5) break } }
    if (!best) { i.busy = false; i.err = i.why || '사진에서 옷을 찾지 못했습니다. 옷만 나온 다른 사진을 골라 주세요.'; side(); return false }
    if (i.pick == null && Object.keys(blobs).length > 1) await call('garment', { id: i.id, blob: blobs[best.k], slot, name: i.name })
    i.pick ??= best.k; i.sideOn = best.r.sideOn; if (best.r.arm) i.arm = best.r.arm; i.shape = { worn: best.r.worn, sig: best.r.sig, ratio: best.r.ratio }; i.colors = best.r.colors; i.cut = best.r.cut; i.busy = false; i.err = ''; got.add(i.id); setCut(i.id, best.r.thumb); db.set('cut' + i.id, best.r.thumb); save(); side(); return true
  })().finally(() => prepping.delete(i.id)); prepping.set(i.id, p); return p
}
/** 상품 사진들 가운데 뒤에서 찍은 사진을 찾아 등판으로 씀. 없으면 앞모습으로 짐작 */
/** 펼쳐 찍은 두 사진 비교: 윤곽과 바탕색은 같은데 목둘레나 가슴 그림이 다르면 뒷면. 같은 사진을 한 번 더 올린 것은 뺌 */
function isBack(a, b, lab) {
  const N = 24, A = a.sig, B = b.sig, e = b.colors?.[0]?.lab; if (!A || !B || Math.abs(b.ratio / a.ratio - 1) > 0.08 || (lab && e && Math.hypot(lab[0] - e[0], lab[1] - e[1], lab[2] - e[2]) > 12)) return false
  const at = (S, x, y, m) => (y * N + (m ? N - 1 - x : x)) * 4; let on = 0, any = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = A[at(A, x, y) + 3] > 127, q = B[at(B, x, y) + 3] > 127; if (p && q) on++; if (p || q) any++ } if (on < any * 0.9) return false
  const diff = (m, y0, y1) => { let s = 0, c = 0; for (let y = y0; y < y1; y++) for (let x = 7; x < 17; x++) { const i = at(A, x, y), j = at(B, x, y, m); if (A[i + 3] < 200 || B[j + 3] < 200) continue; c++; s += (Math.abs(A[i] - B[j]) + Math.abs(A[i + 1] - B[j + 1]) + Math.abs(A[i + 2] - B[j + 2])) / 765 } return c ? s / c : 0 }
  return diff(true, 0, 24) > 0.02 && Math.max(diff(false, 0, 6), diff(false, 6, 16)) > 0.035
}
const BACKABLE = ['top', 'outer', 'dress', 'bottom', 'skirt'], backs = new Map()
function seekBack(i) {
  if (!BACKABLE.includes(i.slot) || i.noBack || backs.get(i.id) === 'ok') return Promise.resolve(); if (backs.has(i.id)) return backs.get(i.id)
  const p = (async () => {
    const set = async (b) => { const r = await call('garment', { id: i.id + ':b', blob: b, slot: i.slot, name: i.name, back: true }); return r.ok ? r : null }, mine = url.get('back' + i.id)
    if (mine) { if (await set(await (await fetch(mine)).blob())) { backs.set(i.id, 'ok'); return } toast('뒷면 사진에서 옷을 찾지 못했습니다. 뒤집어 놓고 찍은 다른 사진을 골라 주세요.') }
    if (i.up || i.imgs.length < 2) return; const named = (u) => /(^|[^a-z])(back|rear|behind)([^a-z]|$)|뒷|뒤태|후면/i.test(decodeURIComponent(String(u).split('/').pop())), L = i.imgs.map((u, k) => k).filter((k) => k !== i.pick).sort((a, b) => named(i.imgs[b]) - named(i.imgs[a]))
    if (i.backPick != null) { const r = await set(await getPhoto(i.imgs[i.backPick])).catch(() => null); if (r) { backs.set(i.id, 'ok'); return } }
    if (i.backPick === null) return; for (const k of L.slice(0, 7)) { try { const b = await getPhoto(i.imgs[k]), f = await call('face', { blob: b }); if (f.view === 'front' || f.view === 'side') continue
      const r = await set(b); if (!r || r.sideOn) continue; if (f.view === 'flat' && !named(i.imgs[k]) && !(i.shape && !i.shape.worn && isBack(i.shape, r, i.colors?.[0]?.lab))) continue
      i.backPick = k; backs.set(i.id, 'ok'); save(); return } catch { /* 이 사진은 건너뜀 */ } }
    i.backPick = null; save(); await call('drop', { id: i.id + ':b' })
  })().catch((e) => console.error(e)).finally(() => { if (backs.get(i.id) !== 'ok') backs.delete(i.id) }); backs.set(i.id, p); return p
}
function forgetUrl(id) { backs.delete(id); for (const k of ['cut' + id, 'up' + id, 'back' + id]) { const u = url.get(k); if (u) URL.revokeObjectURL(u); url.delete(k) } }
function setCut(id, b) { const o = url.get('cut' + id); if (o) URL.revokeObjectURL(o); if (b) url.set('cut' + id, URL.createObjectURL(b)); else url.delete('cut' + id) }

function wear(id, only) {
  const i = it(id); if (!i) return
  if (i.slot === 'dress') { delete S.on.top; delete S.on.bottom; delete S.on.skirt } else if (['top', 'bottom', 'skirt'].includes(i.slot)) delete S.on.dress
  if (i.slot === 'bottom') delete S.on.skirt; if (i.slot === 'skirt') delete S.on.bottom
  S.on[i.slot] = id; if (!only) { save(); foot(); draw(); detail(i) }
}
const off = (id) => { for (const k in S.on) if (S.on[k] === id) delete S.on[k]; save(); foot(); side(); recsMark(); draw() }

let dn = 0
async function draw() {
  poseOff(); bookOff(); if (!S.person && !S.quick) return; RV = null; mood(''); const my = ++dn, rl = readyLook(); if (rl) { busy('코디 사진을 부르는 중'); const ok = await realDraw(my, rl); if (my !== dn) return; if (ok) { busy(''); recs(true); foot(); rest(); return } }
  if (!S.person) return busy('몸을 재는 도구를 준비하는 중(처음 한 번)')
  const L = worn().filter((i) => i.slot !== 'acc'); clearTimeout(idle)
  busy(L.some((i) => !got.has(i.id)) ? '옷을 오려 내는 중' : '입히는 중'); let ok = []
  for (const [k, i] of L.entries()) { if (await prep(i)) ok.push(i); else if (my === dn && i.err) toast(`${i.name}: ${i.err}`); if (my !== dn) return; if (TWO && ok.length && L.slice(k + 1).some((x) => !got.has(x.id))) render(ok.slice(), {}, my).then((r) => r && my === dn && S.busy && put(r)).catch(() => {}) } // 여러 벌이면 준비된 옷부터 하나씩 보여 줌
  ok = ok.filter((i) => Object.values(S.on).includes(i.id)); busy('입히는 중')
  try { const r = await render(ok, {}, my); if (my !== dn) return; if (!r) throw new Error('empty'); put(r); if (r.info.fit) console.info('[입어봄] 예전 계산 대비 폭(cm)\n' + fitRows().map((q) => `${q.부위}: ${q.예전} → ${q.지금} (${q.px}px, ${q.pct}%)`).join('\n')) } catch (e) { console.error(e); if (my === dn) toast('입히지 못했습니다. 다른 사진으로 해 보세요.') }
  if (my === dn) { busy(''); recs(true); foot(); rest() }
}
/** 그린 그림을 화면에 놓음 */
function put(r) { const u = URL.createObjectURL(r.blob); if (shown && shown !== origin) URL.revokeObjectURL(shown); shown = u; if (r.info) S.info = r.info; S.blob = r.blob; $('.frame>img').src = u; if (TU) TU.on = false; tape() }

// ── 쉬는 동안 미리 준비 ── 입은 모습의 입체와 다음에 고를 만한 옷을 미리 만들어 두어, 눌렀을 때 바로 나오게 함
let idle = 0, RG = null // RG: 마지막으로 만든 입체 { key, p }
const rigKey = (L) => JSON.stringify([S.person?.pv, L.map((i) => [pack(i), backs.get(i.id) === 'ok']), body(), optOf()])
function rigOf(L, ahead) { // 같은 차림이면 만들어 둔 것을 그대로 씀
  const key = rigKey(L); if (RG?.key === key) { if (!ahead) V.postMessage({ urge: 1 }); return RG.p }
  const o = (RG = { key }); o.p = call('rig', { items: L.map((i) => pack(i)), body: body(), opt: optOf(), pv: S.person.pv, ahead }); o.p.then((r) => { o.done = true; if (!r && RG === o) RG = null }, () => { if (RG === o) RG = null }); return o.p
}
const calm = () => !S.busy && !PO && !running && !document.hidden
function rest(ms = 900) { clearTimeout(idle); idle = setTimeout(quiet, ms) }
async function quiet() {
  if (!S.ready || (!S.person && !S.items.length)) return; if (!calm()) return rest(1500); const my = dn, L = worn().filter((i) => got.has(i.id)), stop = () => my !== dn || !calm()
  try {
    if (S.items.length && !S.stocked && roomy()) { S.stocked = true; await call('stock'); if (stop()) return } // 오려내기 도구 미리 켜기
    if (!TWO || !S.person) return; import('./pose.js').catch(() => {})
    if (mark(GPU) !== GV && !S.probed && navigator.gpu && roomy() && !(+(mark(GPU + '-try') ?? '').split(' ')[1] > 1 && (mark(GPU + '-try') ?? '').startsWith(GV)) && got.size) { // 그래픽카드가 같은 결과를 더 빨리 내는지 한 번 확인. 확인하다가 창이 멈춘 적이 있으면 다시 하지 않음
      const t = (mark(GPU + '-try') ?? '').split(' '), n = t[0] === GV ? +t[1] || 0 : 0; mark(GPU + '-try', `${GV} ${n + 1}`); const r = await call('probe').catch(() => false); mark(GPU + '-try', r === false ? `${GV} 9` : null); if (r !== null) S.probed = true; if (r) mark(GPU, GV); if (stop()) return }
    if (L.length && roomy()) { for (const i of L) { await seekBack(i); if (stop()) return } const k = rigKey(L); if (RG?.key !== k) { const r = await rigOf(L, true); if (my !== dn) return; if (!r) return rest(2500) } if (stop()) return }
    const want = [...new Set([...S.items.slice(0, 4), ...(S.recs ?? []).slice(0, 3).flatMap((c) => c.set ?? [])])].filter((i) => i?.id && i.slot !== 'acc' && !got.has(i.id) && !i.err && (i.imgs?.length || i.up)).slice(0, 8)
    if (roomy()) for (const i of want) { await prep(i, true); if (stop()) return }
  } catch (e) { console.warn(e) }
}
const pack = (i, label) => { const f = fits(i), r = f.rows.find((x) => x.label === (label ?? S.size[i.id])) ?? f.best, v = { ...(r?.v ?? {}) }; for (const k in v) if (Array.isArray(v[k])) v[k] = (v[k][0] + v[k][1]) / 2; return { id: i.id, slot: i.slot, name: i.name, sz: v, adj: S.adj[i.id] } }
const optOf = (t = S.tune) => ({ backdrop: S.back || null, tuck: S.tuck, fit: t, light: t.light, model: S.src === 'model' })
const render = (L, labels = {}, live = 0, t) => call('wear', { live, items: L.map((i) => pack(i, labels[i.id])), body: body(), opt: optOf(t) })

// ── 핏 조절 ── 사진 속 실제 핏에 맞춰 폭과 입체감을 바꿔 보는 판
let TU = null // 열려 있으면 { key, old } 예전 계산으로 그린 사진
const TOG = [['proj', '폭 줄이기'], ['base', '몸 두께 기준'], ['sep', '팔·다리 그림자'], ['cyl', '옆면 명암·허리선'], ['light', '조명 맞춤']]
const SLD = [['ratio', '투영 계수', 0.54, 0.8, 0.01, 'proj', (v) => v.toFixed(2)], ['sepK', '분리 그림자', 0, 0.6, 0.02, 'sep', (v) => Math.round(v * 100) + '%'], ['cylK', '원통 명암', 0, 0.36, 0.01, 'cyl', (v) => Math.round(v * 100) + '%'], ['slim', '전체 두께', -0.15, 0.1, 0.01, '', (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + '%']]
const PARTN = { outer: '겉옷', top: '상의', hip: '엉덩이', thigh: '허벅지', hem: '밑단' }
/** 부위별로 예전 계산보다 얼마나 좁아졌는지 */
function fitRows() { const f = S.info.fit ?? {}, px = S.person?.px ?? 0; return Object.keys(PARTN).filter((k) => f[k]).map((k) => { const { now, old } = f[k]; return { 부위: PARTN[k], 예전: old, 지금: now, px: Math.round((now - old) * px), pct: Math.round((now / old - 1) * 100) } }) }
const cutList = () => fitRows().map((r) => `<li><span class="mute">${r.부위}</span> <span class="n">${r.예전} → <b>${r.지금}cm</b></span> <span class="n mute">${r.px > 0 ? '+' : ''}${r.px}px<span class="pct"> ${r.pct > 0 ? '+' : ''}${r.pct}%</span></span></li>`).join('') || '<li class="mute">옷을 입히면 줄어든 폭이 여기에 나옵니다.</li>'
function tuneHtml() {
  const t = S.tune
  return `<div class="tune"><div class="row between"><b>핏 조절</b><button class="btn s" data-a="tuneX">닫기</button></div>
  <div class="row chips">${TOG.map(([k, n]) => `<button class="chip" data-a="tog" data-v="${k}" ${press(t[k])}>${n}</button>`).join('')}</div>
  <div class="cols"><div class="adj">${SLD.map(([k, n, lo, hi, st, need, f]) => `<span>${n}</span><input type="range" min="${lo}" max="${hi}" step="${st}" value="${t[k]}" data-tune="${k}" ${need && !t[need] ? 'disabled' : ''} aria-label="${n}"><output class="n">${f(+t[k])}</output>`).join('')}</div><ul class="cut">${cutList()}</ul></div>
  <div class="row wrap"><button class="btn line s" data-a="older">예전 모습 보기</button>${S.ref ? '<button class="btn line s" data-a="refX">거울 사진 빼기</button>' : '<label class="btn line s">거울 사진 옆에 놓기<input type="file" accept="image/*,.heic,.heif" data-f="ref"></label>'}<button class="btn line s" data-a="tune0">기본값</button></div></div>`
}
async function older(b) { // 네 가지 계산을 모두 끈 모습과 번갈아 보기
  const im = $('.frame>img'); if (!TU || !S.person || S.busy) return; if (TU.on) { TU.on = false; im.src = shown; b.textContent = '예전 모습 보기'; return }
  const L = worn().filter((i) => got.has(i.id)), key = JSON.stringify([L.map((i) => pack(i)), S.back, S.tuck, body()]), my = dn
  if (TU.key !== key) { busy('예전 계산으로 그리는 중'); try { const r = await render(L, {}, 0, { ...S.tune, proj: false, base: false, sep: false, cyl: false, slim: 0, light: false }); if (my !== dn || !TU) return; if (TU.old) URL.revokeObjectURL(TU.old); TU.old = URL.createObjectURL(r.blob); TU.key = key } finally { if (my === dn) busy('') } }
  TU.on = true; im.src = TU.old; b.textContent = '지금 모습으로'
}

// ── 배경색 ──
const BG = [['#ffffff', '하양'], ['#121314', '검정'], ['#dbe8f6', '하늘'], ['#d5eee6', '민트'], ['#e3f0d2', '연두'], ['#fbf3cc', '레몬'], ['#fde5cf', '살구'], ['#fbdbe1', '분홍'], ['#e7dff6', '연보라'], ['#f0e7da', '베이지'], ['#dde2ea', '회청']]
const bgHtml = () => { const own = S.back && !BG.some(([c]) => c === S.back); return `<div class="bgs" role="group" aria-label="배경색"><span class="small mute">배경</span>${BG.map(([c, n]) => `<button class="sw" data-a="bg" data-v="${c}" style="--c:${c}" title="${n}" aria-label="${n}" ${press(S.back === c)}></button>`).join('')}<label class="sw any" style="--c:${own ? S.back : '#fff'}" title="원하는 색 고르기" data-on="${own}"><input type="color" data-bg value="${own ? S.back : '#cfe3f5'}" aria-label="원하는 색 고르기"></label><button class="chip" data-a="bg" data-v="" ${press(!S.back)}>원본</button></div>` }
/** 사진 양옆 빈자리도 고른 배경색으로 이어 보이게 */
function bgSide() { const e = $('.stage'); if (!e) return; const c = S.back; if (!c) return e.style.removeProperty('--bk'); const v = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), l = (v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11) / 255, t = Math.max(0, Math.min(1, (l - 0.9) / 0.1)), s = 1 - 0.75 * t * t * (3 - 2 * t), f = (q) => `rgb(${v.map((x) => Math.round(x * (1 - s * q))).join()})`; e.style.setProperty('--bk', `linear-gradient(${f(0.025)},${f(0.082)} 88%,${f(0.055)})`) }
let bgt; function setBg(c, wait = 0) { S.back = c; save(); bgSide(); for (const b of document.querySelectorAll('.bgs [data-a=bg]')) b.setAttribute('aria-pressed', b.dataset.v === c); const l = $('.bgs .any'); if (l) { const own = !!c && !BG.some(([q]) => q === c); l.dataset.on = own; if (own) l.style.setProperty('--c', c) } clearTimeout(bgt); if (RV && !S.busy) { bookOff(); putReal(RV.blob, RV.look, dn); return } if (!c || PO || !S.person || S.busy || !S.blob) { bgt = setTimeout(draw, wait); return } const my = dn; call('tint', { hex: c, live: my }).then((r) => { if (r && my === dn && S.back === c) put(r) }).catch(() => {}); bgt = setTimeout(draw, Math.max(wait, 260)) }

// ── 움직이는 포즈 ──
const POSE = [['weight', '짝다리'], ['waist', '허리에 손'], ['pocket', '주머니에 손'], ['collar', '옷깃 잡기'], ['behind', '뒷짐'], ['cross', '다리 교차'], ['walk', '걸어 나오기'], ['turn', '뒤돌아보기']]
let PO = null // 지금 열린 포즈 화면
function poseOff() { if (!PO) return; rest(); if (SMALL) RG = null; PO.seq++; PO.p.free(); PO.c.remove(); PO = null; document.body.classList.remove('posing'); $('.stage')?.classList.remove('posing'); foot() }
/** 입은 모습을 입체로 만듦. spin이면 돌려 보기로, 아니면 포즈를 차례로 */
async function poseOn(spin) {
  if (!S.person || PO) return; if (S.busy) return toast('옷을 다 입힌 뒤에 눌러 주세요.')
  const my = dn, L = worn().filter((i) => got.has(i.id)); busy('뒷모습 사진을 찾는 중')
  try {
    for (const i of L) { await seekBack(i); if (my !== dn) return } if (RG?.key !== rigKey(L) || !RG.done) busy('입체로 만드는 중(몇 초)')
    const [m, r] = await Promise.all([import('./pose.js'), rigOf(L).then((r) => r ?? rigOf(L))]); if (my !== dn || !r) return
    const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; c.className = 'pose'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', '입은 모습을 돌려 보는 화면. 좌우로 끌거나 화살표 키로 돌립니다'); c.tabIndex = 0; const p = new m.Poser(c, r); if (my !== dn) return p.free()
    PO = { p, c, seq: 0, side: {}, now: '', backed: L.filter((i) => r.backed?.includes(i.id)).map((i) => i.name), guess: L.filter((i) => BACKABLE.includes(i.slot) && !r.backed?.includes(i.id)) }; p.tick = dial; turnBy(c, p); $('.frame').append(c); $('.stage').classList.add('posing'); document.body.classList.add('posing'); busy(''); if (spin) tour(); else strike(POSE.map((x) => x[0]))
  } catch (e) { console.error(e); toast(/WebGL2|포즈 화면/.test(e.message) ? e.message : '포즈를 준비하지 못했습니다. 다시 눌러 주세요.') } finally { if (my === dn) busy('') }
}
/** 고른 포즈를 차례로. 모두 마치면 true */
async function strike(list) { const o = PO; halt(); const my = ++o.seq; o.p.view = 0; for (const n of list) { o.now = n; foot(); const ok = await o.p.play(n, o.side[n] ?? 1); if (PO !== o || my !== o.seq) return false; if (!ok) break } o.now = ''; o.p.look(dial); foot(); return true }
/** 룩북 모델처럼 90도씩 돌고 멈추기를 되풀이 */
async function tour() { const o = PO, my = ++o.seq; o.tour = true; o.now = ''; o.p.goal = null; o.p.auto = 0; o.p.view = 0; o.p.vv = 0; foot(); while (PO === o && my === o.seq) if (!await o.p.play('tour', 1)) break; if (PO === o && my === o.seq) { o.tour = false; o.p.look(dial); foot() } }
/** 돌던 것을 멈추고, 지금 보이는 각도에서 손으로 돌려 보게 함 */
function halt() { const o = PO; if (!o?.tour) return; o.tour = false; o.seq++; const y = o.p.last?.yaw || 0; o.p.stop(); o.p.view += y; o.p.look(dial) }
/** 지금 보는 각도를 단추에 표시 */
function dial(a) { const e = $('#deg'); if (e) { const t = Math.round(a) % 360 + '°'; if (e.textContent !== t) e.textContent = t } }
/** 화면을 좌우로 끌어 돌림. 손을 떼면 남은 힘만큼 더 돎 */
function turnBy(c, p) {
  let x = 0, t = 0, id = null; const stop = () => { halt(); p.auto = 0; p.goal = null; const b = $('[data-a=spinAuto]'); b?.setAttribute('aria-pressed', 'false') }
  c.addEventListener('pointerdown', (e) => { if (id != null || PO?.rec) return; id = e.pointerId; c.setPointerCapture(id); x = e.clientX; t = e.timeStamp; p.drag = true; p.vv = 0; stop(); c.classList.add('grab') })
  c.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const d = (e.clientX - x) * 200 / Math.max(160, c.clientWidth), dt = Math.max(1, e.timeStamp - t) / 1000; p.view += d; p.vv = p.vv * 0.6 + Math.max(-420, Math.min(420, d / dt)) * 0.4; x = e.clientX; t = e.timeStamp })
  const up = (e) => { if (e.pointerId !== id) return; id = null; p.drag = false; c.classList.remove('grab'); if (e.timeStamp - t > 90) p.vv = 0 }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)
  c.addEventListener('keydown', (e) => { const d = { ArrowLeft: -15, ArrowRight: 15 }[e.key]; if (!d) return; e.preventDefault(); stop(); p.goal = (p.goal ?? p.view) + d })
}
/** 한 바퀴 돌고 여덟 포즈를 이어서 영상으로 저장 */
async function film() {
  const o = PO, type = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)); if (!o || o.rec) return; if (!type || !o.c.captureStream) return toast('이 브라우저에서는 영상을 저장할 수 없습니다. 크롬이나 엣지에서 열어 주세요.')
  const c = Object.assign(document.createElement('canvas'), { width: o.c.width & ~1, height: o.c.height & ~1 }), x = c.getContext('2d'), bits = [], rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 }), copy = () => { x.drawImage(o.c, 0, 0); o.raf = requestAnimationFrame(copy) }
  rec.ondataavailable = (e) => e.data.size && bits.push(e.data); const end = new Promise((k) => (rec.onstop = k)); o.rec = true; foot(); busy('영상을 만드는 중(약 1분)'); o.p.stop(); o.seq++; o.p.view = 0; o.p.vv = 0; o.p.auto = 0; o.p.goal = null; copy(); rec.start(500)
  const turned = await o.p.play('tour', 1)
  const ok = turned && await strike(POSE.map((v) => v[0])); cancelAnimationFrame(o.raf); rec.stop(); await end; o.rec = false; busy(''); if (PO === o) foot()
  if (ok) await send(new Blob(bits, { type: type.split(';')[0] }), `입어봄_포즈.${type.includes('mp4') ? 'mp4' : 'webm'}`, '입어봄 포즈', '영상을 저장했습니다.')
}

// ── 내 사진 ──
async function setPhoto(blob, sample, quiet) { // quiet: 코디 사진을 보는 동안 뒤에서 준비
  const at = pm; S.first = false; if (!quiet) { S.quick = false; busy(S.ready ? '몸의 위치를 찾는 중' : '도구를 내려받는 중(처음 한 번)') }
  try {
    if (/hei[cf]/i.test(blob.type) || /\.hei[cf]$/i.test(blob.name ?? '')) { busy('아이폰 사진을 바꾸는 중'); blob = await heic(blob) }
    const cm = +S.me.h || (S.me.sex === 'f' ? 161 : 174), p = await call('person', { blob, cm }); if (quiet && at !== pm) return; S.person = p; S.tip = true; photoBlob = blob
    if (origin) URL.revokeObjectURL(origin); origin = URL.createObjectURL(p.photo ?? blob); delete p.photo; if (quiet && RV && readyLook()) { call('warm', { body: body(), opt: optOf() }); foot(); rest(); return } shown = origin; if (Math.abs(p.tilt ?? 0) > 2) toast(`기울어진 사진을 ${Math.abs(p.tilt).toFixed(0)}도 바로 세웠습니다.`)
    if (S.keep && !sample) db.set('photo', blob); stage(); call('warm', { body: body(), opt: optOf() }); await draw()
  } catch (e) { busy(''); if (!S.person) stage(); toast(/activeTexture|WebGL|getContext/i.test(e.message) ? '이 브라우저는 그래픽 기능(WebGL)이 꺼져 있어 몸을 인식할 수 없습니다. 크롬 설정에서 그래픽 가속을 켜거나 다른 브라우저에서 열어 주세요.' : e.message) }
}
async function heic(b) { const m = await import('./vendor/heif/libheif-bundle.mjs'), lib = await (m.default?.({}) ?? m), d = new lib.HeifDecoder(), g = d.decode(new Uint8Array(await b.arrayBuffer()))[0], w = g.get_width(), h = g.get_height(), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), D = x.createImageData(w, h); await new Promise((ok, no) => g.display(D, (r) => (r ? ok() : no(new Error('아이폰 사진을 열지 못했습니다. JPG로 저장해 다시 올려 주세요.'))))); x.putImageData(D, 0, 0); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.94)) }
// ── 실제 사진 같은 모습 ── 미리 그려 사이트에 넣어 둔 코디 사진. 고른 옷이 그 코디와 똑같으면 간단 미리보기 대신 보여 줌
let RV = null, shipped = {}, base0 = null, plain = '', swap = false // RV 지금 보이는 코디 사진, plain 돌려 보려고 코디 사진을 잠시 내려 둔 옷차림, swap 성별을 바꿔 예시 코디도 바꿔 입힐 차례, shipped 넣어 둔 사진 목록, base0 모델 그림
const mood = (t) => { const e = $('.how'); if (e) { e.textContent = t; e.hidden = !t } }, shot = async (f) => { if (f[0] === '*') { const b = await db.get('real' + f.slice(1)); if (!b) throw new Error(f); return b } const r = await fetch('people/looks/' + f); if (!r.ok) throw new Error(f); return r.blob() }
/** 지금 차림과 똑같은 코디 사진. 이 기기에서 그린 것은 사이즈와 위치까지 같을 때, 미리 넣어 둔 것은 추천 사이즈 그대로일 때만 씀 */
function readyLook(any) {
  if (S.src !== 'model' || !S.who) return null; const L = worn(), k = L.map((i) => i.id).sort().join(); if (!any && plain === k) return null; if (!L.length) return null
  const f = fitKey(L), mine = S.real.find((l) => l.who === S.who && (l.fit ? l.fit === f : [...l.on].sort().join() === k)); if (mine) return mine // fit가 없는 것은 사이즈를 나누어 적기 전에 그린 그림
  if (S.tuck || L.some((i) => S.adj[i.id] || (S.size[i.id] && S.size[i.id] !== fits(i).best?.label))) return null; return (shipped[S.who] ?? []).find((l) => [...l.on].sort().join() === k) ?? null
}
/** 옷, 사이즈, 위치, 입는 법까지 적은 표시. 하나라도 바꾸면 다른 그림 */
const fitKey = (L) => L.map((i) => `${i.id}:${rowOf(i)?.label ?? ''}${S.adj[i.id] ? JSON.stringify(S.adj[i.id]) : ''}`).sort().join() + (S.tuck ? '+' : '')
/** 고른 배경색과 내 몸 폭에 맞춰 보여 줌 */
const view = async (blob, k = 1) => (await import('./engine/place.js')).place(blob, S.back || null, (base0?.k ?? 1) / k)
async function putReal(blob, look, my) {
  const r = await view(blob, look.k); if (my !== dn) return false; RV = { look, blob, px: r.px, heel: r.heel, w: r.w, h: r.h }; const u = URL.createObjectURL(r.blob); if (shown && shown !== origin) URL.revokeObjectURL(shown); shown = u; S.blob = r.blob; const im = $('.frame>img'); if (im) im.src = u; tape(); return true
}
/** 코디 사진을 내려 두고 간단 미리보기로 바꿔서 돌려 봄 */
async function toPlain(next) { const at = pm; plain = worn().map((i) => i.id).sort().join(); busy('돌려 볼 준비를 하는 중'); for (let t = 0; !S.person; t++) { await new Promise((r) => setTimeout(r, 200)); if (at !== pm || !plain) return; if (t > 600) { plain = ''; busy(''); return toast('돌려 볼 준비를 하지 못했습니다. 새로 고침해 주세요.') } } const k = plain; await draw(); if (k === plain && !RV && !S.busy) next?.() }
async function realDraw(my, l = readyLook()) {
  if (!l) return false
  try { if (!(await putReal(await shot(l.f), l, my))) return true; mood(l.mine ? '이 컴퓨터에서 그린 코디' : '실제 사진처럼 그린 코디'); foot(); return true } catch (e) { console.warn(e); if (my === dn) { RV = null; mood('') } return false }
}
// ── 새로 담은 옷도 실제 사진처럼 그리기 ── 이 컴퓨터의 그래픽카드로 그림(real.js, draw/)
let DR = null // 그리는 중인 일 { step: get|ready|draw|cut, p, left, who, note }
const TURNS = [['quarter', '비스듬한 모습'], ['side', '옆모습'], ['back', '뒷모습'], ['over', '돌아보는 모습'], ['pocket', '주머니에 손 넣은 모습'], ['walk', '걷는 모습']]
const drawable = () => (S.src === 'model' && S.who ? real.plan(worn()) : null), turnsLeft = () => (RV?.look.mine && RV.look.z && real.maybe ? TURNS.filter(([k]) => !RV.look.v?.[k] && !(k === 'pocket' && RV.look.on.some((x) => ['dress', 'skirt', 'bag'].includes(it(x)?.slot)))) : []) // 치마는 바지로 바뀌고 가방은 사라져서 주머니 자세를 뺌
const left = (v) => { const q = Math.ceil(v / 10), m = Math.floor(q / 6), t = q % 6 * 10; return v <= 3 ? '' : m ? ` · 약 ${m}분${t && m < 5 ? ` ${t}초` : ''} 남음` : ` · 약 ${Math.ceil(v / 5) * 5}초 남음` }
const drText = () => (DR.step === 'get' ? `그리기 도구를 내려받는 중 ${Math.floor(DR.p * 100)}%` : DR.step === 'ready' ? '그릴 준비를 하는 중' : DR.step === 'cut' ? '배경을 정리하는 중' : `${DR.note ?? '사진처럼 그리는 중'} ${Math.floor(DR.p * 100)}%${left(DR.left ?? 0)}`)
const drHtml = () => (DR ? `<div class="dr" role="status"><span id="drt">${drText()}</span><progress max="1" value="${DR.p}" aria-label="그리기 진행"></progress><button class="btn line s" data-a="realX">그만두기</button></div>` : '')
function drTell(o) { if (!DR) return; Object.assign(DR, o); const t = $('#drt'), b = $('.dr progress'); if (t) { const x = drText(); if (t.textContent !== x) t.textContent = x; b.value = DR.p } }
const drEnd = (my, e) => { if (DR !== my) return; DR = null; foot(); if (e && e.message !== 'stop') { console.error(e); toast(e.message) } }
async function drawReal(seed = 7) {
  const P = drawable(); if (!P || DR) return; let h; const my = (DR = { step: 'ready', p: 0 }); foot()
  try { h = real.maybe ? await real.able() : { ok: false, why: navigator.gpu ? '이 컴퓨터는 메모리가 부족해 그리기를 쓸 수 없습니다.' : '이 브라우저에서는 그래픽카드로 그리는 기능(WebGPU)을 쓸 수 없습니다.' } } catch (e) { h = { ok: false, why: e.message } } if (DR !== my) return; DR = null; foot()
  if (!h.ok) return dialog(`<h2>실제 사진처럼 그리기</h2><p>${esc(h.why)}</p><p class="small mute">그래픽카드가 있고 메모리가 8GB 이상인 컴퓨터의 크롬이나 엣지 최신 버전에서 쓸 수 있습니다. 간단 미리보기와 360° 보기는 그대로 쓸 수 있습니다.</p>`)
  if (!h.ready || !S.realOk) return realAsk(h, P.miss.map((i) => SLOT[i.slot]), seed); return realGo(seed)
}
function realAsk(h, miss, seed) {
  const gb = ((h.all - h.got) / 1e9).toFixed(1); S.realArg = seed
  dialog(`<h2>실제 사진처럼 그리기</h2><p>지금 고른 옷을 입은 모습을 룩북 사진처럼 새로 그립니다. 이 컴퓨터의 그래픽카드가 그리므로 이용료와 횟수 제한이 없습니다.</p><ul class="tips">${h.ready ? '' : `<li>처음 한 번 그리기 도구를 내려받습니다(${gb}GB). 와이파이나 유선 인터넷에서 받으세요. 중간에 멈춰도 이어서 받습니다.</li>`}<li>노트북에 든 내장 그래픽으로 한 벌에 2~3분 걸립니다. 그래픽카드가 따로 있으면 더 빠릅니다. 그리는 동안 컴퓨터가 느려질 수 있습니다.</li><li>길이와 품은 고른 사이즈의 실측대로 그립니다. 무늬의 자리나 작은 글자는 실제 상품과 조금 다를 수 있습니다.</li><li>옷 사진은 이 컴퓨터 밖으로 나가지 않습니다. 도구 파일만 Hugging Face라는 공개 모델 저장소에서 받아 옵니다.</li>${miss.length ? `<li>${esc([...new Set(miss)].join(', '))}은(는) 너무 작아 그림에 들어가지 않습니다.</li>` : ''}</ul><button class="btn pin w" data-a="realYes">${h.ready ? '그리기' : '내려받고 그리기'}</button>`)
}
/** 실측대로 맞춘 간단 미리보기를, 그림이 그려질 자리(352×864)에 맞춰 놓음. 길이·품·소품의 자리를 알려 주는 밑그림이 됨 */
async function guideOf(L, rear) {
  const r = await call('wear', { items: L.filter((i) => i.slot !== 'acc').map((i) => pack(i)), body: body(), opt: { ...optOf(), backdrop: null }, rear }), m = S.person?.map; if (rear && !r) return null; if (!r || !m) throw new Error('미리보기를 준비하지 못했습니다. 새로 고침한 뒤 다시 해 주세요.')
  const im = await createImageBitmap(r.blob), c = new OffscreenCanvas(352, 864), x = c.getContext('2d'), s = 864 / m.h; x.imageSmoothingQuality = 'high'; x.fillStyle = '#dcdfe3'; x.fillRect(0, 0, 352, 864); x.drawImage(im, m.x * s - 112, m.y * s, im.width / m.k * s, im.height / m.k * s); im.close(); return { blob: await c.convertToBlob({ type: 'image/png' }), shape: r.shape ?? {}, hid: r.hid ?? {} }
}
/** 그리는 데 보여 줄 그림들: 밑그림, 모델의 얼굴, 옷 사진, 소품 사진 */
async function drawArgs(L, P) {
  const one = async (i, core) => { const b = await getPhoto(url.get('up' + i.id) ?? i.imgs[i.pick ?? 0]), q = (await prep(i)) ? await call('plain', { id: i.id, core, shape: G.shape[i.id], hid: G.hid[i.id] }).catch(() => null) : null; return q?.worn ? q.blob : real.crop(b, q?.at) }, out = P.main.some((i) => i.slot === 'outer'), blobs = [], small = [], G = await guideOf(L)
  for (const i of P.main) blobs.push(await one(i, out && (i.slot === 'top' || i.slot === 'dress'))); for (const i of P.small) small.push(await one(i)); return { guide: G.blob, face: await real.face(photoBlob), blobs, small }
}
/** 그린 그림에서 배경을 떼어 이 기기에 적어 둠 */
async function keepReal(key, blob) { const m = await call('matte', { blob }); await db.set('real' + key, m); return m }
async function realGo(seed) {
  const L = worn(), P = drawable(); if (!P || DR) return; const ids = L.map((i) => i.id), who = S.who, fit = fitKey(L), my = (DR = { step: 'get', p: 0 }); foot()
  const now = { size: Object.fromEntries(L.map((i) => [i.id, rowOf(i)?.label])), adj: Object.fromEntries(L.filter((i) => S.adj[i.id]).map((i) => [i.id, { ...S.adj[i.id] }])), tuck: S.tuck, k: base0?.k ?? 1 }
  try {
    for (let t = 0; !S.person && t < 300; t++) await new Promise((r) => setTimeout(r, 200)); const A = await drawArgs(L, P); if (DR !== my) return
    await real.get((p) => DR === my && drTell({ p })); if (DR !== my) return
    const r = await real.draw({ ...A, seed }, (p, left) => DR === my && drTell({ step: 'draw', p, left })); if (DR !== my) return; drTell({ step: 'cut', p: 1 }); console.info('[입어봄] 그리는 데 걸린 시간(ms)', r.marks.join(' '))
    const id = 'r' + Date.now().toString(36), m = await keepReal(id, r.blob); await db.set('realz' + id, r.z); if (DR !== my) return realDel({ id }); const old = S.real.filter((l) => l.who === who && l.fit === fit); S.real = [{ id, who, on: ids, fit, ...now, seed, z: true, mine: true, f: '*' + id, v: {} }, ...S.real.filter((l) => !old.includes(l))]; for (const l of [...old, ...S.real.splice(60)]) realDel(l); url.set('real' + id, URL.createObjectURL(m)); save()
    DR = null; foot(); lks(); if (S.who === who && S.src === 'model' && fitKey(worn()) === fit && !PO && !TU) { plain = ''; await draw() } else toast('사진처럼 그린 코디가 준비됐습니다. 추천조합 위의 목록에서 볼 수 있습니다.')
  } catch (e) { drEnd(my, e) }
}
/** 그린 차림 그대로 옆모습, 뒷모습처럼 다른 자세를 이어 그림. 하나 끝날 때마다 룩북에 더함 */
async function drawTurns() {
  const l = RV?.look, T = turnsLeft(); if (!l || !T.length || DR) return; const my = (DR = { step: 'ready', p: 0 }); foot()
  try {
    const z = await db.get('realz' + l.id); if (!z) { l.z = false; save(); throw new Error('이 그림은 먼저 다시 그려야 다른 자세를 만들 수 있습니다.') } await real.get(() => {}); if (DR !== my) return
    const BK = ['side', 'back', 'over'], L = l.on.map(it).filter(Boolean), M = real.plan(L).main, backPics = []; let plainZ = null
    if (T.some(([k]) => BK.includes(k))) {
      for (const i of M) { if (!BACKABLE.includes(i.slot) || (i.slot === 'top' && M.some((x) => x.slot === 'outer'))) continue; await prep(i); await seekBack(i); const q = backs.get(i.id) === 'ok' ? await call('plain', { id: i.id + ':b' }).catch(() => null) : null; if (q) backPics.push(q.blob) } // 뒷면 사진이 있는 옷은 등판을 그대로 그림
      const b = await guideOf(L, true); if (b) plainZ = await call('hush', { pic: await shot(l.f), a: (await guideOf(L)).blob, b: b.blob }) // 가슴의 그림이 등에 또 나오지 않게 지운 정면 사진
    } if (DR !== my) return
    const t0 = performance.now(); for (const [n, [k, t]] of T.entries()) { const per = n ? (performance.now() - t0) / 1000 / n : 80, note = `${t}을 그리는 중(${n + 1}/${T.length})`, r = await real.turn({ z: BK.includes(k) && plainZ ? plainZ : z, pose: k, seed: l.seed, backs: BK.includes(k) ? backPics : [] }, (p, left) => DR === my && drTell({ step: 'draw', note, p: (n + p) / T.length, left: left + (T.length - n - 1) * per })); if (DR !== my) return; await keepReal(l.id + '_' + k, r.blob); if (!S.real.includes(l)) return realDel(l); l.v = { ...l.v, [k]: `*${l.id}_${k}` }; save(); if (RV?.look === l && !LB && !PO) foot() }
    DR = null; foot(); toast('모든 자세를 그렸습니다. 룩북 보기를 눌러 보세요.')
  } catch (e) { drEnd(my, e) }
}
/** 목록에서 뺀 옷이 든 그림은 함께 지움 */
function realPrune() { const gone = S.real.filter((l) => !l.on.every((x) => it(x))); if (!gone.length) return; S.real = S.real.filter((l) => !gone.includes(l)); gone.forEach(realDel) }
function realDel(l) { db.del('real' + l.id); db.del('realz' + l.id); for (const [k] of TURNS) db.del(`real${l.id}_${k}`); const u = url.get('real' + l.id); if (u) URL.revokeObjectURL(u); url.delete('real' + l.id) }
/** 그려 둔 차림을 사이즈까지 그대로 다시 입힘 */
function mineOn(id) { const l = S.real.find((x) => x.id === id); if (!l) return; plain = ''; S.on = {}; S.tuck = !!l.tuck; for (const x of l.on) { if (l.size?.[x]) S.size[x] = l.size[x]; else delete S.size[x]; if (l.adj?.[x]) S.adj[x] = { ...l.adj[x] }; else delete S.adj[x]; wear(x, true) } save(); foot(); side(); draw() }
// ── 룩북 보기 ── 같은 차림으로 방향과 자세만 바꾼 사진을 이어 보여 줌. 룩북 영상에서 잰 대로 1초 넘게 멈추고 짧게 넘어감
const VIEWS = [['front', '정면', 1.6], ['weight', '짝다리', 1.3], ['quarter', '비스듬히', 1.3], ['side', '옆', 1.4], ['back', '뒤', 1.4], ['over', '돌아보기', 1.6], ['pocket', '주머니에 손', 1.5], ['walk', '걷기', 1.2]]
let LB = null
async function lookbook() {
  if (!RV || LB) return; const o = (LB = { look: RV.look, my: dn, got: [['front', shown]], at: 0 }), f = $('.frame'), a = document.createElement('div'); a.className = 'book'; a.innerHTML = '<img alt="룩북 사진"><img alt="">'; f.append(a); foot(); const [x, y] = a.children; let dx = null; const step = (d) => { const i = o.got.findIndex((g) => g[0] === o.now); A.view(o.got[(i + d + o.got.length) % o.got.length][0]) }; a.addEventListener('pointerdown', (e) => { dx = e.clientX; a.setPointerCapture?.(e.pointerId) }); a.addEventListener('pointerup', (e) => { const d = e.clientX - (dx ?? e.clientX); dx = null; if (Math.abs(d) > 36) step(d < 0 ? 1 : -1) }); a.tabIndex = 0; a.setAttribute('role', 'group'); a.setAttribute('aria-label', '룩북. 좌우로 밀거나 화살표 키로 자세를 바꿉니다'); a.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1) }); let front = x, back = y; x.src = shown; x.classList.add('on')
  ;(async () => { const V = o.look.v ?? {}; for (const [k] of VIEWS.slice(1)) { if (!V[k]) continue; try { const r = await view(await shot(V[k]), o.look.k); if (LB !== o) return; o.got.push([k, URL.createObjectURL(r.blob)]); foot() } catch (e) { console.warn(e) } } })()
  while (LB === o) { const [k, u] = o.got[o.at % o.got.length]; if (front.src !== u) { back.src = u; await back.decode().catch(() => {}); if (LB !== o) break; back.classList.add('on'); front.classList.remove('on'); [front, back] = [back, front] } o.now = k; for (const b of document.querySelectorAll('[data-a=view]')) b.setAttribute('aria-pressed', b.dataset.v === k); await new Promise((r) => { o.skip = r; setTimeout(r, (o.hold ? 1e8 : VIEWS.find((v) => v[0] === k)[2] * 1000)) }); if (!o.jump) o.at++; o.jump = false }
}
function bookOff() { const o = LB; if (!o) return; LB = null; o.skip?.(); for (const [k, u] of o.got) if (k !== 'front') URL.revokeObjectURL(u); $('.book')?.remove(); foot() }

// ── 체형 모델: 키와 몸무게가 비슷한 가상 모델을 불러와 입힘 ──
let PP = null; const people = async () => (PP ??= (await (await fetch('people/index.json')).json()).people)
const bmi = (h, w) => w / (h / 100) ** 2, girth = (b) => (b.chest + b.waist + b.hip) / b.h
/** 내 키와 몸무게에 가장 가까운 모델 */
const nearest = (m) => { const b = bodyOf(m), k = bmi(b.h, b.w); return (PP ?? []).filter((p) => p.sex === m.sex).map((p) => [Math.abs(Math.log(bmi(p.h, p.w) / k)) * 25 + Math.abs(p.h - b.h) * 0.05, p]).sort((a, b) => a[0] - b[0])[0]?.[1] }
/** 모델의 몸 폭을 내 몸무게에 맞춰 조금 넓히거나 좁힘(머리와 발은 그대로) */
const widthOf = (p) => { const k = Math.max(0.88, Math.min(1.14, girth(bodyOf(S.me)) / girth(bodyOf({ sex: p.sex, h: p.h, w: p.w })))); return Math.abs(k - 1) < 0.012 ? 1 : Math.round(k * 50) / 50 }
async function shape(blob, p) {
  const k = widthOf(p); if (k === 1) return blob
  const i = await createImageBitmap(blob), w = i.width, h = i.height, c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), ax = p.axis * w, sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
  for (let y = 0; y < h; y++) { const v = y / h, s = 1 + (k - 1) * sm(p.chin, p.sh + 0.03, v) * (1 - 0.6 * sm(p.an - 0.05, p.an, v)), l = ax - ax * s, r = ax + (w - ax) * s; if (l > 0) x.drawImage(i, 0, y, 1, 1, 0, y, Math.ceil(l) + 1, 1); if (r < w) x.drawImage(i, w - 1, y, 1, 1, Math.floor(r) - 1, y, w - r + 2, 1); x.drawImage(i, 0, y, w, 1, l, y, r - l, 1) }
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.95))
}
let pm = 0
const looksIn = fetch('people/looks/index.json').then((r) => (r.ok ? r.json() : {})).then((j) => { shipped = j; recs(true) }).catch(() => {})
/** 지금 키와 몸무게에 맞는 모델을 불러옴 */
async function model() {
  await Promise.all([people(), looksIn]); const p = nearest(S.me), my = ++pm; if (!p) return; S.src = 'model'; S.who = p.id; base0 = { k: widthOf(p) }; if (swap) { swap = false; const on = (shipped[p.id] ?? Object.entries(shipped).find(([k]) => k[0] === p.sex)?.[1])?.[0]?.on; if (on?.every((x) => it(x)) && !readyLook(true)) { S.on = {}; for (const x of on) wear(x, true); side() } } save(); me(); lks(); const quick = !!readyLook()
  if (quick) { S.quick = true; S.person = null; if (!$('.frame>img')) { shown = ''; stage() } await draw(); if (my !== pm) return } else { S.quick = false; busy('비슷한 체형의 모델을 부르는 중') }
  try { const b = await shape(await (await fetch('people/' + p.img)).blob(), p); if (my === pm) await setPhoto(b, true, quick) } catch (e) { if (quick) return; busy(''); toast('모델 사진을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.') }
}
/** 처음 쓰는 사람에게 예시 옷을 담아 줌 */
async function samples() {
  const j = await (await fetch('samples/index.json')).json(), p = j.people.find((x) => x.sex === S.me.sex) ?? j.people[0]
  if (!S.items.some((i) => i.sample)) { S.items.push(...j.items.map((x, k) => ({ sizes: [], material: [], season: [], thick: 2, full: true, words: x.name, brand: '예시', url: '', ...x, imgs: ['samples/' + x.img], id: 's' + k, sample: true }))); for (const i of S.items) if (i.sample) cutOf(i); save() }
  S.want.temp ??= p.temp ?? 8; if (!worn().length) for (const n of p.wear) { const i = S.items.find((x) => x.sample && x.img === n); if (i) wear(i.id, true) } save(); side(); recs()
}
/** 예시 옷의 실측(가상): 흔한 치수에서 옷마다 조금씩 크거나 작게 */
const cutOf = (i) => { if (!i.cut) return; const q = (t) => String(t ?? '').replace(/오버핏/g, ''); i.sizes = standard({ ...i, name: q(i.name), words: q(i.words) }, S.me.sex).slice(0, 6).map((r) => ({ label: r.label, v: Object.fromEntries(Object.entries(r.v).filter(([k]) => k !== 'hem' || i.slot === 'bottom').map(([k, v]) => [k, Math.round((v + (i.cut[k] ?? 0)) * 2) / 2])) })) }
/** 첫 화면에서 시작: 적지 않은 칸은 평균으로 채움 */
async function begin() { if (!+S.me.h) S.me.h = S.me.sex === 'f' ? 161 : 174; if (!+S.me.w) S.me.w = S.me.sex === 'f' ? 54 : 71; if (!S.items.length) await samples(); await model() }
/** 비슷한 체형의 모델 줄 */
const crowd = () => (PP ?? []).filter((p) => p.sex === S.me.sex).map((p) => `<button class="who" data-a="who" data-v="${p.id}" ${press(S.src === 'model' && S.who === p.id)}><img src="people/${p.thumb}" alt="" loading="lazy"><span class="n">${p.h}<i>cm</i> ${p.w}<i>kg</i></span></button>`).join('')

// ── 화면 ──
const press = (v) => `aria-pressed="${!!v}"`
function shell() {
  $('#app').innerHTML = `<header><h1>입어봄</h1><span class="small mute hidem">내 체형과 비슷한 모델에게 먼저 입혀 보기</span><span class="sp"></span><button class="link" data-a="looks">저장한 코디</button><button class="link" data-a="help">사용법</button></header>
  <main><div class="room"><section class="me" aria-label="내 정보"></section><section class="stage" aria-label="거울"></section><section class="recs" aria-label="추천조합"></section></div><aside class="side" aria-label="옷 목록"></aside></main>
  <nav class="tabs" role="tablist">${[['side', '옷 담기'], ['recs', '추천조합'], ['me', '내 정보']].map(([k, n]) => `<button role="tab" data-a="tab" data-v="${k}">${n}</button>`).join('')}</nav>`
  tab('side'); me(); stage(); recs(); side()
}
function tab(k) { document.body.dataset.tab = k; for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.v === k) }

const MINE = ['g_shoulder', 'g_chest', 'g_sleeve', 'g_length', 'l_waist', 'l_thigh', 'l_length'] // 잘 맞는 내 옷의 실측
function me() {
  const m = S.me, b = body(), F = (k, n, u, ph) => `<div class="field"><span>${n}</span><label class="u" data-u="${u}"><input inputmode="decimal" data-me="${k}" value="${esc(m[k] ?? '')}" placeholder="${ph}" aria-label="${n}"></label></div>`
  $('.me').innerHTML = `<div class="sec"><h2>내 정보</h2><div class="seg" style="margin:10px 0 6px"><button data-a="sex" data-v="m" ${press(m.sex === 'm')}>남성</button><button data-a="sex" data-v="f" ${press(m.sex === 'f')}>여성</button></div>
    ${F('h', '키', 'cm', m.sex === 'f' ? '161' : '174')}${F('w', '몸무게', 'kg', m.sex === 'f' ? '54' : '71')}
    <div class="crowd" aria-label="체형 모델">${crowd()}</div>
    <details ${['chest', 'waist', 'hip', 'shoulder', 'foot'].some((k) => +m[k]) ? 'open' : ''}><summary>직접 잰 치수 넣기</summary>${F('shoulder', '어깨너비', 'cm', b.shoulder)}${F('chest', '가슴둘레', 'cm', b.chest)}${F('waist', '허리둘레', 'cm', b.waist)}${F('hip', '엉덩이', 'cm', b.hip)}${F('foot', '발길이', 'mm', Math.round(b.foot * 10))}<p class="small mute" style="margin-top:6px">흐린 숫자는 키와 몸무게로 어림한 값입니다. 줄자로 재서 넣으면 더 정확해집니다.</p></details></div>
  <div class="sec"><h2>내 기준 사이즈</h2>${[['us_top', '평소 상의', m.sex === 'f' ? ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] : ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL']], ['us_low', '평소 하의', m.sex === 'f' ? ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] : ['28', '30', '32', '34', '36', '38', '40', '42']]].map(([k, n, L]) => `<div class="field"><span>${n}</span><select data-me="${k}" aria-label="${n}"><option value="">자동(${usual({ slot: k === 'us_top' ? 'top' : 'bottom', name: '' }, { ...m, [k]: '' })})</option>${L.map((x) => `<option ${m[k] === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`).join('')}
    <details ${MINE.some((k) => +m[k]) ? 'open' : ''}><summary>잘 맞는 내 옷 치수 넣기</summary><p class="small mute" style="margin:6px 0">가장 잘 맞는 옷을 바닥에 펴 놓고 잰 너비입니다. 넣으면 새 옷의 실측과 바로 견줘 사이즈를 고릅니다.</p>${F('g_shoulder', '상의 어깨', 'cm', '')}${F('g_chest', '상의 가슴', 'cm', '')}${F('g_sleeve', '상의 소매', 'cm', '')}${F('g_length', '상의 총장', 'cm', '')}${F('l_waist', '바지 허리', 'cm', '')}${F('l_thigh', '바지 허벅지', 'cm', '')}${F('l_length', '바지 총장', 'cm', '')}</details></div>
  <div class="sec"><h2>좋아하는 핏</h2><div class="seg" style="margin-top:8px">${[['slim', '슬림'], ['regular', '기본'], ['over', '넉넉']].map(([k, n]) => `<button data-a="fit" data-v="${k}" ${press(m.fit === k)}>${n}</button>`).join('')}</div></div>
  <div class="sec"><h2>추위</h2><div class="seg" style="margin-top:8px">${[['cold', '잘 탐'], ['mid', '보통'], ['hot', '더위 탐']].map(([k, n]) => `<button data-a="cold" data-v="${k}" ${press(m.cold === k)}>${n}</button>`).join('')}</div></div>
  <div class="sec"><h2>퍼스널 컬러</h2><select data-me="tone" style="width:100%;margin-top:8px" aria-label="퍼스널 컬러">${[['', '모름·상관없음'], ['spring', '봄 웜'], ['summer', '여름 쿨'], ['autumn', '가을 웜'], ['winter', '겨울 쿨']].map(([k, n]) => `<option value="${k}" ${m.tone === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
  <details class="sec" ${S.src === 'photo' ? 'open' : ''}><summary>내 사진으로 해 보기</summary><p class="small mute" style="margin:6px 0">손과 발이 다 보이게 정면으로 선 전신 사진이라야 잘 맞습니다. 사진은 이 기기 밖으로 나가지 않습니다.</p><div style="display:grid;gap:6px"><label class="btn line w s">사진 ${S.src === 'photo' ? '바꾸기' : '올리기'}<input type="file" accept="image/*,.heic,.heif" data-f="photo"></label>${S.src === 'photo' ? '<button class="btn line w s" data-a="forget">사진 지우고 모델로 돌아가기</button>' : ''}</div>
  <label class="row small" style="margin-top:8px"><input type="checkbox" data-c="keep" ${S.keep ? 'checked' : ''}> 이 기기에 사진 기억</label></details>`
}

function stage() {
  poseOff()
  const el = $('.stage'), f = !S.person && !S.quick; el.classList.toggle('first', f)
  const m = S.me, F = (k, n, u, ph) => `<div class="field"><span>${n}</span><label class="u" data-u="${u}"><input inputmode="decimal" data-me="${k}" value="${esc(m[k] ?? '')}" placeholder="${ph}" aria-label="${n}"></label></div>`
  el.innerHTML = f ? `<div class="mirror"><div class="empty"><h2>키와 몸무게를 넣으면<br>비슷한 체형의 모델이 입어 봅니다</h2><p>사려는 옷의 사이즈를 내 체형에 맞춰 추천하고, 그 사이즈를 입은 모습을 보여 드립니다.</p><div class="seg"><button data-a="sex" data-v="m" ${press(m.sex === 'm')}>남성</button><button data-a="sex" data-v="f" ${press(m.sex === 'f')}>여성</button></div>${F('h', '키', 'cm', m.sex === 'f' ? '161' : '174')}${F('w', '몸무게', 'kg', m.sex === 'f' ? '54' : '71')}
    <button class="btn pin w" data-a="begin" style="margin-top:12px">내 체형 모델 보기</button><p class="small mute" style="margin:14px 0 6px">또는 비슷해 보이는 모델을 고르세요. 모두 실제로 없는 가상 인물입니다.</p><div class="crowd">${crowd()}</div></div><div class="busy" ${S.busy ? '' : 'hidden'}>${esc(S.busy)}</div></div>`
    : `<div class="mirror ${S.ref ? 'two' : ''}">${S.ref ? `<img class="ref" src="${S.ref}" alt="비교하려고 놓은 거울 사진">` : ''}<div class="frame" style="width:100%"><img ${shown ? `src="${shown}"` : ""} alt="내 체형 모델이 옷을 입은 모습" style="width:100%"><svg class="tape"></svg></div><span class="how" hidden></span><div class="busy" ${S.busy ? '' : 'hidden'}>${esc(S.busy)}</div>${S.person?.warn?.length && S.tip ? `<div class="warn">${esc(S.person.warn.join(' '))}<button data-a="tip" aria-label="닫기">✕</button></div>` : ''}</div><div class="foot"></div>`
  bgSide(); if (!f) { foot(); tape() }
}
function tape() {
  const p = RV?.px ? { ...RV, cm: +S.me.h || S.person?.cm || 168, real: true } : S.person, s = $('.tape'); if (!p || !s) return; const { w, h, px, cm } = p, y0 = p.heel * h, fr = s.getBoundingClientRect(), k1 = fr.width ? Math.min(fr.width / w, fr.height / h) : 1, x = Math.max(w * 0.012, 8 / k1), W = Math.max(17, w * 0.034), o = [] // 화면 기준으로 왼쪽에 8px 이상 비움
 
  const Y = (c) => y0 - c * px, top = Math.max(0, Y(cm)); o.push(`<rect x="${x}" y="${top}" width="${W}" height="${Math.min(h, y0) - top}" fill="#f2c42e"/>`)
  for (let c = 0; c <= cm; c += 5) { const y = Y(c); if (y > h || y < top) continue; o.push(`<path d="M${x} ${y}h${c % 10 ? W * 0.28 : W * 0.5}" stroke="#14181b" stroke-width="${c % 50 ? 1 : 2}"/>`); if (c % 50 === 0 && c && c < cm - 6) o.push(`<text x="${x + W + 4}" y="${y + 4}" fill="#14181b" style="font-size:${w / 50}px">${c}</text>`) }
  const clampY = (y) => Math.min(h - w / 40, Math.max(w / 40, y)), N = { top: '상의 밑단', outer: '아우터 밑단', dress: '원피스 밑단', bottom: S.on.skirt ? '치마 밑단' : '바지 밑단' }, used = []
  for (const k of ['outer', 'top', 'dress', 'bottom']) { const q = S.info[k]; if (p.real || !q?.hem || (k === 'top' && S.info.outer && S.info.outer.hem > q.hem)) continue; let y = Math.min(q.hem, y0), c = Math.max(0, Math.round((y0 - y) / px)); let ty = clampY(y); while (used.some((u) => Math.abs(u - ty) < w / 32)) ty += w / 32; used.push(ty); const t = `${N[k]} ${c < 3 ? '신발에 닿음' : c + 'cm'}`, fs = w / 44, tw = t.length * fs * 0.82 + 10; o.push(`<path d="M${x} ${y}h${W + 6}" stroke="#cf3a1b" stroke-width="2"/><rect x="${x + W + 6}" y="${ty - fs * 0.85}" width="${tw}" height="${fs * 1.7}" rx="3" fill="#cf3a1b"/><text x="${x + W + 11}" y="${ty + fs * 0.36}" fill="#fff" style="font-size:${fs}px">${t}</text>`) }
  s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.innerHTML = o.join('')
}
function foot() {
  const el = $('.foot'); if (!el) return
  if (PO) { el.innerHTML = `<div class="poses"><div class="row chips">${POSE.map(([k, n]) => `<button class="chip" data-a="strike" data-v="${k}" ${press(PO.now === k)} ${PO.rec ? 'disabled' : ''}>${n}</button>`).join('')}</div><div class="row between turnrow"><span class="row"><button class="chip" data-a="face" data-v="0">앞</button><button class="chip" data-a="face" data-v="90">옆</button><button class="chip" data-a="face" data-v="180">뒤</button><button class="chip" data-a="face" data-v="270">반대 옆</button><button class="chip" data-a="spinAuto" ${press(PO.tour)}>돌아보기</button><b class="n small" id="deg">${Math.round(((PO.p.view % 360) + 360) % 360)}°</b></span><span class="row"><button class="btn line s" data-a="all" ${PO.rec ? 'disabled' : ''}>포즈 모두 보기</button><button class="btn line s" data-a="film" ${PO.rec ? 'disabled' : ''}>영상 저장</button><button class="btn s" data-a="poseX">닫기</button></span></div><p class="small mute">사진을 좌우로 끌면 돌아갑니다. 같은 포즈를 다시 누르면 반대쪽으로 섭니다. ${PO.backed.length ? `${esc(PO.backed.join(', '))}의 등판은 상품의 뒷면 사진입니다. ` : ''}${PO.guess.length ? `${PO.backed.length ? '나머지 옷의 ' : ''}등판은 앞모습으로 짐작해 그렸습니다. 옷 상세에서 뒷면 사진을 넣으면 그대로 입혀집니다.` : ''}</p></div>`; return }
  if (LB) { el.innerHTML = `<div class="poses"><div class="row chips">${VIEWS.filter(([k]) => k === 'front' || LB.look.v?.[k]).map(([k, n]) => `<button class="chip" data-a="view" data-v="${k}" ${press(LB.now === k)} ${LB.got.some((g) => g[0] === k) ? '' : 'disabled'}>${n}</button>`).join('')}</div><div class="row between"><button class="chip" data-a="viewHold" ${press(!LB.hold)}>이어 보기</button><button class="btn s" data-a="bookX">닫기</button></div><p class="small mute">사진을 좌우로 밀어도 자세가 바뀝니다. 가상 모델이 같은 옷을 입고 자세를 바꾼 모습입니다. 뒷면 사진이 없는 옷의 뒷모습은 짐작해 그린 것이라 실제와 다를 수 있습니다.</p></div>`; return }
  if (TU) { const c = $('.tune .cut'); if (!c || TU.redo) { TU.redo = false; el.innerHTML = tuneHtml() } else { c.innerHTML = cutList(); const b = $('[data-a=older]'); if (b && !TU.on) b.textContent = '예전 모습 보기' } return } // 손잡이를 끄는 중에 판이 새로 그려지지 않게 숫자만 바꿈
  const L = worn(), cost = L.reduce((a, i) => a + (i.own ? 0 : i.price || 0), 0), un = L.filter((i) => !i.own && !i.price).length, t = wornTemp(L, S.me)
  const d = t && S.want.temp != null ? t.mid - S.want.temp : 0, tw = !t ? '' : S.want.temp == null ? '' : Math.abs(d) <= 4 ? `${S.want.temp}°C에 알맞음` : d > 0 ? `${S.want.temp}°C에는 추움` : `${S.want.temp}°C에는 더움`
  el.innerHTML = `<ul class="worn">${L.map((i) => `<li><button class="t" data-a="pick" data-v="${i.id}">${img(i, 80)}<span>${esc(i.name)}<br><small class="mute">${[rowOf(i)?.label, i.own ? '내 옷' : i.price ? won(i.price) : ''].filter(Boolean).map(esc).join(' · ')}</small></span></button><button class="x" data-a="off" data-v="${i.id}" aria-label="${esc(i.name)} 벗기">✕</button></li>`).join('') || `<li class="mute small" style="padding:12px 2px">옷 목록에서 옷을 누르면 바로 입혀집니다.</li>`}</ul>
  ${bgHtml()}
  ${drHtml()}<div class="sum"><div><b class="n">${won(cost)}</b> <span class="small mute">${un ? `+ 가격 모름 ${un}개` : L.length ? `${L.filter((i) => !i.own).length}개 합계` : ''}</span>${t ? `<div class="small"><span class="n">${t.lo}~${t.hi}°C용</span>${tw ? ` · ${tw}` : ''}${t.add.length ? ` <span class="mute">(${t.add.join(', ')} 포함)</span>` : ''}</div>` : ''}</div>
  <div class="acts">${RV && L.length ? (Object.keys(RV.look.v ?? {}).length ? '<button class="btn pin s" data-a="book">룩북 보기</button><button class="btn line s" data-a="spin">360° 보기</button>' : '<button class="btn pin s" data-a="spin">360° 보기</button><button class="btn line s" data-a="pose">포즈 보기</button>') : `<button class="btn pin s" data-a="spin">360° 보기</button><button class="btn line s" data-a="pose">포즈 보기</button><button class="btn line s" data-a="tune">핏 조절</button>`}${RV ? '' : '<button class="btn line s" data-a="orig">옷 벗은 모습</button>'}${!RV && readyLook(true) ? '<button class="btn line s" data-a="photo">실제 사진으로 보기</button>' : !RV && !DR && drawable() ? '<button class="btn line s" data-a="real">실제 사진처럼 그리기</button>' : ''}${!DR && turnsLeft().length ? '<button class="btn line s" data-a="turns" title="옆모습, 뒷모습처럼 다른 자세를 이어 그립니다. 한 장에 1분 반쯤 걸리고, 중간에 그만둬도 그린 것은 남습니다.">다른 자세도 그리기</button>' : ''}${RV?.look.mine && !DR ? '<button class="btn line s" data-a="realMore">다시 그리기</button>' : ''}${!RV && S.on.top && (S.on.bottom || S.on.skirt) ? `<button class="btn line s opt" data-a="tuck">${S.tuck ? '상의 빼 입기' : '상의 넣어 입기'}</button>` : ''}<button class="btn line s" data-a="keepLook" ${L.length ? '' : 'disabled'}>코디 저장</button><button class="btn s" data-a="share" ${L.length ? '' : 'disabled'}>공유</button></div></div>`
}

function recsMark() { const k = Object.values(S.on).sort().join(); for (const c of document.querySelectorAll('.combo')) c.setAttribute('aria-pressed', c.dataset.k === k) }
/** 지금 모델이 미리 입어 본 코디 목록 */
function lks() { const lk = $('#lk'), R = S.src === 'model' ? shipped[S.who] ?? [] : [], M = S.src === 'model' ? S.real.filter((l) => l.who === S.who && l.on.every((x) => it(x)) && url.has('real' + l.id)) : []; if (lk) lk.innerHTML = (M.length ? `<h2>내가 그린 코디</h2><div class="lk my">${M.map((l) => `<button data-a="mine" data-v="${l.id}" ${press(RV?.look === l)} aria-label="${esc(l.on.map((x) => it(x)?.name).join(', '))}"><img src="${url.get('real' + l.id)}" alt=""></button>`).join('')}</div><button class="chip" data-a="realWipeAsk" style="margin:-12px 0 20px">그리기 도구와 그린 사진 지우기</button>` : '') + ( R.length && R[0].on.every((x) => it(x)) ? `<h2>실제 사진처럼 보는 코디</h2><div class="lk">${R.map((l, n) => `<button data-a="look" data-v="${n}" ${press(RV?.look === l)} aria-label="${esc(l.on.map((x) => it(x)?.name).join(', '))}"><img src="people/looks/${l.t}" alt=""></button>`).join('')}</div>` : '') }
let rt; function recs(keep) {
  const el = $('.recs'); if (!el) return; const w = S.want
  if (!keep || !el.innerHTML) el.innerHTML = `<div id="lk"></div><h2>추천조합</h2><div class="sec" style="margin-top:12px"><div class="row between"><span class="small">기온 <b class="n" id="tv">${w.temp == null ? '상관없음' : w.temp + '°C'}</b></span><span class="row"><select data-c="city" aria-label="도시" style="height:32px;font-size:13px"><option value="">오늘 날씨</option>${Object.keys(CITY).map((c) => `<option ${S.city === c ? 'selected' : ''}>${c}</option>`).join('')}</select></span></div><input type="range" min="-15" max="34" value="${w.temp ?? 18}" data-r="temp" aria-label="기온">${S.wx ? `<p class="small mute">${S.wx.city} 오늘 ${S.wx.lo}~${S.wx.hi}°C, 체감 ${S.wx.feel}°C${S.wx.rain >= 50 ? `, 비·눈 확률 ${S.wx.rain}%` : ''}</p>` : ''}</div>
    <div class="row wrap" style="gap:5px;margin-top:8px">${Object.entries(MOOD).map(([k, n]) => `<button class="chip" data-a="mood" data-v="${k}" ${press(w.mood === k)}>${n}</button>`).join('')}</div>
    <div class="row" style="margin-top:10px"><select data-c="tpo" aria-label="입고 갈 곳" style="flex:1">${Object.entries(TPO).map(([k, n]) => `<option value="${k}" ${w.tpo === k ? 'selected' : ''}>${k === 'any' ? '어디 갈 때든' : n}</option>`).join('')}</select><select data-c="budget" aria-label="예산" style="flex:1">${[0, 50000, 100000, 150000, 200000, 300000, 500000].map((n) => `<option value="${n}" ${w.budget === n ? 'selected' : ''}>${n ? n / 10000 + '만원 이하' : '예산 제한 없음'}</option>`).join('')}</select></div><div id="cs"></div>`
  clearTimeout(rt); rt = setTimeout(() => {
    lks()
    for (const i of S.items) fits(i); const L = combos(S.items, S.me, w, 8, S.lock), cs = $('#cs'); if (!cs) return; S.recs = L.filter((r) => r.set.length > 1 || S.items.length < 3); const noPrice = w.budget && S.items.some((i) => !i.own && !i.price)
    cs.innerHTML = S.recs.length ? S.recs.map((r, n) => `<button class="combo" data-a="combo" data-v="${n}" data-k="${r.set.map((i) => i.id).sort().join()}"><div class="rows">${r.set.map((i) => `<div class="it"><span class="mute">${SLOT[i.slot].slice(0, 4)}</span>${img(i, 120)}<span>${esc(i.name)}${i.own ? ' <span class="mute">(내 옷)</span>' : ''}</span></div>`).join('')}</div><div class="tot"><span class="small n">${r.temp.lo}~${r.temp.hi}°C</span><b class="n">${won(r.cost)}</b></div>${r.unknown ? `<p class="small mute">가격을 모르는 옷 ${r.unknown}개는 빠졌습니다.</p>` : ''}<p class="why">${r.why.map(esc).join(' · ')}</p></button>`).join('') : `<p class="none" style="padding:16px 0">${S.items.length ? (w.budget ? `이 예산으로 맞는 조합이 없습니다. ${noPrice ? '가격을 모르는 옷은 빼고 찾았으니, 옷 상세에서 가격을 넣어 주세요.' : '예산을 올리거나 옷을 더 담아 주세요.'}` : '상의와 하의를 하나씩 이상 담으면 조합을 보여 드립니다.') : '옷을 담으면 어울리는 조합과 합계 금액이 여기에 나옵니다.'}</p>`; recsMark()
  }, 60)
}

function side() {
  const el = $('.side'); if (!el) return; const top = $('.list')?.scrollTop ?? 0, had = document.activeElement?.id === 'url', v = $('#url')?.value ?? ''
  el.innerHTML = `<div class="add"><form class="url" data-s="url"><input id="url" type="text" inputmode="url" autocomplete="off" placeholder="쇼핑몰 링크 붙여넣기" aria-label="쇼핑몰 링크" value="${esc(v)}"><button class="btn" ${S.loading ? 'disabled' : ''}>${S.loading ? '읽는 중' : '담기'}</button></form>
    ${S.fail ? `<div class="fail"><b>${esc(S.fail.m)}</b>${['busy', 'net', 'slow'].includes(S.fail.code) ? '' : S.fail.code === 'gone' ? '<p>주소를 다시 확인해 주세요. 화면에 상품이 보이면 아래 방법으로 담을 수 있습니다.</p>' : '<p>화면을 복사해 붙여넣으면 담을 수 있습니다.</p>'}${['busy', 'net'].includes(S.fail.code) ? '' : `<ol class="steps"><li><button class="btn s" data-a="shop">상품 화면 열기</button></li><li>열린 화면에서 <kbd>${KEY}</kbd>+<kbd>A</kbd>, 이어서 <kbd>${KEY}</kbd>+<kbd>C</kbd></li><li>여기로 돌아와 <kbd>${KEY}</kbd>+<kbd>V</kbd></li></ol>`}<div class="row wrap" style="gap:6px;margin-top:10px">${['busy', 'net', 'slow'].includes(S.fail.code) ? '<button class="btn s" data-a="retry">다시 읽기</button>' : '<button class="btn line s" data-a="clipGet">복사한 화면 붙여넣기</button>'}<button class="btn line s" data-a="nofail">닫기</button></div></div>` : ''}
    <div class="more"><button data-a="bm">담기 단추</button><button data-a="manual">사진으로 담기</button>${S.items.length ? '<button data-a="clear">목록 비우기</button>' : ''}</div></div>
  <div class="list">${GROUPS.map(([g, sl]) => { const L = S.items.filter((i) => sl.includes(i.slot)), open = !S.fold[g] && L.length > 0; return `<section class="grp"><button data-a="fold" data-v="${g}" aria-expanded="${open}"><i aria-hidden="true">›</i>${g} <span class="c">${L.length || ''}</span></button>${open ? `<div class="grid">${L.map((i) => card(i) + (S.sel === i.id ? det(i) : '')).join('')}</div>` : ''}</section>` }).join('')}${S.items.length ? '' : '<p class="none">상품 페이지는 한 벌, 카테고리나 목록 페이지는 여러 벌을 한꺼번에 읽어 종류별로 나눠 담습니다.</p>'}</div>`
  $('.list').scrollTop = top; if (had) $('#url').focus()
}
const adjText = (k, v) => (k === 'dx' || k === 'dy' ? `${v > 0 ? '+' : ''}${(+v).toFixed(1)}cm` : k === 'neck' ? `${v > 0 ? '+' : ''}${Math.round(v * 100)}%` : `${Math.round(v * 100)}%`)
/** 실측표: 쇼핑몰이 적은 값 그대로(가슴·허리·엉덩이는 단면으로). 마지막 칸은 흔한 옷으로 치면 어느 사이즈인지 */
const sizeTab = (i, f, r) => { const K = [['shoulder', '어깨'], ['chest', '가슴', 2], ['waist', '허리', 2], ['hip', '엉덩이', 2], ['thigh', '허벅지'], ['rise', '밑위'], ['sleeve', '소매'], ['length', '총장'], ['hem', '밑단']].filter(([k]) => (['top', 'outer', 'dress'].includes(i.slot) ? k !== 'hem' : true) && f.rows.some((x) => x.seen?.includes(k))).slice(0, 7); return `<div class="tw"><table class="mt"><thead><tr><th>사이즈</th>${K.map(([, n]) => `<th>${n}</th>`).join('')}<th>보통으로 치면</th></tr></thead><tbody>${f.rows.map((x) => { const q = runs(i, x, S.me.sex); return `<tr ${x === r ? 'aria-selected="true"' : ''}><th>${esc(x.label)}</th>${K.map(([k, , h]) => { const s = i.sizes.find((z) => z.label === x.label)?.v[k]; return `<td>${s == null || Array.isArray(s) ? '' : Math.round(s / (h ?? 1) * 10) / 10}</td>` }).join('')}<td>${q ? q.near : ''}</td></tr>` }).join('')}</tbody></table></div><p class="small mute">단위 cm. 가슴, 허리, 엉덩이는 펴 놓고 잰 너비입니다.</p>` }
const card = (i) => { const f = fits(i), lv = i.sizes?.length && f.best ? runs(i, f.best, S.me.sex)?.level ?? 0 : 0, on = Object.values(S.on).includes(i.id); return `<button class="card" data-a="item" data-v="${i.id}" ${press(on)}><div class="im">${img(i, 260)}${f.best && !['hat', 'socks', 'glasses', 'ring', 'muffler', 'bag', 'acc'].includes(i.slot) ? `<span class="tg">${f.est ? '약 ' : ''}${esc(f.best.label)}</span>` : ''}${lv ? `<span class="rn">${lv > 0 ? '크게 나옴' : '작게 나옴'}</span>` : ''}${i.busy ? '<span class="sp">오려 내는 중</span>' : ''}</div><div class="nm">${esc(i.name)}</div><div class="pr n">${i.own ? '내 옷' : won(i.price)}</div></button>` }
function det(i) {
  const f = fits(i), r = rowOf(i), t = itemTemp(i, S.me), a = { dx: 0, dy: 0, wide: 1, len: 1, neck: 0, ...(S.adj[i.id] ?? {}) }, on = Object.values(S.on).includes(i.id), TH = ['얇음', '약간 얇음', '보통', '약간 두꺼움', '두꺼움'], lock = S.lock.includes(i.id)
  const ad = advise(i, S.me, f, r), mine = vsMine(i, r, S.me), cloth = ['top', 'outer', 'dress', 'bottom', 'skirt'].includes(i.slot)
  const sizes = f.rows.length ? `<div class="row between"><b>사이즈</b><span class="small mute">${f.est ? (i.bodyChart ? '몸 치수표 기준' : '실측표 없음 · 표준 치수로 어림') : '쇼핑몰 실측 기준'}</span></div><div class="sz">${f.rows.map((x) => `<button data-a="size" data-i="${i.id}" data-v="${esc(x.label)}" ${press(x.label === r?.label)} class="${x === f.best ? 'best' : ''}">${esc(x.label)}<small>${x === f.best ? '추천' : x.score >= 70 ? '가능' : x.parts.some((p) => p.bad === 'small') ? '작음' : '큼'}</small></button>`).join('')}</div>
    ${ad ? `<div class="run" data-l="${Math.sign(ad.level)}">${ad.head ? `<b>${ad.head}</b>` : ''}<p>${esc(ad.text)}</p>${ad.pick ? `<p class="pk">${esc(ad.pick)}</p>` : ''}</div>` : ''}${r ? `<ul class="parts">${r.parts.map((p) => `<li class="${p.bad ? 'bad' : ''}"><span class="mute">${p.name}</span><span class="n">${p.range ? '' : (p.d > 0 ? '+' : '') + p.d + 'cm'}</span><span>${esc(p.word)}</span></li>`).join('')}</ul>` : ''}${mine.length ? `<p class="small" style="margin-top:8px"><b>잘 맞는 내 옷보다</b> ${mine.map((p) => `${p.name} ${p.d ? (p.d > 0 ? '+' : '−') + Math.abs(p.d) + 'cm' : '같음'}`).join(' · ')}</p>` : ''}${i.sizes?.length && !i.bodyChart && cloth ? `<details data-d="tab" ${S.tabOpen ? 'open' : ''}><summary>실측표 보기</summary>${sizeTab(i, f, r)}</details>` : ''}${f.rows.length > 1 && S.person ? `<button class="btn line s w" style="margin-top:8px" data-a="vs" data-v="${i.id}">두 사이즈 나란히 보기</button>` : ''}` : ''
  return `<div class="det"><div class="row between" style="align-items:flex-start"><b style="line-height:1.35">${esc(i.name)}</b>${on ? `<button class="btn line s" data-a="off" data-v="${i.id}">벗기</button>` : `<button class="btn s" data-a="on" data-v="${i.id}">입기</button>`}</div><p class="small mute">${esc(i.brand)}${i.sample ? ' · 가상의 예시 상품' : ''}</p>
    ${i.more ? '<p class="small mute" style="margin-top:6px">상품 페이지에서 실측과 소재를 읽는 중입니다.</p>' : ''}${i.err ? `<p class="fail">${esc(i.err)}</p>` : ''}<div style="margin-top:10px">${sizes}</div>${!i.sizes?.length && !i.more && /^https?:/.test(i.url) && !/shop\.invalid/.test(i.url) && !['hat', 'glasses', 'bag', 'muffler', 'acc', 'socks', 'ring'].includes(i.slot) ? `<button class="link small" data-a="again" data-v="${i.id}" style="text-decoration:underline">실측표 다시 찾기</button>` : ''}
    ${cloth ? `<div class="row wrap" style="gap:10px;margin-top:6px"><button class="link small" data-a="meas" data-v="${i.id}" style="text-decoration:underline">${i.sizes?.length ? '실측 고치기' : '실측 넣기'}</button>${i.own && r?.seen ? `<button class="link small" data-a="fitsMe" data-v="${i.id}" style="text-decoration:underline">이 옷을 내 기준으로 삼기</button>` : ''}</div>` : ''}
    <dl class="kv">${t ? `<dt>알맞은 기온</dt><dd class="n">${Math.min(t.lo, t.hi)}~${Math.max(t.lo, t.hi)}°C</dd>` : ''}<dt>두께</dt><dd>${i.thick != null ? `${TH[i.thick]} <span class="mute">${esc(i.thickBy ?? '')}</span>` : '표기 없음 <span class="mute">보통으로 계산</span>'}</dd>${i.material?.length ? `<dt>소재</dt><dd>${i.material.map(([k, p]) => `${k} ${p}%`).join(', ')}</dd>` : ''}${i.season?.length ? `<dt>계절</dt><dd>${i.season.join(', ')}</dd>` : ''}${i.colors?.[0] ? `<dt>색</dt><dd>${colorName(i.colors[0].lab)}</dd>` : ''}${i.model ? `<dt>착용 모델</dt><dd>${esc(i.model)}</dd>` : ''}</dl>
    ${i.imgs.length > 1 ? `<div style="margin-top:10px" class="small mute">옷만 나온 사진을 고르면 더 자연스럽습니다</div><div class="ims">${i.imgs.map((u, k) => `<button data-a="im" data-i="${i.id}" data-v="${k}" ${press(k === (i.pick ?? 0))} aria-label="사진 ${k + 1}"><img src="${esc(photo(u, 120))}" crossorigin="anonymous" referrerpolicy="no-referrer" loading="lazy" alt=""></button>`).join('')}</div>` : ''}
    ${BACKABLE.includes(i.slot) ? `<div class="row between" style="margin-top:10px"><span class="small mute">${i.hasBack ? '뒷면 사진을 넣었습니다' : i.backPick != null ? `뒷면은 사진 ${i.backPick + 1}을 씁니다` : '뒷면 사진을 넣으면 360° 보기의 등판에 그대로 입혀집니다'}</span><span class="row"><label class="btn line s">뒷면 사진<input type="file" accept="image/*,.heic,.heif" data-f="back" data-i="${i.id}"></label>${i.hasBack ? `<button class="btn line s" data-a="backX" data-v="${i.id}">빼기</button>` : ''}</span></div>` : ''}${i.sideOn ? '<p class="small mute" style="margin-top:6px">모델이 옆으로 서서 찍은 사진입니다. 정면 사진이나 옷만 펼친 사진을 고르면 훨씬 자연스럽습니다.</p>' : ''}
    ${on && (S.person || S.quick) ? `<details ${S.adjOpen ? 'open' : ''} data-d="adj"><summary>위치와 품 손보기</summary><div class="adj">${[['dy', '위아래', -8, 8, 0.5], ['dx', '좌우', -8, 8, 0.5], ['wide', '품', 0.8, 1.3, 0.01], ...(['top', 'outer', 'dress', 'bottom', 'skirt'].includes(i.slot) ? [['len', '길이', 0.8, 1.25, 0.01]] : []), ...(['top', 'dress', 'outer'].includes(i.slot) ? [['neck', '목선 깊이', -0.6, 1.2, 0.05]] : [])].map(([k, n, lo, hi, s]) => `<span>${n}</span><input type="range" min="${lo}" max="${hi}" step="${s}" value="${a[k]}" data-adj="${k}" data-i="${i.id}" aria-label="${n}"><output class="n">${adjText(k, a[k])}</output>`).join('')}</div><button class="link small" data-a="adj0" data-v="${i.id}">처음 위치로</button></details>` : ''}
    <div class="row wrap" style="margin-top:10px;gap:6px"><button class="chip" data-a="lock" data-v="${i.id}" ${press(lock)}>추천에 꼭 넣기</button><button class="chip" data-a="own" data-v="${i.id}" ${press(i.own)}>이미 있는 옷</button></div>
    <div class="row wrap" style="margin-top:10px;gap:8px"><select data-c="slot" data-i="${i.id}" aria-label="종류">${Object.entries(SLOT).map(([k, n]) => `<option value="${k}" ${i.slot === k ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="row small">가격 <input inputmode="numeric" data-price="${i.id}" value="${i.price ?? ''}" style="width:92px;height:36px;border:1px solid var(--line);border-radius:8px;padding:0 8px"></label></div>
    <div class="row between" style="margin-top:10px">${/^https?:/.test(i.url) && !/shop\.invalid/.test(i.url) ? `<a class="btn line s" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">구매 페이지</a>` : '<span></span>'}<button class="link small mute" data-a="del" data-v="${i.id}">목록에서 빼기</button></div></div>`
}

// ── 창 ──
function dialog(html, wide) { $('#layer').innerHTML = `<div class="dim" data-a="close"><div class="dlg ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><button class="x" data-a="close" aria-label="닫기">✕</button>${html}</div></div>`; $('.dlg .x').focus() }
let tmp = []; const temp = (b) => { const u = URL.createObjectURL(b); tmp.push(u); return u }, freeTemp = () => { for (const u of tmp) URL.revokeObjectURL(u); tmp = [] } // 비교 창에서 잠깐 쓰는 사진
const close = () => { vn++; $('#layer').innerHTML = ''; freeTemp() }
let vn = 0
const site = () => location.origin + location.pathname.replace(/index\.html$/, '')
const D = {
  bm: () => dialog(`<h2>담기 단추</h2><p>링크로 읽히지 않는 쇼핑몰을 자주 쓰면 이 단추를 만들어 두세요. 복사하고 붙여넣는 대신 한 번만 누르면 담깁니다. 내 브라우저가 이미 보여 준 화면에서 상품 정보만 가져옵니다.</p><p style="margin:16px 0"><a class="bm" href="${esc(bookmarklet(site()))}" data-a="drag">입어봄에 담기</a></p><ol><li>위 노란 단추를 브라우저 맨 위 <b>즐겨찾기 막대</b>로 끌어다 놓습니다. 막대가 안 보이면 <b>Ctrl+Shift+B</b>를 누르세요.</li><li>쇼핑몰의 상품 페이지나 목록 페이지를 엽니다. 실측표가 보이도록 아래까지 한 번 내려 주세요.</li><li>즐겨찾기 막대의 <b>입어봄에 담기</b>를 누릅니다.</li></ol><p class="small mute">막대를 쓰기 어려우면 쇼핑몰 화면을 캡처해 <b>사진으로 담기</b>를 쓰세요.</p>`),
  manual: () => dialog(`<h2>사진으로 담기</h2><p class="small mute">옷만 나온 사진이 가장 좋습니다. 쇼핑몰 화면을 캡처한 사진도 됩니다.</p><form data-s="manual" style="display:grid;gap:10px;margin-top:14px"><label class="btn line w" id="mf">사진 고르기<input type="file" accept="image/*" name="f" required></label><input name="n" placeholder="이름 (예: 오버핏 데님 자켓)" required style="height:44px;border:1px solid var(--line);border-radius:8px;padding:0 12px"><div class="row"><select name="s" style="flex:1;height:44px"><option value="">종류 자동</option>${Object.entries(SLOT).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input name="p" inputmode="numeric" placeholder="가격" style="flex:1;min-width:0;height:44px;border:1px solid var(--line);border-radius:8px;padding:0 12px"></div><textarea name="z" rows="3" placeholder="실측을 알면 적어 주세요. 예: M 어깨 47 가슴 55 소매 60 총장 70" style="border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit"></textarea><button class="btn w">담기</button></form>`),
  meas: (id) => { const i = it(id), f = fits(i), low = ['bottom', 'skirt'].includes(i.slot); dialog(`<h2>실측 넣기</h2><p>쇼핑몰의 실측표를 복사해 붙여넣거나, 표를 캡처한 사진을 올리세요. 직접 적어도 됩니다.</p><form data-s="meas" data-i="${id}" style="margin-top:12px"><label class="btn line w" style="margin-bottom:8px">실측표 사진에서 읽기<input type="file" accept="image/*" data-f="chart"></label><textarea name="z" rows="6" aria-label="실측표" data-z placeholder="${low ? '사이즈  허리단면  허벅지단면  밑위  총장\n30  39  30.5  28  102\n32  41  31.5  28.5  103' : '사이즈  어깨너비  가슴단면  소매길이  총장\nM  47  55  60  70\nL  49  58  61  72'}" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit"></textarea><div id="zo" class="small mute" style="margin:8px 0">${i.sizes?.length ? '지금 저장된 표' + sizeTab(i, f, null) : '붙여넣으면 읽은 표가 여기에 나옵니다.'}</div><button class="btn w" disabled>이 실측으로 추천받기</button></form>`) },
  help: () => dialog(`<h2>사용법</h2><ol><li><b>키와 몸무게</b>를 넣으면 비슷한 체형의 모델이 나옵니다. 왼쪽 목록에서 다른 모델을 골라도 됩니다. 모두 컴퓨터로 만든 가상 인물입니다.</li><li>쇼핑몰의 상품이나 목록 주소를 붙여넣으면 종류별로 나뉘어 담깁니다. 주소만으로 안 담기면 상품 화면에서 <b>${KEY}+A, ${KEY}+C</b>로 복사한 뒤 이 화면에서 <b>${KEY}+V</b>를 누르세요. 상품 사진을 끌어다 놓아도 담깁니다.</li><li>옷을 누르면 바로 입혀집니다. 이때 쇼핑몰 <b>실측</b>을 내 체형과 견줘 사이즈를 추천하고, 그 옷이 보통 L보다 크게 나왔는지 작게 나왔는지도 cm로 알려 줍니다.</li><li>실측표가 그림으로 올라온 상품은 옷 상세의 <b>실측 넣기</b>에서 표를 캡처한 사진을 올리면 숫자를 읽어 옵니다.</li><li><b>내 기준 사이즈</b>에 평소 입는 사이즈나 가장 잘 맞는 내 옷의 치수를 넣으면 추천이 더 정확해집니다.</li><li><b>추천조합</b>을 누르면 한 벌이 통째로 입혀지고 합계 금액이 나옵니다.</li><li><b>360° 보기</b>와 <b>포즈 보기</b>로 돌려 보고, 영상으로 저장할 수 있습니다. 미리 그려 둔 코디에서는 <b>룩북 보기</b>가 나옵니다.</li><li>새로 담은 옷은 <b>실제 사진처럼 그리기</b>로 모델이 입은 사진을 만들 수 있습니다. 고른 사이즈의 기장과 품이 그대로 나타나고, 모자나 가방도 함께 그립니다. 처음 한 번 2.3GB를 내려받습니다. 다 그린 뒤 <b>다른 자세도 그리기</b>를 누르면 옆모습과 뒷모습까지 만듭니다.</li><li>사진 아래 <b>배경</b>에서 색을 고릅니다.</li></ol><h2 style="font-size:16px;margin-top:16px">알아 두세요</h2><ul class="tips" style="margin-top:8px"><li>사이즈 추천은 실측으로 계산하지만 몸 치수는 키와 몸무게로 어림한 값입니다. 가슴, 허리, 엉덩이를 직접 재서 넣으면 더 정확합니다. 사기 전에 쇼핑몰의 실측을 한 번 더 확인하세요.</li><li>"보통 L"은 기본핏 옷의 흔한 치수를 어림한 것입니다. 상표마다 기준이 다릅니다.</li><li>간단 미리보기는 옷 사진을 몸에 맞춰 얹는 방식이라 실제 주름과 떨어지는 느낌은 다를 수 있습니다. 360°의 옆과 뒤는 짐작해 그린 것입니다.</li><li>모델 대신 내 사진을 쓰려면 <b>내 정보</b> 맨 아래의 <b>내 사진으로 해 보기</b>를 여세요. 사진은 이 기기 밖으로 나가지 않습니다.</li><li>계산은 모두 지금 쓰는 기기에서 합니다. 이용료와 횟수 제한이 없습니다. 링크를 읽을 때 상품 주소가 r.jina.ai와 wsrv.nl로, 날씨를 볼 때 도시 위치가 open-meteo.com으로 전달됩니다. 그리기 도구는 huggingface.co에서 받아 옵니다. 내 사진과 치수는 보내지 않습니다.</li></ul>`),
  looks: () => dialog(`<h2>저장한 코디</h2>${S.looks.length ? `<p class="small mute">두 개를 고르면 나란히 비교하고, 친구에게 골라 달라고 보낼 수 있습니다.</p><div class="looks">${S.looks.map((l, n) => `<div><label><img class="im" src="${url.get('look' + l.id) ?? ''}" alt="코디 ${n + 1}"><span class="row small" style="margin-top:6px"><input type="checkbox" name="lk" value="${l.id}"> <b class="n">${won(l.cost)}</b></span></label><div class="row small"><button class="link small" data-a="lookOn" data-v="${l.id}">다시 입기</button><button class="link small mute" data-a="lookDel" data-v="${l.id}">지우기</button></div></div>`).join('')}</div><button class="btn w" style="margin-top:14px" data-a="ab">고른 두 코디 비교 사진 만들기</button>` : '<p style="margin-top:10px">마음에 드는 차림에서 <b>코디 저장</b>을 누르면 여기에 모입니다.</p>'}`, true),
}
async function versus(id, a, b) {
  const i = it(id), f = fits(i), my = ++vn; if (!Object.values(S.on).includes(id)) { wear(id); await draw() }
  const k = f.rows.findIndex((r) => r === f.best); a ??= f.rows[k].label; b ??= (f.rows[k + 1] ?? f.rows[k - 1]).label
  const L = worn().filter((x) => got.has(x.id)), out = []; freeTemp(); dialog(`<h2>사이즈 비교</h2><p>그리는 중입니다.</p>`, true)
  for (const s of [a, b]) { const r = await render(L, { [id]: s }); if (my !== vn) return; out.push([s, temp(r.blob), f.rows.find((x) => x.label === s)]) }
  const pick = (n, v) => `<select data-vs="${n}" data-i="${id}" aria-label="비교할 사이즈">${f.rows.map((r) => `<option ${r.label === v ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>`
  dialog(`<h2>${esc(i.name)}</h2><div class="vs">${out.map(([s, u, r], n) => `<figure><img src="${u}" alt="${esc(s)} 사이즈를 입은 모습"><figcaption class="row between">${pick(n, s)}<span>${r === f.best ? '추천' : r.verdict}</span></figcaption><ul>${r.parts.map((p) => `<li>${p.name} ${p.range ? '' : (p.d > 0 ? '+' : '') + p.d + 'cm '}${esc(p.word)}</li>`).join('')}</ul></figure>`).join('')}</div>`, true)
}

// ── 공유 사진 ──
const load = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u })
const text = (x, t, a, b, w) => { t = String(t); while (x.measureText(t).width > w && t.length > 2) t = t.slice(0, -2) + '…'; x.fillText(t, a, b) }
async function cardImage() {
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 }), x = c.getContext('2d'), L = worn(), p = await load(shown), F = (w, s) => { x.font = `${w} ${s}px "Pretendard Variable",sans-serif` }
  x.fillStyle = '#d9dee2'; x.fillRect(0, 0, 1080, 1350); const h = 1350, w = Math.min(690, p.width * h / p.height), s = Math.max(w / p.width, h / p.height); x.save(); x.beginPath(); x.rect(0, 0, w, h); x.clip(); x.drawImage(p, (w - p.width * s) / 2, (h - p.height * s) / 2, p.width * s, p.height * s); x.restore()
  x.fillStyle = '#fff'; x.fillRect(w, 0, 1080 - w, h); let y = 74; x.fillStyle = '#14181b'; F(800, 40); x.fillText('입어봄', w + 28, y); y += 34
  for (const i of L.slice(0, 8)) { const u = url.get('cut' + i.id); y += 12; if (u) { const m = await load(u), k = Math.min(92 / m.width, 100 / m.height); x.drawImage(m, w + 28 + (92 - m.width * k) / 2, y + (100 - m.height * k) / 2, m.width * k, m.height * k) } x.fillStyle = '#5d666e'; F(500, 20); x.fillText(`${SLOT[i.slot]} ${rowOf(i)?.label ?? ''}`, w + 136, y + 28); x.fillStyle = '#14181b'; F(600, 23); text(x, i.name, w + 136, y + 58, 1080 - w - 160); F(700, 24); x.fillText(i.own ? '내 옷' : won(i.price), w + 136, y + 90); y += 112 }
  const t = wornTemp(L, S.me), cost = L.reduce((a, i) => a + (i.own ? 0 : i.price || 0), 0); x.fillStyle = '#f2c42e'; x.fillRect(w + 28, 1190, 1080 - w - 56, 10); x.fillStyle = '#14181b'; F(800, 46); x.fillText(won(cost), w + 28, 1262); F(500, 25); if (t) x.fillText(`${t.lo}~${t.hi}°C에 알맞은 차림`, w + 28, 1304)
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92))
}
async function send(b, name, title, done = '사진을 저장했습니다.') { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(done) }
async function abImage(ids) {
  const P = await Promise.all(ids.map((k) => load(url.get('look' + k)))), c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1080, 1080)
  P.forEach((p, n) => { const l = S.looks.find((q) => q.id === ids[n]), X = n * 545, s = Math.max(535 / p.width, 940 / p.height); x.save(); x.beginPath(); x.rect(X, 0, 535, 940); x.clip(); x.drawImage(p, X + (535 - p.width * s) / 2, (940 - p.height * s) / 2, p.width * s, p.height * s); x.restore(); x.fillStyle = '#f2c42e'; x.fillRect(X + 18, 18, 74, 74); x.fillStyle = '#14181b'; x.font = '800 48px "Pretendard Variable",sans-serif'; x.fillText('AB'[n], X + 38, 73); x.font = '800 40px "Pretendard Variable",sans-serif'; x.fillText(won(l.cost), X + 18, 1000); x.font = '500 24px "Pretendard Variable",sans-serif'; text(x, l.names, X + 18, 1042, 500) })
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92))
}

// ── 누르기 ──
const A = {
  tab: (v) => tab(v), help: () => D.help(), bm: () => D.bm(), manual: () => D.manual(), looks: () => D.looks(), close: (v, e, b) => { if (b.classList.contains('x') || e.target === b) close() }, drag: (v, e) => { e.preventDefault(); toast('누르지 말고 즐겨찾기 막대로 끌어다 놓으세요.') },
  sex: (v) => { if (S.me.sex === v) return; swap = worn().length > 0 && worn().every((i) => i.sample); S.me.sex = v; S.me.us_top = S.me.us_low = ''; S.size = {}; for (const i of S.items) if (i.sample) cutOf(i); save(); me(); if (!S.person) stage(); side(); recs(); if (S.src === 'model' && (S.person || S.quick)) { S.me.h = S.me.w = ''; begin() } else reheight() }, begin: () => begin(), who: async (id) => { const p = PP.find((x) => x.id === id); S.me.h = p.h; S.me.w = p.w; for (const k of ['chest', 'waist', 'hip', 'shoulder', 'foot']) delete S.me[k]; save(); side(); recs(); await begin() }, fit: (v) => { S.me.fit = v; save(); me(); side(); recs(); draw() }, cold: (v) => { S.me.cold = v; save(); me(); recs(); foot(); side() },
  tip: () => { S.tip = false; $('.warn')?.remove() }, nofail: () => { S.fail = null; side() }, retry: () => addUrl(S.fail.u), shop: () => window.open(S.fail.u, '_blank', 'noopener'),
  clipGet: async () => { let h = '', t = ''; try { for (const c of await navigator.clipboard.read()) { if (c.types.includes('text/html')) h = await (await c.getType('text/html')).text(); if (c.types.includes('text/plain')) t = await (await c.getType('text/plain')).text() } } catch { return toast(`브라우저가 복사한 내용을 바로 읽지 못하게 했습니다. ${KEY}+V를 눌러 주세요.`) } if (/<img/i.test(h)) takeHtml(h, t); else toast(`복사한 상품 화면이 없습니다. 상품 화면에서 ${KEY}+A, ${KEY}+C를 먼저 눌러 주세요.`) },
  forget: async () => { await db.del('photo'); photoBlob = null; await model(); toast('사진을 지웠습니다.') },
  fold: (g) => { S.fold[g] = !S.fold[g]; side() }, item: (id) => { const on = Object.values(S.on).includes(id); if (on && S.sel === id) S.sel = null; else { S.sel = id; if (!on) wear(id); else detail(it(id)) } side(); recsMark() },
  pick: (id) => { S.sel = id; const g = GROUPS.find(([, s]) => s.includes(it(id).slot)); S.fold[g[0]] = false; tab('side'); side(); $('.det')?.scrollIntoView({ block: 'nearest' }) }, on: (id) => { wear(id); side(); recsMark() }, off: (id) => off(id),
  size: (v, e, b) => { S.size[b.dataset.i] = v; save(); side(); foot(); draw() }, lock: (id) => { S.lock = S.lock.includes(id) ? S.lock.filter((x) => x !== id) : [...S.lock, id]; save(); side(); recs() }, own: (id) => { const i = it(id); i.own = !i.own; save(); side(); foot(); recs() },
  del: (id) => { const i = it(id); S.items = S.items.filter((x) => x.id !== id); S.lock = S.lock.filter((x) => x !== id); delete S.size[id]; delete S.adj[id]; if (S.sel === id) S.sel = null; got.delete(id); forgetUrl(id); call('drop', { id }); db.del('cut' + id); db.del('up' + id); db.del('back' + id); off(id); realPrune(); recs(); toast('목록에서 뺐습니다.') },
  clear: () => dialog(`<h2>목록을 비울까요?</h2><p>담은 옷 ${S.items.length}개가 지워집니다. 저장한 코디 사진은 남습니다.</p><div class="row" style="margin-top:16px"><button class="btn pin" data-a="clearYes">비우기</button><button class="btn line" data-a="closeB">그대로 두기</button></div>`), closeB: close,
  clearYes: () => { for (const i of S.items) { db.del('cut' + i.id); db.del('up' + i.id); db.del('back' + i.id); call('drop', { id: i.id }) } for (const i of S.items) forgetUrl(i.id); S.items = []; realPrune(); S.on = {}; S.lock = []; S.size = {}; S.adj = {}; S.sel = null; got.clear(); close(); save(); side(); foot(); recs(); draw() },
  im: async (v, e, b) => { const i = it(b.dataset.i); i.pick = +v; delete i.backPick; backs.delete(i.id); got.delete(i.id); i.err = ''; setCut(i.id); side(); if (Object.values(S.on).includes(i.id)) draw(); else { await prep(i); recs() } }, adj0: (id) => { delete S.adj[id]; save(); side(); draw() },
  again: (id) => detail(it(id), true), vs: (id) => versus(id), combo: (n) => { const r = S.recs[+n]; if (!r) return; S.on = {}; for (const i of r.set) wear(i.id, true); save(); foot(); side(); recsMark(); if (S.person) draw(); else model(); for (const i of r.set) if (!i.full) detail(i) },
  mood: (v) => { S.want.mood = v; save(); recs() }, bg: (v) => setBg(v), tuck: () => { S.tuck = !S.tuck; save(); foot(); draw() },
  tune: () => { TU = { redo: true }; document.body.classList.add('tuning'); foot() }, tuneX: () => { if (TU?.on) $('.frame>img').src = shown; if (TU?.old) URL.revokeObjectURL(TU.old); TU = null; document.body.classList.remove('tuning'); if (S.ref) A.refX(); foot() }, tog: (k) => { S.tune[k] = !S.tune[k]; TU.redo = true; save(); foot(); draw() }, tune0: () => { S.tune = { ...FIT, light: true }; TU.redo = true; save(); foot(); draw() }, older: (v, e, b) => older(b), refX: () => { URL.revokeObjectURL(S.ref); S.ref = null; if (TU) TU.redo = true; stage() },
  meas: (v) => D.meas(v), fitsMe: (v) => { const i = it(v), r = rowOf(i), q = (k, n) => { if (r.seen?.includes(k)) S.me[n[0]] = String(Math.round(r.v[k] / (n[1] ?? 1) * 10) / 10) }, low = ['bottom', 'skirt'].includes(i.slot); for (const [k, ...n] of low ? [['waist', 'l_waist', 2], ['thigh', 'l_thigh'], ['length', 'l_length']] : [['shoulder', 'g_shoulder'], ['chest', 'g_chest', 2], ['sleeve', 'g_sleeve'], ['length', 'g_length']]) q(k, n); save(); me(); side(); recs(true); toast(`${r.label} 사이즈의 실측을 내 기준으로 넣었습니다.`) },
  look: (n) => { const l = shipped[S.who]?.[+n]; if (!l) return; plain = ''; S.on = {}; for (const x of l.on) { delete S.size[x]; delete S.adj[x]; wear(x, true) } save(); foot(); side(); draw() }, real: () => drawReal(), realMore: () => drawReal((RV?.look.seed ?? 7) + 1), realYes: () => { S.realOk = true; close(); realGo(S.realArg ?? 7) }, turns: () => drawTurns(), realX: () => { DR = null; real.stop(); foot(); toast('그리기를 그만뒀습니다.') }, realWipeAsk: () => dialog('<h2>그리기 도구를 지울까요?</h2><p>이 컴퓨터에 받아 둔 그리기 도구(2.2GB)와 직접 그린 코디 사진을 모두 지웁니다. 다시 쓰려면 새로 내려받아야 합니다. 담아 둔 옷은 그대로 남습니다.</p><div class="row" style="margin-top:16px;gap:8px"><button class="btn line" data-a="close">취소</button><button class="btn" data-a="realWipe">지우기</button></div>'), realWipe: async () => { for (const l of S.real) realDel(l); S.real = []; S.realOk = false; await real.wipe().catch(() => {}); close(); save(); lks(); await draw(); toast('그리기 도구와 그린 사진을 지웠습니다.') }, mine: (id) => mineOn(id), book: () => lookbook(), bookX: () => bookOff(), view: (k) => { if (!LB) return; const n = LB.got.findIndex((g) => g[0] === k); if (n < 0) return; LB.at = n; LB.jump = true; LB.hold = true; LB.skip?.(); foot() }, viewHold: () => { if (!LB) return; LB.hold = !LB.hold; LB.skip?.(); foot() },
  pose: () => (RV ? toPlain(() => poseOn()) : poseOn()), spin: () => (RV ? toPlain(() => poseOn(true)) : poseOn(true)), photo: () => { plain = ''; draw() }, face: (v) => { if (!PO || PO.rec) return; halt(); PO.p.auto = 0; PO.p.goal = +v; $('[data-a=spinAuto]')?.setAttribute('aria-pressed', 'false') }, spinAuto: (v, e, b) => { if (!PO || PO.rec) return; if (PO.tour) { halt(); b.setAttribute('aria-pressed', 'false') } else tour() },
  backX: (id) => { const i = it(id), u = url.get('back' + id); if (u) URL.revokeObjectURL(u); url.delete('back' + id); db.del('back' + id); i.hasBack = false; i.noBack = !i.noBack && !u; backs.delete(id); call('drop', { id: id + ':b' }); save(); side(); if (PO) poseOff() },
  poseX: () => poseOff(), all: () => PO && strike(POSE.map((x) => x[0])), film: () => film(), strike: (k) => { if (!PO) return; PO.side[k] = PO.tried?.has(k) ? -(PO.side[k] ?? 1) : 1; (PO.tried ??= new Set()).add(k); strike([k]) },
  orig: (v, e, b) => { const i = $('.frame>img'), o = i.src === origin; i.src = o ? shown : origin; b.textContent = o ? '옷 벗은 모습' : '입은 모습' },
  share: async () => { busy('사진을 만드는 중'); try { await send(await cardImage(), '입어봄_코디.jpg', '입어봄 코디') } finally { busy('') } },
  keepLook: async () => { const L = worn(), id = 'l' + Date.now().toString(36), b = S.blob ?? photoBlob; S.looks.unshift({ id, on: { ...S.on }, size: Object.fromEntries(L.map((i) => [i.id, rowOf(i)?.label])), cost: L.reduce((a, i) => a + (i.own ? 0 : i.price || 0), 0), names: L.map((i) => i.name).join(', ').slice(0, 120) }); url.set('look' + id, URL.createObjectURL(b)); await db.set('look' + id, b); db.set('looks', S.looks); toast('저장한 코디에 넣었습니다.') },
  lookOn: (id) => { const l = S.looks.find((x) => x.id === id), miss = Object.values(l.on).filter((k) => !it(k)).length; S.on = Object.fromEntries(Object.entries(l.on).filter(([, k]) => it(k))); Object.assign(S.size, l.size); close(); save(); foot(); side(); draw(); if (miss) toast(`목록에서 지운 옷 ${miss}개는 빠졌습니다.`) }, lookDel: (id) => { const u = url.get('look' + id); if (u) URL.revokeObjectURL(u); url.delete('look' + id); S.looks = S.looks.filter((x) => x.id !== id); db.del('look' + id); db.set('looks', S.looks); D.looks() },
  ab: async () => { const v = [...document.querySelectorAll('[name=lk]:checked')].map((x) => x.value); if (v.length !== 2) return toast('코디를 두 개 골라 주세요.'); await send(await abImage(v), '입어봄_비교.jpg', '어느 쪽이 나아?') },
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) A[b.dataset.a](b.dataset.v, e, b) })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if ($('.dlg')) close(); else poseOff() } })
let md; /** 직접 잰 치수 칸의 흐린 어림값만 바꿈(입력 중인 칸은 건드리지 않음) */
const guess = () => { const b = body(); for (const k of ['shoulder', 'chest', 'waist', 'hip', 'foot']) { const e = $(`[data-me=${k}]`); if (e) e.placeholder = k === 'foot' ? Math.round(b.foot * 10) : b[k] } }
let hd; const reheight = () => { clearTimeout(hd); hd = setTimeout(async () => { if (S.src === 'model') { if (S.person || S.quick) model() } else if (S.person) { const cm = +S.me.h || (S.me.sex === 'f' ? 161 : 174); busy('키에 맞추는 중'); const r = await call('height', { cm }).catch(() => null); if (r) Object.assign(S.person, r); draw() } }, 350) }
document.addEventListener('input', (e) => { const t = e.target, d = t.dataset
  if (d.z != null) { const i = it(t.form.dataset.i), r = sizePaste(t.value, i.slot), x = { ...i, sizes: r?.rows ?? [], bodyChart: r?.body }; $('#zo').innerHTML = r ? (r.body ? '몸 치수표로 읽었습니다.' : sizeTab(x, fit(x, S.me, body()), null)) : t.value.trim() ? '아직 표로 읽히지 않습니다. 첫 줄에 어깨, 가슴, 총장 같은 항목 이름이 들어 있어야 합니다.' : '붙여넣으면 읽은 표가 여기에 나옵니다.'; t.form.querySelector('button').disabled = !r }
  if (d.me && t.tagName === 'INPUT') { S.me[d.me] = t.value.replace(/[^\d.]/g, ''); save(); clearTimeout(hd); if (d.me === 'h') { if (+t.value > 119 && +t.value < 221) reheight() } else if (d.me === 'w' && S.src === 'model' && +t.value > 29 && +t.value < 181) { clearTimeout(hd); hd = setTimeout(() => S.person && model(), 700) } else hd = setTimeout(draw, 350); guess(); clearTimeout(md); md = setTimeout(() => { side(); recs(true) }, 220) }
  if ('bg' in d && t.type === 'color') { const l = t.parentElement; l.style.setProperty('--c', t.value); l.dataset.on = true }
  if (d.r === 'temp') { S.want.temp = +t.value; S.wx = null; $('#tv').textContent = t.value + '°C'; save(); foot(); recs(true) }
  if (d.tune) { const v = SLD.find((x) => x[0] === d.tune); S.tune[d.tune] = +t.value; t.nextElementSibling.textContent = v[6](+t.value); save(); clearTimeout(hd); hd = setTimeout(draw, 140) }
  if (d.adj) { t.nextElementSibling.textContent = adjText(d.adj, +t.value); S.adjOpen = true; (S.adj[d.i] ??= {})[d.adj] = +t.value; save(); clearTimeout(hd); hd = setTimeout(draw, 120) } })
document.addEventListener('change', async (e) => { const t = e.target, d = t.dataset
  if ('bg' in d && t.type === 'color') setBg(t.value)
  if (d.f === 'photo' && t.files[0]) { const f = t.files[0]; t.value = ''; S.src = 'photo'; save(); await setPhoto(f); me() }
  if (d.f === 'chart' && t.files[0]) { const f = t.files[0]; t.value = ''; chart(f) }
  if (d.f === 'ref' && t.files[0]) { let b = t.files[0]; t.value = ''; try { if (/hei[cf]/i.test(b.type + b.name)) b = await heic(b); S.ref = URL.createObjectURL(b); if (TU) TU.redo = true; stage() } catch (x) { toast(x.message) } }
  if (d.f === 'back' && t.files[0]) { let b = t.files[0]; t.value = ''; const i = it(d.i); try { if (/hei[cf]/i.test(b.type + b.name)) b = await heic(b); const o = url.get('back' + i.id); if (o) URL.revokeObjectURL(o); url.set('back' + i.id, URL.createObjectURL(b)); db.set('back' + i.id, b); i.hasBack = true; i.noBack = false; backs.delete(i.id); save(); side(); if (PO) poseOff(); toast('뒷면 사진을 넣었습니다. 360° 보기를 누르면 등판에 입혀집니다.') } catch (x) { toast(x.message) } }
  if (d.me === 'us_top' || d.me === 'us_low') { S.me[d.me] = t.value; save(); side(); recs(true); draw() }
  if (d.me === 'tone') { S.me.tone = t.value; save(); recs() }
  if (d.c === 'keep') { S.keep = t.checked; save(); if (!t.checked) { await db.del('photo'); toast('저장해 둔 사진을 지웠습니다.') } else if (photoBlob) db.set('photo', photoBlob) }
  if (d.c === 'city') { S.city = t.value; if (t.value) try { S.wx = await weather(t.value); S.want.temp = S.wx.feel; foot() } catch (x) { toast('날씨를 불러오지 못했습니다. 기온을 직접 맞춰 주세요.') } else S.wx = null; save(); recs() }
  if (d.c === 'tpo') { S.want.tpo = t.value; save(); recs(true) } if (d.c === 'budget') { S.want.budget = +t.value; save(); recs(true) }
  if (d.c === 'slot') { const i = it(d.i), on = Object.values(S.on).includes(i.id); for (const k in S.on) if (S.on[k] === i.id) delete S.on[k]; i.slot = t.value; delete i.backPick; backs.delete(i.id); got.delete(i.id); setCut(i.id); delete S.size[i.id]; S.fold[GROUPS.find(([, s]) => s.includes(i.slot))[0]] = false; if (on) wear(i.id); save(); side(); recs() }
  if (d.price) { it(d.price).price = +t.value.replace(/\D/g, '') || null; save(); side(); foot(); recs() }
  if (d.vs) { const v = [...document.querySelectorAll('[data-vs]')].map((x) => x.value); versus(d.i, v[0], v[1]) }
  if (t.name === 'f' && t.files[0]) { $('#mf').firstChild.textContent = t.files[0].name.slice(0, 30) } })
document.addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target
  if (f.dataset.s === 'url') addUrl($('#url').value)
  if (f.dataset.s === 'meas') { const i = it(f.dataset.i), r = sizePaste(f.z.value, i.slot); if (!r) return; i.sizes = r.rows; i.bodyChart = r.body; i.full = true; delete S.size[i.id]; close(); save(); side(); recs(); if (S.on[i.slot] === i.id) draw(); toast(`추천 사이즈는 ${fits(i).best?.label}입니다.`) }
  if (f.dataset.s === 'manual') { const n = f.n.value.trim(), slot = f.s.value || classify(n) || 'top', rows = normRows(sizeText(f.z.value), slot).rows, id = 'u' + Date.now().toString(36), b = f.f.files[0]; S.items.unshift({ id, name: n, slot, price: +f.p.value.replace(/\D/g, '') || null, brand: '직접 담음', url: '', imgs: ['up'], sizes: rows, material: [], season: [], thick: null, full: true, words: n, up: true }); url.set('up' + id, URL.createObjectURL(b)); db.set('up' + id, b); S.sel = id; S.fold[GROUPS.find(([, s]) => s.includes(slot))[0]] = false; close(); save(); side(); recs(); if (S.person) wear(id); else prep(it(id)) } })
/** 실측표 사진을 읽어 글 칸에 채움. 숫자를 사람이 확인하고 누르게 둠 */
async function chart(f) {
  const z = $('[data-z]'), o = $('#zo'); if (!z || !f) return; o.textContent = '사진에서 표를 읽는 중입니다. 처음 한 번은 조금 걸립니다.'
  try { const t = await (await import('./ocr.js')).readTable(f); if (!$('[data-z]')) return; if (!t) { o.textContent = '표를 읽지 못했습니다. 표 부분만 크게 캡처해서 올리거나, 숫자를 직접 적어 주세요.'; return } z.value = t; z.dispatchEvent(new Event('input', { bubbles: true })); o.insertAdjacentHTML('afterbegin', '<b>읽은 숫자가 사진과 같은지 확인해 주세요.</b>') } catch (e) { console.warn(e); o.textContent = '글자 읽기 기능을 불러오지 못했습니다. 숫자를 직접 적어 주세요.' }
}
document.addEventListener('paste', (e) => { const h = e.clipboardData.getData('text/html'), t = e.clipboardData.getData('text/plain'), im = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
  if (im && $('[data-z]')) { e.preventDefault(); return chart(im) } if (e.target.closest?.('textarea')) return
  const one = (h.match(/<img/gi) ?? []).length === 1 && h.replace(/<[^>]*>/g, '').trim().length < 3 // 사진 한 장만 복사한 것
  if (/<img/i.test(h) && !one) { e.preventDefault(); takeHtml(h, t) } else if (im && !$('.dlg')) { e.preventDefault(); manualWith(im, h) } else if (/^https?:\/\/\S+$/.test(t.trim()) && (e.target.id === 'url' || !e.target.closest?.('input,select'))) { if (e.target.id !== 'url') { e.preventDefault(); if ($('#url')) $('#url').value = t.trim() } setTimeout(() => addUrl(t.trim()), 0) } })
/** 사진 한 장을 '사진으로 담기'에 넣어 엶. 이름은 사진 설명에서 */
function manualWith(f, h = '') { D.manual(); const dt = new DataTransfer(); dt.items.add(f); $('[name=f]').files = dt.files; $('#mf').firstChild.textContent = '가져온 사진'; const n = new DOMParser().parseFromString(h, 'text/html').querySelector('img')?.alt?.trim(); if (n && n.length > 2 && n.length < 90 && classify(n)) $('[name=n]').value = n; $('[name=n]').focus() }
/** 끌어다 놓기: 쇼핑몰의 상품 사진이나 링크는 옷으로, 내 컴퓨터의 사진 파일은 옷 목록에 놓으면 옷, 모델 자리에 놓으면 내 사진 */
for (const k of ['dragover', 'dragleave', 'drop']) document.addEventListener(k, async (e) => {
  const d = e.dataTransfer, T = [...(d?.types ?? [])], s = $('.stage'), el = $('.side'); if (!s || !T.some((x) => ['Files', 'text/uri-list', 'text/html'].includes(x)) || e.target.closest?.('input,textarea')) return; e.preventDefault(); const web = T.includes('text/uri-list') || T.includes('text/html'), at = web || el?.contains(e.target) ? el : s; s.classList.toggle('drop', k === 'dragover' && at === s); el?.classList.toggle('drop', k === 'dragover' && at === el); if (k !== 'drop') return
  const h = d.getData('text/html'), u = d.getData('text/uri-list').split('\n').find((x) => /^https?:/.test(x)) ?? '', f = [...d.files].find((x) => x.type.startsWith('image/')), src = new DOMParser().parseFromString(h, 'text/html').querySelector('img')?.src ?? ''
  if (web) { if (u && u !== src && !/\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])/i.test(u)) return addUrl(u); if (f) return manualWith(f, h); const g = /^https?:/.test(src) ? src : u; if (!g) return; try { manualWith(new File([await getPhoto(g)], 'photo'), h) } catch { toast('이 사진은 가져올 수 없습니다. 화면을 캡처해 사진으로 담아 주세요.') } return }
  if (!f) return; if (at === el) return manualWith(f); S.src = 'photo'; save(); setPhoto(f).then(me)
})
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.src.startsWith('https')) e.target.style.visibility = 'hidden' }, true)

async function incoming() {
  if (location.hash.includes('clip=')) { const h = location.hash; history.replaceState(null, '', site()); try { const p = await unclip(h); if (p?.items.length) taken(p); else toast('이 화면에서 옷을 찾지 못했습니다. 상품 페이지에서 눌러 주세요.') } catch { toast('담지 못했습니다. 쇼핑몰 화면을 새로 고친 뒤 다시 눌러 주세요.') } }
}
addEventListener('hashchange', incoming)
;(async () => {
  const [s, items, looks] = await Promise.all([db.get('state'), db.get('items'), db.get('looks')]); if (s && s.bgv !== 2) { delete s.back; s.bgv = 2 } if (s) for (const k in s) S[k] = typeof S[k] === 'object' && S[k] && !Array.isArray(S[k]) ? { ...S[k], ...s[k] } : s[k]; S.items = items ?? []; S.looks = looks ?? []
  await Promise.all([...S.items.flatMap((i) => [db.get('cut' + i.id).then((b) => b && setCut(i.id, b)), i.up && db.get('up' + i.id).then((b) => b && url.set('up' + i.id, URL.createObjectURL(b))), i.hasBack && db.get('back' + i.id).then((b) => b && url.set('back' + i.id, URL.createObjectURL(b)))]), ...S.looks.map((l) => db.get('look' + l.id).then((b) => b && url.set('look' + l.id, URL.createObjectURL(b)))), ...S.real.map((l) => db.get('real' + l.id).then((b) => b && url.set('real' + l.id, URL.createObjectURL(b))))]); S.real = S.real.filter((l) => url.has('real' + l.id))
  for (const k in S.on) if (!it(S.on[k])) delete S.on[k]; shell(); incoming()
  people().then(() => { me(); if (!S.person) stage() }).catch(() => {}); looksIn
  const p = S.src !== 'model' && S.keep && await db.get('photo'); if (!p && S.src === 'model' && +S.me.h && +S.me.w) { if (TWO) for (const i of worn()) if (i.slot !== 'acc') prep(i, true); return model() } if (p) { S.src = 'photo'; if (TWO) for (const i of worn()) if (i.slot !== 'acc') prep(i, true); setPhoto(p).then(me) }
})()
