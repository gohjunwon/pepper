// 입히기에서 화소마다 도는 계산만 따로 모음: 작은 함수라야 브라우저가 빠른 기계어로 바꿔 줌. 범위는 [Y0, Y1) 줄의 [lo, hi) 자리
import { box, clamp, lerp, smooth } from './px.js'

const seg2 = (ax, ay, dx, dy, l2, x, y) => clamp(((x - ax) * dx + (y - ay) * dy) / l2)

/** 바뀌는 옷과 그 테두리를 배경으로 지우고, 그대로 남는 진짜 살을 적어 둠 */
export function wipe(c) {
  const { W, p, px, m, d, BL, slv, lo, hi, Y0, Y1, G1, ring, cuff, gA, gL, grS, gone, realA, realL, noSkin, trust, noHand, out, back, cover, hat, newTop, newBottom, legUp, legHem, dress, shoes } = c, { a: SA, b: SB, person } = p
  const { arms, legs, skin, hair, bottom, top, glasses } = m, mHat = m.hat, mDress = m.dress, mShoes = m.shoes, kHat = hat ? 0 : 1, kB = newBottom ? 0 : 1, kT = newTop ? 0 : 1, kD = newTop || newBottom ? 0 : 1, legsD = BL.legs, legsAt = BL.legsAt, way = BL.legsWay, t1 = Math.max(0.25, p.tone[1])
  const S4 = [SA.sh, SA.el, SB.sh, SB.el], E4 = [SA.el, SA.wr, SB.el, SB.wr], g4 = new Float64Array(20); for (let z = 0; z < 4; z++) { const dx = E4[z].x - S4[z].x, dy = E4[z].y - S4[z].y; g4.set([S4[z].x, S4[z].y, dx, dy, dx * dx + dy * dy || 1], z * 5) }
  const h9 = [SA, SB].map((S) => [lerp(S.wr.x, S.hand.x, 0.9), lerp(S.wr.y, S.hand.y, 0.9)]), h1 = [SA, SB].map((S) => [lerp(S.wr.x, S.hand.x, 1.15), lerp(S.wr.y, S.hand.y, 1.15)]), anyHid = noHand[0] || noHand[1], r7 = (7 * px) ** 2, r5 = (5 * px) ** 2, r9 = (9 * px) ** 2
  const handy = (x, y) => { let u = x - SA.hand.x, v = y - SA.hand.y; if (u * u + v * v < r7) return true; u = x - SA.wr.x; v = y - SA.wr.y; if (u * u + v * v < r5) return true; u = x - SB.hand.x; v = y - SB.hand.y; if (u * u + v * v < r7) return true; u = x - SB.wr.x; v = y - SB.wr.y; return u * u + v * v < r5 }
  for (let y = Y0; y < Y1; y++) { const i0 = y * W, lgY = smooth(p.crotch.y, p.crotch.y + 2 * px, y) * (1 - smooth(legHem - 3 * px, legHem - 1 * px, y)), btY = 1 - smooth(legHem - 2.5 * px, legHem - 0.5 * px, y)
    for (let i = lo[y], e = hi[y]; i < e; i++) {
      const g1 = G1[i], rg = ring[i], am = arms[i], lm = legs[i], sh = mShoes[i]; if (!g1 && rg <= 0.02 && !am && !lm && !sh && !(gA && gA[i] > 0.02) && !(gL && gL[i] > 0.02) && !grS[i] && legsAt[i] < 0) continue
      const x = i - i0; let a = Math.max(g1, smooth(0.02, 0.22, rg) * (1 - person[i]))
      const edgeS = 1 - smooth(0.04, 0.3, cuff[i])
      let nh = 0; if (anyHid && am > 0.02) { for (let k = 0; k < 2; k++) if (noHand[k]) nh = Math.max(nh, 1 - smooth(13 * px, 15 * px, Math.hypot(x - h9[k][0], y - h9[k][1]))); if (nh > 0) a = Math.max(a, am * nh) } // 물건에 가려 조각만 보이던 손은 지우고 새로 그림
      const tr = trust ? trust[i] : 1, sk = smooth(0.6, 0.98, skin[i]) * (1 - noSkin[i]); let ar = am ? am * (edgeS === 1 || handy(x, y) ? 1 : edgeS) * tr : 0
      let br = 0; const A = legsAt[i]; if (A >= 0 && !(legsD[i * 4 + 3] < 0.6) && !(person[i] < 0.5) && !(sh > 0.3)) { const w = way[A >= 4 ? 1 : 0].seen, q = Math.round((A >= 4 ? A - 4 : A) / 1.3 * (w.length - 1)); if (w[q]) { const j = i * 4; br = 1 - smooth(0.1, 0.24, (Math.abs(d[j] / 255 - legsD[j]) + Math.abs(d[j + 1] / 255 - legsD[j + 1]) + Math.abs(d[j + 2] / 255 - legsD[j + 2])) / 3 / t1) } } // 맨다리가 드러난 줄에서 옷으로 잘못 읽힌 조각은 색이 다리와 같으면 진짜 다리
      let lg = Math.max(lm * edgeS, br)
      if (tr < 0.99) a = Math.max(a, am * (1 - tr))
      if (gA && gA[i] > 0.02) { let b = 1e18, f = 0, v = 0; for (let z = 0; z < 4; z++) { const o = z * 5, t = seg2(g4[o], g4[o + 1], g4[o + 2], g4[o + 3], g4[o + 4], x, y), u = x - g4[o] - g4[o + 2] * t, w = y - g4[o + 1] - g4[o + 3] * t, q = u * u + w * w; if (q < b) { b = q; f = z % 2 ? (t > 0.94 ? 1.3 : 0.5 + t * 0.42) : t * 0.5; v = slv[z >> 1] } }
        let u = 0; if (v) { u = 1 - smooth(v - 0.1, v - 0.03, f); if (u > 0 && am > 0.3) for (let k = 0; k < 2; k++) if (!noHand[k] && (x - h1[k][0]) ** 2 + (y - h1[k][1]) ** 2 < r9) { u = 0; break } } if (u > 0) { a = Math.max(a, gA[i] * u); ar *= 1 - u } } // 새 소매가 덮는 팔
      if (gL && gL[i] > 0.02) { const u = lgY * (1 - am); if (u > 0) { a = Math.max(a, gL[i] * u); lg *= 1 - u } } // 새 하의가 덮는 다리
      let sk0 = 0, bt = 0; if (sh > 0.02) { if (shoes && newBottom) { const an = Math.abs(x - SA.an.x) < Math.abs(x - SB.an.x) ? SA.an.y : SB.an.y; sk0 = 1 - smooth(-1 * px, 0.5 * px, y - an); if (sk0 > 0) a = Math.max(a, grS[i] * sk0) } if (legUp && !dress) { bt = btY; if (bt > 0) a = Math.max(a, grS[i] * bt) } } // 신발을 바꿔 신으면 부츠가 덮던 발목 위는 다리, 긴 바지를 입으면 부츠의 목은 바지 속
      ar *= 1 - nh; if (a > 0) a *= 1 - clamp(sk + ar + lg + sh * (1 - Math.max(bt, sk0)) + clamp(hair[i] + mHat[i] * kHat + bottom[i] * kB + top[i] * kT + mDress[i] * kD + glasses[i])); gone[i] = a; realA[i] = ar; realL[i] = lg
      if (a > 0.01) { const j = i * 3; out[j] = lerp(out[j], back[j], a); out[j + 1] = lerp(out[j + 1], back[j + 1], a); out[j + 2] = lerp(out[j + 2], back[j + 2], a); cover[i] *= 1 - a }
    } }
}

/** 지운 자리에 목·몸통·팔·다리의 살을 그려 넣음 */
export function flesh(c) {
  const { W, p, px, m, BL, slv, capS, lo, hi, Y0, Y1, G1, gone, realA, realL, noSkin, oldTop, out, back, cover, fake, legPaint, hat, newTop, newBottom, legHem, shoes, bare, nkA, nkB, jaw, hairy, foto, bareAt, ax, body, waistY } = c, { a: SA, b: SB, person, tone, skinFill, bottomFill } = p, solid = p.solid ?? person
  const { legs, skin, hair, bottom, top, glasses } = m, mHat = m.hat, mDress = m.dress, mShoes = m.shoes, kHat = hat ? 0 : 1, kB = newBottom ? 0 : 1, kT = newTop ? 0 : 1, kD = newTop || newBottom ? 0 : 1, { arms: aD, armsAt, legs: lD } = BL, useA = newTop && !bare
  let bs = 0
  const over = (i, r, g, b, a) => { // 지운 만큼(배경이 드러난 몫)을 살로 바꿔, 진짜 살과 만나는 선에 배경이 비치지 않게 함
    const j = i * 3, u = Math.min(a, bs), t = a > bs ? 1 - (1 - a) / Math.max(1e-3, 1 - bs) : 0, v0 = out[j] + u * (r - back[j]), v1 = out[j + 1] + u * (g - back[j + 1]), v2 = out[j + 2] + u * (b - back[j + 2])
    if (t > 0) { out[j] = lerp(v0, r, t); out[j + 1] = lerp(v1, g, t); out[j + 2] = lerp(v2, b, t) } else { out[j] = v0; out[j + 1] = v1; out[j + 2] = v2 } bs -= u }
  const skinOn = (i, k, sh, t) => { k *= gone[i]; if (k < 0.01) return; const j = i * 3; over(i, clamp(lerp(skinFill[j], tone[0], t) * sh), clamp(lerp(skinFill[j + 1], tone[1], t) * sh), clamp(lerp(skinFill[j + 2], tone[2], t) * sh), k); cover[i] = lerp(cover[i], 1, k); fake[i] = Math.max(fake[i], k) }
  for (let y = Y0; y < Y1; y++) { const i0 = y * W, axy = ax(y), byy = body(clamp(y, p.sh.y, p.hip.y)), legY = smooth(legHem - 4 * px, legHem - 2 * px, y)
    for (let i = lo[y], e9 = hi[y]; i < e9; i++) {
      const gn = gone[i], la = newBottom ? lD[i * 4 + 3] : 0, aa = useA ? aD[i * 4 + 3] : 0; if (!(gn > 0.01) && la < 0.004 && aa < 0.004) continue
      const x = i - i0; bs = Math.max(gn, 1 - solid[i])
      if (gn > 0.01) { const e = Math.abs(x - p.neck.x), inBody = 1 - smooth(-1, 1.5, Math.abs(x - axy) - byy)
        if (newTop && oldTop[i] + G1[i] > 0.01) { if (y > p.sh.y && y < waistY + 4 * px) skinOn(i, inBody, 0.96, 0.25); else if (y <= p.sh.y + px && y > (jaw[x] > 0 ? Math.min(jaw[x] - px, p.chin.y) : p.mouth.y + 1.2 * px)) { const wd = Math.max(4 * px, (nkB[y] - nkA[y]) / 2); const un = Math.min(1, Math.abs(x - (nkA[y] + nkB[y]) / 2) / wd), low = 0.9 * px * un ** 6, chk = (1 - smooth(3.2 * px, 4.4 * px, Math.abs(x - p.chin.x))) * (1 - smooth(p.chin.y + 3 * px, p.chin.y + 7.5 * px, y)); skinOn(i, (jaw[x] < 0 ? smooth(-0.5 * px, 1.5 * px, y - p.chin.y) : smooth(-1.2 * px, 0.2 * px, y - jaw[x] - low * (y < p.chin.y + 3 * px ? 1 : 0))) * Math.max(bareAt(x, y), chk) * smooth(-1, 1.5, x - nkA[y]) * smooth(-1, 1.5, nkB[y] - x), (1 - 0.15 * Math.exp(-(((y - p.chin.y - 0.5 * px) / (3.2 * px)) ** 2))) * (1 - 0.1 * Math.min(1, e / Math.max(1, wd)) ** 2) * (1 - 0.5 * smooth(0.04, 0.6, hairy[i])), 0.3) } else if (y >= waistY && bottomFill && !newBottom && inBody > 0) { const a = inBody * gone[i], j = i * 3; for (let k = 0; k < 3; k++) out[j + k] = lerp(out[j + k], bottomFill[j + k], a); cover[i] = lerp(cover[i], 1, a) } }
        if (newBottom && y < p.crotch.y + px && y > legHem - 4 * px && y > waistY) skinOn(i, inBody, 0.92, 0.5) }
      if (newTop && bs > 0.02 && gn > 0.02 && y < p.sh.y && person[i] > 0.9 && hairy[i] > 0.02 && Math.abs(x - p.neck.x) < 12 * px) { const j = i * 3, a = bs * smooth(0.02, 0.12, hairy[i]); over(i, Math.min(foto[j], tone[0] * 0.5), Math.min(foto[j + 1], tone[1] * 0.5), Math.min(foto[j + 2], tone[2] * 0.5), a); cover[i] = Math.max(cover[i], a) } // 머리카락과 목이 만나는 실금에 배경이 비치지 않게 그늘로
      if (la < 0.004 && aa < 0.004) continue
      const ank = Math.abs(x - SA.an.x) < Math.abs(x - SB.an.x) ? SA.an.y : SB.an.y, hold = clamp(clamp(hair[i] + mHat[i] * kHat + bottom[i] * kB + top[i] * kT + mDress[i] * kD + glasses[i]) + mShoes[i] * (shoes && newBottom ? smooth(-1 * px, 0.5 * px, y - ank) : 1) + smooth(0.6, 0.98, skin[i]) * (1 - noSkin[i]))
      if (la >= 0.004) { let a = la; a *= legY; a *= (1 - realL[i]) * (1 - hold); a *= 1 - realA[i]; if (a > 0.01) { const j = i * 4; over(i, lD[j], lD[j + 1], lD[j + 2], a); cover[i] = lerp(cover[i], 1, a); fake[i] = Math.max(fake[i], a); legPaint[i] = a } }
      if (aa >= 0.004) { let a = aa; const A = armsAt[i], k = A >= 4 ? 1 : 0, t = k ? A - 4 : A, v = slv[k], f = t < 0.5 ? t : 0.5 + (t - 0.5) * 0.84; a *= v > 0 && !capS[k] ? smooth(v - 0.14, v - 0.05, f) : Math.max(smooth(-0.02, 0.05, t), smooth(0.3, 0.8, person[i])); a *= (1 - realA[i]) * (1 - hold); if (a > 0.01) { const j = i * 4; over(i, aD[j], aD[j + 1], aD[j + 2], a); cover[i] = lerp(cover[i], 1, a); fake[i] = Math.max(fake[i], a) } }
    } }
}

/** 그려 넣은 살과 진짜 살이 만나는 선을 둘레 색으로 풀어 줌 */
export function melt(c, K, b1) {
  const { W, H, px, lo, hi, Y0, Y1, fake, out } = c, R = Math.max(1, Math.round(0.45 * px)), src = out.slice()
  for (let y = Y0; y < Y1; y++) for (let i = lo[y], e = hi[y]; i < e; i++) { const b = b1[i]; if (b < 0.04 || b > 0.96) continue; const t = 1 - Math.abs(b - 0.5) * 2; if (t < 0.1 || fake[i] + K[i] < 0.5) continue; const x0 = i - y * W; let r = 0, g = 0, q = 0, n = 0
    for (let v = -R; v <= R; v++) { const Y = y + v; if (Y < 0 || Y >= H) continue; for (let u = -R; u <= R; u++) { const X = x0 + u; if (X < 0 || X >= W) continue; const j = Y * W + X; if (fake[j] < 0.9 && K[j] < 0.9) continue; n++; r += src[j * 3]; g += src[j * 3 + 1]; q += src[j * 3 + 2] } }
    if (n > 2) { const w = smooth(0.1, 0.5, t) * 0.85, j = i * 3; out[j] = lerp(out[j], r / n, w); out[j + 1] = lerp(out[j + 1], g / n, w); out[j + 2] = lerp(out[j + 2], q / n, w) } }
}

/** 옷이 닿는 곳의 그림자(살 위, 옷과 옷 사이) */
export function touch(c, al, near1, far1, wide1, dy, dy2, T, under, thin, deep) { // deep: 겉옷이 안쪽 옷에 드리우는 넓은 그늘
  const { lo, hi, Y0, Y1, out, cover } = c, T1 = T * 0.62, T2 = T * 0.5
  for (let y = Y0; y < Y1; y++) for (let i = lo[y], e = hi[y]; i < e; i++) {
    const a = al[i], cv = cover[i]; if (a > 0.995 || !cv) continue; const j = i - dy
    const k = (1 - a) * cv * (under ? 1 - under[i] : 1) * (T1 * smooth(0, 0.8, j >= 0 ? near1[j] : 0) + T2 * smooth(0, 0.7, j >= 0 ? far1[j] : 0) + (wide1 && i >= dy2 ? 0.2 * smooth(0.05, 0.75, wide1[i - dy2]) : 0) + (deep && i >= dy2 ? 0.3 * smooth(0.04, 0.8, deep[i - dy2]) : 0)) * thin
    if (k > 0.002) { const z = i * 3; out[z] *= 1 - k * 0.92; out[z + 1] *= 1 - k; out[z + 2] *= 1 - k * 1.02 }
  }
}

/** 옷 한 벌을 얹음 */
export function lay(c, l, al, near1, far1, soft, gap, cloth, wb, id, lab) {
  const { lo, hi, Y0, Y1, out, cover, p } = c, D = l.d, thin = !!l.thin, shade = p.shade, sK = p.shadeK ?? 0.6, expo = p.expo, [w0, w1, w2] = wb
  for (let y = Y0; y < Y1; y++) for (let i = lo[y], e = hi[y]; i < e; i++) {
    const a = al[i]; if (a < 0.004) continue
    const A = thin ? a : Math.min(a, smooth(0.12, 0.88, soft[i]) * 1.0001 + (a > 0.99 && soft[i] > 0.97 ? 1 : 0)), rim = cloth ? 1 - 0.2 * (1 - smooth(0.35, 1, near1[i])) - 0.07 * (1 - smooth(0.5, 1, far1[i])) : 1 - 0.1 * (1 - near1[i]), q = expo * rim * (cloth ? lerp(1, shade[i], sK) : 1) * (gap ? gap[i] : 1), j = i * 3, z = i * 4, t = clamp(A)
    out[j] = lerp(out[j], clamp(D[z] / a * q * w0), t); out[j + 1] = lerp(out[j + 1], clamp(D[z + 1] / a * q * w1), t); out[j + 2] = lerp(out[j + 2], clamp(D[z + 2] / a * q * w2), t)
    cover[i] = Math.max(cover[i], A); if (A > 0.5 && id) lab[i] = id
  }
}

/** 옷 앞에 있는 팔과 손: 밑에 깔린 옷의 가장자리 선이나 그늘이 비치지 않게 그대로 되돌림 */
export function front(c, before, far1, hz, sv) {
  const { lo, hi, Y0, Y1, out, m, BL, slv, capS, armF, trust, p } = c, arms = m.arms, at = BL.armsAt, aD = BL.arms, person = p.person
  for (let y = Y0; y < Y1; y++) for (let i = lo[y], e = hi[y]; i < e; i++) {
    const A = at[i]; if (A < 0 || far1[i] < 0.004) continue; const s = A >= 4 ? 1 : 0, v = slv[s], l = Math.max(0.16, Math.min(v + 0.05, 0.95)), g = smooth(l, l + 0.05, armF[i]); if (g <= 0) continue
    const rl = arms[i] * (1 - hz[i]) * (trust ? trust[i] : 1); let b = aD[i * 4 + 3]; if (b < 0.004) b = 0; else { const t = s ? A - 4 : A, f = t < 0.5 ? t : 0.5 + (t - 0.5) * 0.84; b *= v > 0 && !capS[s] ? smooth(v - 0.14, v - 0.05, f) : Math.max(smooth(-0.02, 0.05, t), smooth(0.3, 0.8, person[i])) }
    const F = smooth(0.35, 0.95, clamp(Math.max(rl, 0) + b * (1 - rl))) * g * (1 - Math.min(1, (sv ? sv[i] : 0) * 1.5)); if (F > 0.004) { const j = i * 3; out[j] = lerp(out[j], before[j], F); out[j + 1] = lerp(out[j + 1], before[j + 1], F); out[j + 2] = lerp(out[j + 2], before[j + 2], F) }
  }
}

/** 얼굴과 머리카락은 옷 앞에. 머리카락 끝에 묻은 예전 옷 색은 머리색으로 */
export function headOver(c, al, cy, d, tone) {
  const { W, lo, hi, Y0, Y1, out, m, p, px } = c, { hair, skin } = m
  for (let y = Y0; y < Y1; y++) for (let i = lo[y], e = hi[y]; i < e; i++) {
    if (al[i] < 0.01) continue; const h = hair[i], s = skin[i]; if (!h && !s) continue; const f = s * (1 - smooth(cy - 0.6 * px, cy + 0.6 * px, y - Math.abs(i - y * W - p.chin.x) * -0.35)), a = clamp(Math.max(h * smooth(0.15, 0.7, h), f))
    if (a > 0.01) { const mix = h > 0.02 && h < 0.9 && f < 0.5, w = smooth(0.5, 0.95, h); for (let k = 0; k < 3; k++) { const v = d[i * 4 + k] / 255, j = i * 3 + k; out[j] = lerp(out[j], mix ? Math.min(v, lerp(tone[k], v, w)) : v, a) } }
  }
}

/** 배경과 눈에 띄게 다른 자리 */
export function differs(c, out, back, M) { const { lo, hi, Y0, Y1 } = c; for (let y = Y0; y < Y1; y++) for (let i = lo[y], e = hi[y], j = i * 3; i < e; i++, j += 3) if (Math.max(Math.abs(out[j] - back[j]), Math.abs(out[j + 1] - back[j + 1]), Math.abs(out[j + 2] - back[j + 2])) > 0.03) M[i] = 1 }

/** 옮겨 그린 몸통과 소매가 만나는 자리 손질: 실금과 작은 구멍을 둘레 옷감으로 메우고(more: 어림해 칠했던 자리), 계단처럼 꺾인 이음선을 풀어 줌 */
export function mend(d, sv, more, rim, pits, across, W, H, px) {
  const n = W * H, on = new Float32Array(n), lab = new Uint8Array(n); let x0 = W, x1 = 0, y0 = H, y1 = 0
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (d[i * 4 + 3] > 0.5) { on[i] = 1; lab[i] = sv[i] > 0.5 ? 2 : 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y } if (x1 <= x0) return
  let plain = false; const R = Math.max(2, Math.round(0.45 * px)), area = [Math.max(0, y0 - R * 2 - 2), Math.min(H, y1 + R * 2 + 3), Math.max(0, x0 - R * 2 - 2), Math.min(W, x1 + R * 2 + 3)], [ya, yb, xa, xb] = area, each = (f) => { for (let y = ya; y < yb; y++) for (let i = y * W + xa, e = y * W + xb; i < e; i++) f(i) }
  const c1 = box(on, W, H, R, area); each((i) => { c1[i] = c1[i] > 1e-4 ? 1 : 0 }); const c2 = box(c1, W, H, R, area); each((i) => { c2[i] = c2[i] > 0.9995 ? 1 : 0 }); const inn = box(c2, W, H, 1, area), need = new Uint8Array(n), st = []
  each((i) => { if (!need[i] && inn[i] > 0.9995 && d[i * 4 + 3] < 0.985) { need[i] = 1; st.push(i) } })
  { // 겨드랑이에 그물 조각의 모서리가 뚝뚝 끊겨 보이는 곳: 이음선 가까이에서 밝기가 갑자기 바뀌는 자리만 골라 부드럽게 이음(무늬 옷은 그대로)
    const L = (i) => d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2], jn = new Float32Array(n); each((i) => { const a = lab[i]; if (a) for (const j of [i + 1, i + W]) if (j < n && lab[j] && lab[j] !== a) jn[i] = jn[j] = 1 })
    const near = box(jn, W, H, 1.5 * px, area), G = []; for (let y = ya + 1; y < yb - 2; y += 3) for (let i = y * W + xa + 1, e = y * W + xb - 2; i < e; i += 5) if (lab[i] && lab[i + 2] && lab[i + 2 * W] && near[i] < 1e-4) G.push(Math.max(Math.abs(L(i) - L(i + 2)), Math.abs(L(i) - L(i + 2 * W)))); G.sort((a, b) => a - b); plain = (G[G.length * 0.8 | 0] ?? 1) < 0.24;
    if (!plain) { // 무늬 옷: 빈 소매 자리는 팔을 가로지르는 쪽의 가장 가까운 천을 거울처럼 접어 와, 줄무늬와 무늬가 이어지게 함
      const fl = new Uint8Array(n), src = d.slice(); const all = [...more, ...rim]; for (const i of all) if (lab[i]) fl[i] = 1; for (const i of all) { if (!fl[i]) continue; const [nx, ny] = across(i), x = i % W, y = i / W | 0; let hit = null; for (let r = 1; r < 15 * px && !hit; r++) for (const k of [-1, 1]) { const X = Math.round(x + nx * r * k), Y = Math.round(y + ny * r * k), j = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || fl[j] || lab[j] !== 2 || src[j * 4 + 3] < 0.97) continue; const X2 = Math.round(x + nx * (r * 2 + 1) * k), Y2 = Math.round(y + ny * (r * 2 + 1) * k), j2 = Y2 * W + X2; hit = X2 >= 0 && Y2 >= 0 && X2 < W && Y2 < H && !fl[j2] && lab[j2] === 2 && src[j2 * 4 + 3] > 0.97 ? j2 : j; break }
        if (hit == null) { if (!need[i]) { need[i] = 1; st.push(i) } continue } for (let k = 0; k < 4; k++) d[i * 4 + k] = src[hit * 4 + k]; lab[i] = 2 } }
    else for (const i of more) if (lab[i] !== 0 && !need[i]) { need[i] = 1; lab[i] = 3; st.push(i) }
    if (plain) {
    const zone = box(box(jn, W, H, 1.6 * px, area), W, H, 1.2 * px, area), Q = []; for (let y = ya + 1; y < yb; y += 3) for (let i = y * W + xa, e = y * W + xb; i < e; i += 7) if (lab[i]) Q.push(L(i)); Q.sort((a, b) => a - b); const lr = (Q[Q.length >> 1] ?? 1) * 0.82 // 상품 사진의 소매와 몸통 사이 짙은 그늘은 반쯤 옅게: 자세가 달라지면 그 자리에 그대로 맞지 않음
    const md = [0, 0, 0]; { let c = 0; for (let y = ya + 1; y < yb; y += 3) for (let i = y * W + xa, e = y * W + xb; i < e; i += 7) if (lab[i]) { const l = L(i); if (l < lr * 1.12 || l > lr * 1.34) continue; c++; for (let k = 0; k < 3; k++) md[k] += d[i * 4 + k] } for (let k = 0; k < 3; k++) md[k] /= c || 1 } const ml = md[0] + md[1] + md[2], py = Math.max(...pits.map((c) => c.y))
    const lw = lr < 0.3 ? 0.008 : 0.04, pw = lr < 0.3 ? 0.8 : 0.62; if (lr > 0.1 && ml > 0.05) for (let y = ya; y < Math.min(yb, py + 32 * px); y++) { const fy = 1 - smooth(py + 24 * px, py + 32 * px, y); for (let i = y * W + xa, e = y * W + xb; i < e; i++) { const z = zone[i]; if (z < 0.005 || !lab[i]) continue; const al = d[i * 4 + 3], l = L(i) / Math.max(0.5, al); if (l >= lr) continue; const w = smooth(0.005, 0.07, z) * fy, g = (lr / Math.max(lw, l)) ** (pw * w), t = w * smooth(1, 1.5, g); for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.min(al, lerp(d[i * 4 + k] * g, md[k] / ml * Math.max(lw, l) * g * al, t)) } }
    { let dv = 0, c = 0; for (let y = ya + 1; y < yb; y += 5) for (let i = y * W + xa, e = y * W + xb; i < e; i += 9) if (lab[i]) { const l = L(i); if (l < lr * 0.7) continue; c++; for (let k = 0; k < 3; k++) dv += Math.abs(d[i * 4 + k] / l - md[k] / ml) } if (c > 20 && dv / c < 0.045 && ml > 0.1) each((i) => { const z = zone[i]; if (z < 0.005 || !lab[i]) return; const l = L(i); if (l < 0.05) return; let e = 0; for (let k = 0; k < 3; k++) e += Math.abs(d[i * 4 + k] / l - md[k] / ml); const t = smooth(0.04, 0.1, e) * smooth(0.005, 0.05, z) * 0.85; if (t > 0.01) for (let k = 0; k < 3; k++) d[i * 4 + k] = lerp(d[i * 4 + k], md[k] / ml * l, t) }) } // 바탕색이 고른 옷에서, 사이에 낀 다른 색(벽, 옷걸이)은 옷 색조로
    const lim = Math.max(0.42, (G[G.length * 0.8 | 0] ?? 0) * 3)
    for (const c of pits) { const rx = 6 * px, ry = 10 * px, X0 = Math.max(xa + 1, Math.round(c.x - rx)), X1 = Math.min(xb - 3, c.x + rx), Y0 = Math.max(ya + 1, Math.round(c.y - ry)), Y1 = Math.min(yb - 3, c.y + ry), m = new Float32Array(n); let t = 0, b = 0
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = y * W + x; if (((x - c.x) / rx) ** 2 + ((y - c.y) / ry) ** 2 > 1 || near[i] < 1e-4 || !lab[i]) continue; t++; if ((lab[i + 2] && Math.abs(L(i) - L(i + 2)) > lim) || (lab[i + 2 * W] && Math.abs(L(i) - L(i + 2 * W)) > lim)) { m[i + 1] = m[i + W] = m[i + W + 1] = 1; b++ } } if (b < 6 || b > t * 0.45) continue
      const w = box(m, W, H, Math.max(2, 0.6 * px), area); for (let y = Math.max(ya, Y0 - 9); y < Math.min(yb, Y1 + 9); y++) for (let x = Math.max(xa, X0 - 9); x < Math.min(xb, X1 + 9); x++) { const i = y * W + x; if (w[i] > 0.02 && lab[i] && inn[i] > 0.9995 && !need[i]) { need[i] = 1; st.push(i) } } }
    }
  }
  if (st.length) { // 둘레 옷감에서 안쪽으로 고르게 이어지는 색
    const q = new Int32Array(st.length), seen = new Uint8Array(n); let a = 0, b = 0; const ok = (j) => j >= 0 && j < n && !need[j] && d[j * 4 + 3] > 0.95
    const take = (i) => { let c = 0, r = 0, g = 0, u = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (ok(j) || (j >= 0 && j < n && seen[j] === 2)) { const k = d[j * 4 + 3]; c++; r += d[j * 4] / k; g += d[j * 4 + 1] / k; u += d[j * 4 + 2] / k } if (!c) return false; d[i * 4] = r / c; d[i * 4 + 1] = g / c; d[i * 4 + 2] = u / c; d[i * 4 + 3] = 1; return true }
    for (const i of st) if (ok(i - 1) || ok(i + 1) || ok(i - W) || ok(i + W)) { seen[i] = 1; q[b++] = i }
    while (a < b) { const i = q[a++]; if (!take(i)) continue; seen[i] = 2; for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < n && need[j] && !seen[j]) { seen[j] = 1; q[b++] = j } }
    const E = (j) => j >= 0 && j < n && (need[j] ? seen[j] === 2 : d[j * 4 + 3] > 0.95); for (let it = 0; it < 90; it++) for (let z = 0; z < b; z++) { const i = q[it & 1 ? b - 1 - z : z], L = E(i - 1) ? i - 1 : i, Q = E(i + 1) ? i + 1 : i, U = E(i - W) ? i - W : i, V = E(i + W) ? i + W : i; for (let k = 0; k < 3; k++) { const v = d[i * 4 + k]; d[i * 4 + k] = v + ((d[L * 4 + k] + d[Q * 4 + k] + d[U * 4 + k] + d[V * 4 + k]) / 4 - v) * 1.6 } }
    for (const i of st) for (let k = 0; k < 3; k++) d[i * 4 + k] = clamp(d[i * 4 + k])
  }
  const band = on; band.fill(0); let any = 0; each((i) => { const a = lab[i]; if (!a) { if (need[i]) { band[i] = 1; any++ } return } for (const j of [i + 1, i + W]) if (j < n && lab[j] && lab[j] !== a) { band[i] = band[j] = 1; any++ } }); if (!any) return
  if (plain) rimOff(d, lab, W, H, px, area); const wide = box(band, W, H, 1.2 * px, area), q = Math.max(2, Math.round(0.6 * px)), s0 = d.slice(); if (plain) for (let y = Math.max(q, ya); y < Math.min(H - q, yb); y++) for (let x = Math.max(q, xa); x < Math.min(W - q, xb); x++) { const i = y * W + x; if (wide[i] < 1e-4 || !lab[i] || s0[i * 4 + 3] < 0.95) continue; const l = s0[i * 4] + s0[i * 4 + 1] + s0[i * 4 + 2]; let a = 0, b = 0, c = 0, t = 0, k = 0; for (let v = -q; v <= q; v++) for (let u = -q; u <= q; u++) { const j = (i + v * W + u) * 4; if (s0[j + 3] < 0.95) continue; k++; const z = s0[j] + s0[j + 1] + s0[j + 2]; if (z < l * 1.35 + 0.06) continue; t++; a += s0[j]; b += s0[j + 1]; c += s0[j + 2] } if (t < k * 0.62 || t < 6) continue; const f = 0.86; d[i * 4] = a / t * f; d[i * 4 + 1] = b / t * f; d[i * 4 + 2] = c / t * f } // 소매와 몸통 사이에 실처럼 남은 검은 선은 옅은 그늘로
  const w = box(band, W, H, Math.max(1, 0.3 * px), area), r = plain ? Math.max(1, Math.round(0.35 * px)) : 1, src = d.slice()
  for (let y = Math.max(r, ya); y < Math.min(H - r, yb); y++) for (let x = Math.max(r, xa); x < Math.min(W - r, xb); x++) { const i = y * W + x; if (w[i] < 0.02 || src[i * 4 + 3] < 0.95) continue; let a = 0, b = 0, c = 0, t = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const j = (i + v * W + u) * 4; if (src[j + 3] < 0.95) continue; const f = 1 / (1 + (u * u + v * v) * 0.6); t += f; a += src[j] * f; b += src[j + 1] * f; c += src[j + 2] * f } if (!t) continue; const k = smooth(0, 0.3, w[i]) * 0.92; d[i * 4] = lerp(d[i * 4], a / t, k); d[i * 4 + 1] = lerp(d[i * 4 + 1], b / t, k); d[i * 4 + 2] = lerp(d[i * 4 + 2], c / t, k) }
}
/** 상품 사진의 짙은 그늘이 옷 바깥선을 따라 검은 테로 남은 것을 안쪽 옷감 색으로 */
function rimOff(d, lab, W, H, px, area) {
  const [ya, yb, xa, xb] = area, n = W * H, on = new Float32Array(n); for (let y = ya; y < yb; y++) for (let i = y * W + xa, e = y * W + xb; i < e; i++) if (lab[i]) on[i] = 1
  const e1 = box(on, W, H, Math.max(2, 1.1 * px), area), R = Math.round(2 * px), fix = []; for (let y = Math.max(R, ya); y < Math.min(H - R, yb); y++) for (let x = Math.max(R, xa); x < Math.min(W - R, xb); x++) { const i = y * W + x; if (!on[i] || e1[i] > 0.97) continue; const al = d[i * 4 + 3], l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / al; let a = 0, b = 0, c = 0, t = 0, k = 0; for (let v = -R; v <= R; v += 2) for (let u = -R; u <= R; u += 2) { const j = (i + v * W + u) * 4; if (d[j + 3] < 0.97) continue; k++; const z = d[j] + d[j + 1] + d[j + 2]; if (z < l * 1.45 + 0.1) continue; t++; a += d[j]; b += d[j + 1]; c += d[j + 2] } if (k < 8 || t < k * 0.6) continue; fix.push(i, a / t, b / t, c / t) }
  for (let z = 0; z < fix.length; z += 4) { const i = fix[z] * 4, f = 0.84 * d[i + 3]; for (let k = 0; k < 3; k++) d[i + k] = lerp(d[i + k], fix[z + 1 + k] * f, 0.9) }
}

/** 깃과 목 사이에 갇혀 배경이 비치는 자리를 찾아 살로 채움 */
export function neckFill(c, lab, tone) {
  const { W, H, p, px, out, cover, back } = c, hair = c.m.hair, r = Math.max(2, Math.round(0.95 * px)), y0 = Math.max(0, Math.round(p.mouth.y)), y1 = Math.min(H, Math.round(p.sh.y + 10 * px)), x0 = Math.max(0, Math.round(p.neck.x - p.shW * 0.55)), x1 = Math.min(W, Math.round(p.neck.x + p.shW * 0.55)), w = x1 - x0, h = y1 - y0; if (w < 9 || h < 9) return
  const on = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) on[y * w + x] = cover[(y + y0) * W + x + x0] > 0.5 ? 1 : 0
  const fat = box(on, w, h, r), seen = new Uint8Array(w * h), wall = new Uint8Array(w * h), q = []
  for (const k of [-1, 1]) { // 턱과 깃 사이가 조금 벌어져 있으면 둘을 잇는 선 안쪽을 목으로 봄
    const A = [], B = [], at = (x, y) => (y + y0) * W + x + x0, c0 = Math.round(p.neck.x) - x0; for (let y = 0; y < Math.min(h, p.chin.y + 3 * px - y0); y++) { let e = -1; for (let x = c0; x >= 0 && x < w; x += k) { if (on[y * w + x] && !lab[at(x, y)]) { if (hair[at(x, y)] > 0.4) { e = -1; break } e = x } else if (e >= 0) break } if (e >= 0) A.push([e, y]) }
    for (let x = c0; x >= 0 && x < w; x += k) { let y = 0; while (y < h && !(on[y * w + x] && lab[at(x, y)])) y++; if (y < h && y + y0 < p.sh.y + 1 * px) B.push([x, y]) }
    let best = 3.4 * px, P = null; for (const a of A) for (const b of B) { const D = Math.hypot(a[0] - b[0], a[1] - b[1]); if (D < best) { best = D; P = [a, b] } } if (P) for (let t = 0; t <= 1; t += 0.5 / Math.max(1, best)) { const X = Math.round(lerp(P[0][0], P[1][0], t)), Y = Math.round(lerp(P[0][1], P[1][1], t)); for (const [u, v] of [[0, 0], [1, 0], [0, 1]]) if (X + u < w && Y + v < h) fat[(Y + v) * w + X + u] = wall[(Y + v) * w + X + u] = 1 } }
  const push = (j) => { if (!seen[j] && fat[j] < 0.02) { seen[j] = 1; q.push(j) } }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (q.length) { const j = q.pop(), x = j % w; if (x) push(j - 1); if (x < w - 1) push(j + 1); if (j >= w) push(j - w); if (j < w * (h - 1)) push(j + w) }
  const open = seen, done = new Uint8Array(w * h); { let E = []; for (let j = 0; j < w * h; j++) if (open[j]) E.push(j); for (let n = 0; n <= r && E.length; n++) { const N = []; for (const j of E) { const x = j % w; for (const z of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (z >= 0 && z < w * h && !open[z] && !on[z] && !wall[z]) { open[z] = 1; N.push(z) } } E = N } } // 바깥에서 벽 가까이까지
  for (let s = 0; s < w * h; s++) { if (done[s] || on[s] || open[s]) continue; const st = [s], all = []; done[s] = 1; let r0 = 0, g0 = 0, b0 = 0, k0 = 0, cl = 0
    while (st.length) { const j = st.pop(), x = j % w; all.push(j); for (const z of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) { if (z < 0 || z >= w * h) continue; if (on[z]) { const i = ((z / w | 0) + y0) * W + z % w + x0; if (lab[i]) cl++; else { const D = z === j - 1 ? -1 : z === j + 1 ? 1 : z < j ? -W : W; for (let e = 0; e < 5; e++) { const q = i + D * e; if (!lab[q] && cover[q] > 0.97 && hair[q] < 0.3) { k0++; r0 += out[q * 3]; g0 += out[q * 3 + 1]; b0 += out[q * 3 + 2]; break } } } } else if (!done[z] && !open[z]) { done[z] = 1; st.push(z) } } }
    if (all.length < 3 || all.length > 110 * px * px || !cl || k0 < 2) continue
    const m = [r0 / k0, g0 / k0, b0 / k0].map((v, k) => lerp(v, tone[k], 0.15)), M = new Float32Array(w * h), F = new Float32Array(w * h * 3); for (const j of all) M[j] = 1; const soft = box(M, w, h, 1), L = []; for (let j = 0; j < w * h; j++) if (soft[j]) { const i = ((j / w | 0) + y0) * W + j % w + x0, sk = !lab[i] && cover[i] > 0.97 && hair[i] < 0.3; M[j] = sk ? 2 : 1; for (let k = 0; k < 3; k++) F[j * 3 + k] = sk ? out[i * 3 + k] : m[k]; if (!sk) L.push(j) } // 둘레의 반쯤 비치는 화소까지
    for (let it = 0; it < 80; it++) for (let z = 0; z < L.length; z++) { const j = L[it & 1 ? L.length - 1 - z : z], x = j % w; for (let k = 0; k < 3; k++) { let t = 0.02, v = m[k] * 0.02; if (x && M[j - 1]) { v += F[(j - 1) * 3 + k]; t++ } if (x < w - 1 && M[j + 1]) { v += F[(j + 1) * 3 + k]; t++ } if (j >= w && M[j - w]) { v += F[(j - w) * 3 + k]; t++ } if (j < w * (h - 1) && M[j + w]) { v += F[(j + w) * 3 + k]; t++ } F[j * 3 + k] = v / t } }
    for (const j of L) { const i = ((j / w | 0) + y0) * W + j % w + x0, a = 1 - cover[i]; if (a < 0.004) continue; for (let k = 0; k < 3; k++) out[i * 3 + k] = a >= 0.5 || (!lab[i] && hair[i] < 0.3) ? lerp(F[j * 3 + k], out[i * 3 + k], lab[i] ? (1 - a) * 0.5 : 0.08) : clamp(out[i * 3 + k] + (F[j * 3 + k] - back[i * 3 + k]) * a * 0.8); cover[i] = 1 } }
}
