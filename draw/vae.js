// 사진 ↔ 그림 조각(FLUX.2의 공개 압축기, Apache-2.0). 계산은 이 컴퓨터의 그래픽카드(WebGPU)가 함. 배치는 [세로][가로][칸]
import { head, MAIN } from './klein.js'
const al = (n, a) => Math.ceil(n / a) * a, seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n')
const UN = 'struct U { a: vec4u, b: vec4u }; @group(0) @binding(0) var<uniform> u: U;'
const B = (i, n, t, w) => `@group(0) @binding(${i}) var<storage, ${w ? 'read_write' : 'read'}> ${n}: array<${t}>;`
// u.a: 들어오는 가로·세로, 들어오는 칸/16, 나가는 칸. u.b: 나가는 가로·세로. how: n 그대로, d 절반으로, u 두 배로, 1 한 점씩
const CONV = (how, SG, ctl) => { const k = how === '1' ? 1 : 3, np = how === '1' ? 8 : how === 'd' ? 17 : 10, at = (r, x) => (how === 'd' ? r * 2 + x : r + x)
  const px = (j) => (how === 'd' ? `i32(x0 * 2u) + ${j}` : how === '1' ? `i32(x0) + ${j}` : how === 'u' ? `(i32(x0) + ${j - 1}) >> 1u` : `i32(x0) + ${j - 1}`)
  return `${head(SG, ctl)} ${UN} ${B(1, 'I', 'f16')} ${B(2, 'W', 'f16')} ${B(3, 'Z', 'f16')} ${B(4, 'O', 'f16', 1)}
${MAIN(SG, ctl)} let og = w.z * GR + ex; let x0 = w.x * 8u; let y = w.y; let ow = u.b.x; let iw = i32(u.a.x); let ih = i32(u.a.y); let G = u.a.z; let Ci = G * 16u; let Co = u.a.w; if (y >= u.b.y) { return; }
 ${seq(8, (r) => `var c${r} = 0f;`)} ${seq(np, (j) => `let e${j} = ${px(j)}; let v${j} = ${how === 'u' ? `i32(x0) + ${j - 1} >= 0 && i32(x0) + ${j - 1} < i32(ow)` : `e${j} >= 0 && e${j} < iw`}; let a${j} = u32(clamp(e${j}, 0, iw - 1)) * Ci;`)}
 for (var ky = 0u; ky < ${k}u; ky++) { ${how === 'u' ? `let y1 = i32(y + ky) - 1; if (y1 < 0 || y1 >= i32(u.b.y)) { continue; } let yy = y1 >> 1u;` : how === 'd' ? `let yy = i32(y * 2u + ky); if (yy >= ih) { continue; }` : how === '1' ? `let yy = i32(y);` : `let yy = i32(y + ky) - 1; if (yy < 0 || yy >= ih) { continue; }`}
  var b = u32(yy) * u.a.x * Ci + l; var q = ((og * ${k}u + ky) * G) * ${k * 256}u + l;
  for (var g = 0u; g < G; g++) { ${seq(np, (j) => `let p${j} = select(0h, I[b + a${j}], v${j});`)} ${seq(8, (r) => `var d${r} = 0h;`)}
   ${seq(16, (c) => `{ ${seq(k, (x) => `let w${x} = W[q + ${(c * k + x) * 16}u];`)} ${seq(np, (j) => `let s${j} = subgroupBroadcast(p${j}, ${c}u);`)} ${seq(8, (r) => `d${r} = ${Array.from({ length: k }, (_, x) => `fma(s${at(r, x)}, w${x}, `).join('')}d${r}${')'.repeat(k)};`)} }`)}
   ${seq(8, (r) => `c${r} += f32(d${r});`)} b += 16u; q += ${k * 256}u; } }
 let z = f32(Z[og * 16u + l]); let o = (y * ow + x0) * Co + og * 16u + l; ${seq(8, (r) => `if (x0 + ${r}u < ow && og * 16u < Co) { O[o + ${r}u * Co] = f16(c${r} + z); }`)} }` }
const SRC = (SG, ctl) => ({ cn: CONV('n', SG, ctl), cd: CONV('d', SG, ctl), cu: CONV('u', SG, ctl), c1: CONV('1', SG, ctl),
  // 32무리 고르기: 줄마다 더하고, 모으고, 나눠 씀
  g1: `enable f16; ${UN} ${B(1, 'I', 'f16')} ${B(2, 'T', 'vec2f', 1)} @compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.y >= u.a.y) { return; } let n = u.a.z; var s = vec2f(0); let b = g.y * u.a.x * n * 32u + g.x * n; for (var x = 0u; x < u.a.x; x++) { for (var c = 0u; c < n; c++) { let v = f32(I[b + x * n * 32u + c]); s += vec2f(v, v * v); } } T[g.y * 32u + g.x] = s / f32(u.a.x * n); }`,
  g2: `${UN} ${B(1, 'T', 'vec2f')} ${B(2, 'M', 'vec2f', 1)} @compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) { var s = vec2f(0); for (var y = 0u; y < u.a.y; y++) { s += T[y * 32u + g.x]; } s /= f32(u.a.y); M[g.x] = vec2f(s.x, inverseSqrt(max(s.y - s.x * s.x, 0.0) + 1e-6)); }`,
  g3: `enable f16; ${UN} ${B(1, 'I', 'f16')} ${B(2, 'M', 'vec2f')} ${B(3, 'S', 'f32')} ${B(4, 'O', 'f16', 1)} @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { let C = u.a.z * 32u; if (g.x >= C || g.z >= u.a.y) { return; } for (var k = 0u; k < 8u; k++) { let x = g.y * 8u + k; if (x >= u.a.x) { return; } let i = (g.z * u.a.x + x) * C + g.x; let m = M[g.x / u.a.z]; let v = (f32(I[i]) - m.x) * m.y * S[g.x] + S[C + g.x]; O[i] = f16(select(v, v / (1.0 + exp(-max(v, -80.0))), u.a.w == 1u)); } }`,
  add: `enable f16; ${UN} ${B(1, 'I', 'vec4<f16>')} ${B(2, 'O', 'vec4<f16>', 1)} @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { let i = g.y * 16384u + g.x; if (i < u.a.x) { O[i] += I[i]; } }`,
  att: `enable f16; ${UN} ${B(1, 'Q', 'vec4<f16>')} ${B(2, 'K', 'vec4<f16>')} ${B(3, 'V', 'vec4<f16>')} ${B(4, 'O', 'vec4<f16>', 1)} override n: u32; @compute @workgroup_size(16) fn main(@builtin(global_invocation_id) g: vec3u) { let t = u.a.y + g.x; let N = u.a.x; if (t >= N) { return; } var q: array<vec4f, 128>; for (var i = 0u; i < n; i++) { q[i] = vec4f(Q[t * n + i]) * inverseSqrt(f32(n) * 4.0); } var o: array<vec4f, 128>; var m = -1e9f; var s = 0f;
    for (var k = 0u; k < N; k++) { var d = 0f; for (var i = 0u; i < n; i++) { d += dot(q[i], vec4f(K[k * n + i])); } if (d > m) { let r = exp(m - d); s *= r; for (var i = 0u; i < n; i++) { o[i] *= r; } m = d; } let e = exp(d - m); s += e; for (var i = 0u; i < n; i++) { o[i] += e * vec4f(V[k * n + i]); } } for (var i = 0u; i < n; i++) { O[t * n + i] = vec4<f16>(o[i] / s); } }`,
})
export class Vae {
  constructor(dev) { this.dev = dev; this.pipe = {}; this.T = {}; this.pool = []; this.bytes = 0 }
  /** get(이름) → {s: 모양, d: Float16Array} */
  static async open({ dev, SG, ctl }, names, get) {
    const v = new Vae(dev); v.GR = SG / 16; v.mod = {}; for (const [n, c] of Object.entries(SRC(SG, ctl))) v.mod[n] = dev.createShaderModule({ code: c })
    for (const n of names) { const { s, d } = get(n), m = n.match(/^(.*)\.(weight|bias)$/); if (!m || n.startsWith('bn.')) continue; const t = (v.T[m[1]] ??= {})
      if (m[2] === 'bias') { t.b = d; continue } t.w = d; t.s = s }
    for (const [n, t] of Object.entries(v.T)) { if (t.s.length === 1) { const C = t.s[0], a = new Float32Array(C * 2); a.set(t.w); a.set(t.b, C); v.T[n] = { C, g: v.keep(a) }; continue }
      const Co = t.s[0], Ci = t.s[1], k = t.s[2] ?? 1, co = al(Co, 16), G = al(Ci, 16) / 16, W = new Float16Array(co * G * 16 * k * k), b = new Float16Array(co); b.set(t.b)
      for (let o = 0; o < Co; o++) for (let i = 0; i < Ci; i++) for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) W[((((o >> 4) * k + y) * G + (i >> 4)) * 16 + (i & 15)) * k * 16 + x * 16 + (o & 15)] = t.w[((o * Ci + i) * k + y) * k + x]
      v.T[n] = { Co: co, G, k, w: v.keep(W), b: v.keep(b) } }
    return v
  }
  keep(a) { const b = this.dev.createBuffer({ size: al(a.byteLength, 16), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.dev.queue.writeBuffer(b, 0, a.buffer, a.byteOffset, a.byteLength); this.bytes += a.byteLength; return b }
  async p(n, c = {}) { const key = n + JSON.stringify(c); return (this.pipe[key] ??= await this.dev.createComputePipelineAsync({ layout: 'auto', compute: { module: this.mod[n], entryPoint: 'main', constants: c } })) }
  get(size) { size = al(size, 256); const i = this.pool.findIndex((b) => !b.busy && b.size >= size && b.size < size * 1.3); if (i >= 0) { this.pool[i].busy = 1; return this.pool[i] } this.pool = this.pool.filter((b) => b.busy || b.size < 4e6 || (b.destroy(), false)); const b = this.dev.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); b.busy = 1; this.pool.push(b); return b }
  free(x) { x.b.busy = 0 }
  trim() { for (const b of this.pool) b.destroy(); this.pool = [] }
  async op(n, u, bufs, wg, c) { const p = await this.p(n, c), ub = this.dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.dev.queue.writeBuffer(ub, 0, Uint32Array.from({ length: 8 }, (_, i) => u[i] ?? 0)); const g = this.dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ub } }, ...bufs.map((b, i) => ({ binding: i + 1, resource: { buffer: b } }))] }), e = this.dev.createCommandEncoder(), q = e.beginComputePass(); q.setPipeline(p); q.setBindGroup(0, g); q.dispatchWorkgroups(...wg); q.end(); this.dev.queue.submit([e.finish()]) }
  async conv(n, x, how = 'n', drop = true) { const t = this.T[n], W = how === 'd' ? x.w >> 1 : how === 'u' ? x.w * 2 : x.w, Hh = how === 'd' ? x.h >> 1 : how === 'u' ? x.h * 2 : x.h, o = { w: W, h: Hh, c: t.Co, b: this.get(W * Hh * t.Co * 2) }, name = t.k === 1 ? 'c1' : 'c' + how; await this.op(name, [x.w, x.h, t.G, t.Co, W, Hh], [x.b, t.w, t.b, o.b], [Math.ceil(W / 8), Hh, Math.ceil(t.Co / 16 / this.GR)]); if (drop) this.free(x); await this.beat(W * Hh * t.Co * t.G * 16 * t.k * t.k); return o }
  async norm(n, x, silu, drop) { const t = this.T[n], g = t.C / 32, o = { ...x, b: this.get(x.w * x.h * x.c * 2) }, a = this.get(x.h * 256), m = this.get(256); await this.op('g1', [x.w, x.h, g], [x.b, a], [1, x.h, 1]); await this.op('g2', [x.w, x.h], [a, m], [1, 1, 1]); await this.op('g3', [x.w, x.h, g, silu ? 1 : 0], [x.b, m, t.g, o.b], [Math.ceil(x.c / 64), Math.ceil(x.w / 8), x.h]); a.busy = m.busy = 0; if (drop) this.free(x); return o }
  async add(x, y) { const n = x.w * x.h * x.c / 4; await this.op('add', [n], [y.b, x.b], [256, Math.ceil(n / 16384), 1]); this.free(y); return x }
  async res(n, x) { let h = await this.conv(n + '.conv1', await this.norm(n + '.norm1', x, 1)); h = await this.conv(n + '.conv2', await this.norm(n + '.norm2', h, 1, 1)); if (this.T[n + '.conv_shortcut']) x = await this.conv(n + '.conv_shortcut', x); return this.add(h, x) }
  async mid(n, x) { x = await this.res(n + '.resnets.0', x); const a = n + '.attentions.0', h = await this.norm(a + '.group_norm', x), q = await this.conv(a + '.to_q', h, 'n', false), k = await this.conv(a + '.to_k', h, 'n', false), v = await this.conv(a + '.to_v', h), N = x.w * x.h, o = { ...x, b: this.get(N * x.c * 2) }; for (let t = 0; t < N; t += 512) { await this.op('att', [N, t], [q.b, k.b, v.b, o.b], [32, 1, 1], { n: x.c / 4 }); await this.beat(1e10) } for (const z of [q, k, v]) this.free(z); return this.res(n + '.resnets.1', await this.add(await this.conv(a + '.to_out.0', o), x)) }
  /** 명령이 너무 쌓이지 않게 쉬어 감 */
  async beat(mac) { if ((this.load = (this.load ?? 0) + mac) > 8e9) { this.load = 0; await this.dev.queue.onSubmittedWorkDone(); if (this.stop?.aborted) throw new DOMException('', 'AbortError') } }
  async pull(x) { const s = x.w * x.h * x.c * 2, r = this.dev.createBuffer({ size: s, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = this.dev.createCommandEncoder(); e.copyBufferToBuffer(x.b, 0, r, 0, s); this.dev.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); const o = new Float16Array(r.getMappedRange().slice(0)); r.destroy(); this.free(x); return o }
  put(w, h, c, d) { const b = this.get(w * h * c * 2); this.dev.queue.writeBuffer(b, 0, d.buffer, d.byteOffset, d.byteLength); return { w, h, c, b } }
  /** 사진(RGBA, 가로·세로 16의 배수) → 조각(세로/16 × 가로/16 × 128) */
  async encode({ data, width: w, height: h }) {
    const a = new Float16Array(w * h * 16); for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) a[i * 16 + c] = data[i * 4 + c] / 127.5 - 1
    let x = await this.conv('encoder.conv_in', this.put(w, h, 16, a)); for (let i = 0; i < 4; i++) { for (let j = 0; j < 2; j++) x = await this.res(`encoder.down_blocks.${i}.resnets.${j}`, x); if (i < 3) x = await this.conv(`encoder.down_blocks.${i}.downsamplers.0.conv`, x, 'd') }
    x = await this.conv('quant_conv', await this.conv('encoder.conv_out', await this.norm('encoder.conv_norm_out', await this.mid('encoder.mid_block', x), 1, 1))); const W = x.w, z = await this.pull(x), gw = w >> 4, gh = h >> 4, o = new Float32Array(gw * gh * 128)
    for (let y = 0; y < gh; y++) for (let g = 0; g < gw; g++) for (let c = 0; c < 32; c++) for (let p = 0; p < 4; p++) o[(y * gw + g) * 128 + c * 4 + p] = z[((y * 2 + (p >> 1)) * W + g * 2 + (p & 1)) * 64 + c]; return o
  }
  /** 조각 → 사진(RGBA) */
  async decode(o, gw, gh) {
    const W = gw * 2, a = new Float16Array(W * gh * 2 * 32); for (let y = 0; y < gh; y++) for (let g = 0; g < gw; g++) for (let c = 0; c < 32; c++) for (let p = 0; p < 4; p++) a[((y * 2 + (p >> 1)) * W + g * 2 + (p & 1)) * 32 + c] = o[(y * gw + g) * 128 + c * 4 + p]
    let x = await this.mid('decoder.mid_block', await this.conv('decoder.conv_in', await this.conv('post_quant_conv', this.put(W, gh * 2, 32, a)))); for (let i = 0; i < 4; i++) { for (let j = 0; j < 3; j++) x = await this.res(`decoder.up_blocks.${i}.resnets.${j}`, x); if (i < 3) x = await this.conv(`decoder.up_blocks.${i}.upsamplers.0.conv`, x, 'u') }
    x = await this.conv('decoder.conv_out', await this.norm('decoder.conv_norm_out', x, 1, 1)); const { w, h } = x, z = await this.pull(x), im = new ImageData(w, h); for (let i = 0; i < w * h; i++) { for (let c = 0; c < 3; c++) im.data[i * 4 + c] = (z[i * 16 + c] + 1) * 127.5 + .5; im.data[i * 4 + 3] = 255 } return im
  }
}
