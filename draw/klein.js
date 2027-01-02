// 새 옷을 입은 전신 사진을 이 컴퓨터의 그래픽카드(WebGPU)로 그림. 공개 모델 FLUX.2 klein 4B(Apache-2.0)의 4비트 판을 씀
// 그물 구조: 그림 조각과 글 조각을 따로 다루는 층 5개 + 함께 다루는 층 20개. 사람·옷 사진 조각은 첫 단계에서 한 번만 계산하고 열쇠·값을 담아 둠
const D = 3072, H = 24, HD = 128, MLP = 18432, al = (n, a) => Math.ceil(n / a) * a, seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\n'), xyzw = 'xyzw'
/** 그래픽카드마다 한 번에 나란히 도는 수(SG)가 달라서, 16칸짜리 계산을 SG/16묶음씩 함께 돌림. l: 묶음 안 자리, e: 몇 번째 묶음 */
export const head = (SG, ctl, more = '') => `enable f16; enable subgroups; ${ctl ? 'enable subgroup_size_control;' : ''} ${more} const GR = ${SG / 16}u;`
export const MAIN = (SG, ctl) => `@compute @workgroup_size(${SG}) ${ctl ? `@subgroup_size(${SG})` : ''} fn main(@builtin(workgroup_id) w: vec3u, @builtin(subgroup_invocation_id) lane: u32) { let l = lane & 15u; let ex = lane >> 4u;`
const UN = 'struct U { a: vec4u, b: vec4u }; @group(0) @binding(0) var<uniform> u: U;'
const B = (i, n, t, w) => `@group(0) @binding(${i}) var<storage, ${w ? 'read_write' : 'read'}> ${n}: array<${t}>;`
/** 32칸씩 묶어 8비트로 줄임. 배율과 합을 함께 적어 둠 */
const PACK = (nb) => `fn emit(i: u32, b: u32, v: array<vec4f, 8>) { var m = 0f; for (var j = 0u; j < 8u; j++) { let q = abs(v[j]); m = max(m, max(max(q.x, q.y), max(q.z, q.w))); } let k = select(127.0 / m, 0.0, m == 0.0); var w: array<u32, 8>; var s = 0i;
  for (var j = 0u; j < 8u; j++) { let q = vec4i(round(v[j] * k)); s += q.x + q.y + q.z + q.w; w[j] = pack4xI8(q); } let p = (i >> 3u) * ${nb}u + b; let a = p * 16u + (i & 7u) * 2u; A[a] = vec4u(w[0], w[1], w[2], w[3]); A[a + 1u] = vec4u(w[4], w[5], w[6], w[7]); S[p * 8u + (i & 7u)] = vec2f(m / 127.0, f32(-8 * s)); }`
const SRC = (SG, ctl) => { const FX = head(SG, ctl, 'requires packed_4x8_integer_dot_product;'), GO = MAIN(SG, ctl); return {
  // 4비트 무게 × 8비트 입력. 행 8개 × 열 16개를 한 번에. Z: 무게 전체의 입력 묶음 수, N: 출력 열 수, nb: 이번에 쓸 입력 묶음 수, u.a.x: 첫 묶음
  mul: `${FX} ${UN} ${B(1, 'A', 'vec4u')} ${B(2, 'S', 'vec2f')} ${B(3, 'W', 'u32')} ${B(4, 'E', 'f16')} ${B(5, 'C', 'f16', 1)} override Z: u32; override N: u32; override nb: u32;
${GO}
 ${seq(8, (r) => `var c${r} = 0f;`)}
 var a = w.x * nb * 16u + l; var s = w.x * nb * 8u + (l & 7u); let y = w.y * GR + ex; var q = (y * Z + u.a.x) * 64u + l; var h = (y * Z + u.a.x) * 16u + l;
 for (var b = 0u; b < nb; b++) { let v = A[a]; let t = S[s]; ${seq(8, (r) => `var i${r} = 0i;`)}
 ${seq(4, (j) => `{ let x = W[q + ${j * 16}u]; let k = x & 0x0f0f0f0fu; let z = (x >> 4u) & 0x0f0f0f0fu; ${seq(8, (r) => `i${r} += dot4I8Packed(subgroupBroadcast(v.${xyzw[j]}, ${r * 2}u), k) + dot4I8Packed(subgroupBroadcast(v.${xyzw[j]}, ${r * 2 + 1}u), z);`)} }`)}
 let e = f32(E[h]); ${seq(8, (r) => `{ let g = subgroupBroadcast(t, ${r}u); c${r} += (f32(i${r}) + g.y) * g.x * e; }`)}
 a += 16u; s += 8u; q += 64u; h += 16u; }
 let p = w.x * 8u * N + y * 16u + l; ${seq(8, (r) => `C[p + ${r}u * N] = f16(c${r});`)} }`,
  // 고르게 한 뒤 조절값으로 늘이고 옮겨 8비트로. u.a: 첫 행, 행 수, 옮김, 늘임
  norm: `${UN} ${B(1, 'X', 'vec4f')} ${B(2, 'M', 'vec4f')} ${B(3, 'A', 'vec4u', 1)} ${B(4, 'S', 'vec2f', 1)} ${PACK(96)}
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.a.y) { return; } let r = (u.a.x + g.x) * 768u; var m = vec4f(0); for (var i = 0u; i < 768u; i++) { m += X[r + i]; } let a = dot(m, vec4f(1)) / 3072.0; var q = vec4f(0); for (var i = 0u; i < 768u; i++) { let d = X[r + i] - a; q += d * d; }
 let s = inverseSqrt(dot(q, vec4f(1)) / 3072.0 + 1e-6); for (var b = 0u; b < 96u; b++) { var v: array<vec4f, 8>; for (var j = 0u; j < 8u; j++) { let i = b * 8u + j; v[j] = (X[r + i] - a) * s * (1.0 + M[u.a.w + i]) + M[u.a.z + i]; } emit(g.x, b, v); } }`,
  // u.a: 읽을 첫 칸, 행 수, 행 사이 칸 수(모두 vec4 단위)
  quant: `enable f16; ${UN} ${B(1, 'Y', 'vec4<f16>')} ${B(2, 'A', 'vec4u', 1)} ${B(3, 'S', 'vec2f', 1)} ${PACK(96)}
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.a.y) { return; } for (var b = 0u; b < 96u; b++) { var v: array<vec4f, 8>; for (var j = 0u; j < 8u; j++) { v[j] = vec4f(Y[u.a.x + g.x * u.a.z + b * 8u + j]); } emit(g.x, b, v); } }`,
  // 앞 절반으로 뒤 절반을 여닫음
  glu: `enable f16; ${UN} ${B(1, 'Y', 'vec4<f16>')} ${B(2, 'A', 'vec4u', 1)} ${B(3, 'S', 'vec2f', 1)} ${PACK(288)}
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.a.y) { return; } for (var b = 0u; b < 288u; b++) { var v: array<vec4f, 8>; for (var j = 0u; j < 8u; j++) { let i = u.a.x + g.x * u.a.z + b * 8u + j; let x = vec4f(Y[i]); v[j] = x / (1.0 + exp(-max(x, vec4f(-80.0)))) * vec4f(Y[i + 2304u]); } emit(g.x, b, v); } }`,
  // u.a: 첫 행, 행 수, 여닫는 값
  add: `enable f16; ${UN} ${B(1, 'X', 'vec4f', 1)} ${B(2, 'M', 'vec4f')} ${B(3, 'Y', 'vec4<f16>')}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.y >= u.a.y) { return; } X[(u.a.x + g.y) * 768u + g.x] += M[u.a.z + g.x] * vec4f(Y[g.y * 768u + g.x]); }`,
  // 질문·열쇠를 고르게 하고 자리 정보를 돌려 넣어 8비트로. u.a: 첫 행(전체), 행 수, 행 사이 vec4 수, 질문 전체 행 수. u.b: 열쇠 첫 번호, 열쇠 수, 고르개 첫 칸
  split: `enable f16; ${UN} ${B(1, 'Y', 'vec4<f16>')} ${B(2, 'G', 'vec4f')} ${B(3, 'R', 'vec4f')} ${B(4, 'Q', 'vec4u', 1)} ${B(5, 'P', 'f32', 1)} ${B(6, 'K', 'u32', 1)}
fn turn(x: vec4f, r: vec4f) -> vec4f { return vec4f(r.x * x.x - r.y * x.y, r.y * x.x + r.x * x.y, r.z * x.z - r.w * x.w, r.w * x.z + r.z * x.w); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.a.y) { return; } let h = g.y; let t = u.a.x + g.x; let o = g.x * u.a.z + h * 32u; var q: array<vec4f, 32>; var k: array<vec4f, 32>; var v: array<vec4f, 32>; var a = 0f; var c = 0f;
 for (var j = 0u; j < 32u; j++) { q[j] = vec4f(Y[o + j]); k[j] = vec4f(Y[o + 768u + j]); v[j] = vec4f(Y[o + 1536u + j]); a += dot(q[j], q[j]); c += dot(k[j], k[j]); } a = inverseSqrt(a / 128.0 + 1e-5); c = inverseSqrt(c / 128.0 + 1e-5); var mq = 0f; var mk = 0f; var mv = 0f;
 for (var j = 0u; j < 32u; j++) { let r = R[t * 32u + j]; q[j] = turn(q[j] * a * G[u.b.z + j], r); k[j] = turn(k[j] * c * G[u.b.z + 32u + j], r); let x = abs(q[j]); let y = abs(k[j]); let z = abs(v[j]); mq = max(mq, max(max(x.x, x.y), max(x.z, x.w))); mk = max(mk, max(max(y.x, y.y), max(y.z, y.w))); mv = max(mv, max(max(z.x, z.y), max(z.z, z.w))); }
 mq = max(mq, 1e-9) / 127.0; mk = max(mk, 1e-9) / 127.0; mv = max(mv, 1e-9) / 127.0; let n = u.b.y; let i = u.b.x + g.x; let kb = (h * (n >> 4u) + (i >> 4u)) * 512u + (i & 15u); let vb = n * 768u + (h * n + i) * 32u; let qb = (h * (u.a.w >> 3u) + (t >> 3u)) * 64u + (t & 7u) * 2u; var w: array<u32, 32>;
 for (var j = 0u; j < 32u; j++) { w[j] = pack4xI8(vec4i(round(q[j] / mq))); K[kb + j * 16u] = pack4xI8(vec4i(round(k[j] / mk))); K[vb + j] = pack4xI8(vec4i(round(v[j] / mv))); } for (var j = 0u; j < 8u; j++) { Q[qb + (j >> 1u) * 16u + (j & 1u)] = vec4u(w[j * 4u], w[j * 4u + 1u], w[j * 4u + 2u], w[j * 4u + 3u]); }
 P[h * u.a.w + t] = mq; let sb = n * 1536u; K[sb + h * n + i] = bitcast<u32>(mk); K[sb + (H + h) * n + i] = bitcast<u32>(mv); } const H = 24u;`,
  // 질문 8개 × 열쇠 16개. 점수는 고르개 탓에 ±68을 넘지 못해, 가장 큰 값을 빼지 않아도 됨. 흔한 최댓값 20을 빼서 16비트로도 촘촘하게 적음. u.a: 첫 질문 묶음(8개씩), 질문 전체 행 수, 열쇠 수, 쓸 첫 열. u.b: 첫 머리, 한 행 길이, 가리개 첫 칸
  score: `${FX} ${UN} ${B(1, 'Q', 'vec4u')} ${B(2, 'P', 'f32')} ${B(3, 'K', 'u32')} ${B(4, 'M', 'f32')} ${B(5, 'C', 'f16', 1)} override QC: u32;
${GO} let h = u.b.x + w.z; let t = u.a.x + w.x; let n = u.a.z; let y = w.y * GR + ex; ${seq(8, (r) => `var i${r} = 0i;`)} var q = (h * (u.a.y >> 3u) + t) * 64u + l; var k = (h * (n >> 4u) + y) * 512u + l;
 for (var p = 0u; p < 4u; p++) { let v = Q[q]; ${seq(8, (j) => `{ let z = K[k + ${j * 16}u]; ${seq(8, (r) => `i${r} += dot4I8Packed(subgroupBroadcast(v.${xyzw[j & 3]}, ${r * 2 + (j >> 2)}u), z);`)} }`)} q += 16u; k += 128u; }
 let c = y * 16u + l; let e = bitcast<f32>(K[n * 1536u + h * n + c]) * 0.08838834765; let on = M[u.b.z + c] > 0.0; let s = P[h * u.a.y + t * 8u + (l & 7u)]; let o = (w.z * QC + w.x * 8u) * u.b.y + u.a.w + c; ${seq(8, (r) => `let v${r} = f16(select(-9999f, f32(i${r}) * e * subgroupBroadcast(s, ${r}u) - 20.0, on));`)} if (c < n) { ${seq(8, (r) => `C[o + ${r}u * u.b.y] = v${r};`)} } }`,
  // 비율 × 값. u.a: 첫 질문 행, 앞 열쇠 수, 뒤 열쇠 수, 첫 머리
  blend: `${FX} ${UN} ${B(1, 'C', 'f16')} ${B(2, 'K', 'u32')} ${B(3, 'L', 'u32')} ${B(4, 'O', 'vec4<f16>', 1)} override QC: u32;
${GO} let h = u.a.w + w.z; let N = u.a.y + u.a.z; let y0 = w.y * GR + ex; ${seq(8, (r) => `var c${r} = vec4f(0); var z${r} = 0f;`)} var s = (w.z * QC + w.x * 8u) * N + l;
 ${[['K', 'u.a.y'], ['L', 'u.a.z']].map(([K, n]) => `{ let n = ${n}; var v = n * 768u + h * n * 32u + y0 * 16u + l; var e = n * 1536u + (${H}u + h) * n + l; for (var g = 0u; g < n; g += 16u) { let a = bitcast<f32>(${K}[e]); ${seq(8, (r) => `let p${r} = exp(f32(C[s + ${r}u * N])); z${r} += p${r}; let s${r} = p${r} * a;`)}
 ${seq(16, (k) => `{ let y = vec4f(unpack4xI8(${K}[v + ${k * 32}u])); ${seq(8, (r) => `c${r} = fma(vec4f(subgroupBroadcast(s${r}, ${k}u)), y, c${r});`)} }`)}
 s += 16u; v += 512u; e += 16u; } }`).join('\n')}
 let o = (u.a.x + w.x * 8u) * 768u + h * 32u + y0 * 16u + l; ${seq(8, (r) => `let w${r} = vec4<f16>(c${r} * f32(GR) / subgroupAdd(z${r}));`)} if (y0 < 2u) { ${seq(8, (r) => `O[o + ${r * 768}u] = w${r};`)} } }`,
  // 첫 층과 끝 층은 줄이지 않은 무게로. I: 입력 칸, N: 출력 칸
  lin: `${UN} ${B(1, 'Y', 'vec4f')} ${B(2, 'W', 'vec4f')} ${B(3, 'O', 'vec4f', 1)} override I: u32; override N: u32;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= N / 4u || g.y >= u.a.y) { return; } var c = vec4f(0); let y = (u.a.x + g.y) * (I / 4u); let w = g.x * I; let n = I / 4u; for (var i = 0u; i < n; i++) { let v = Y[y + i]; c += vec4f(dot(v, W[w + i]), dot(v, W[w + n + i]), dot(v, W[w + 2u * n + i]), dot(v, W[w + 3u * n + i])); } O[(u.a.z + g.y) * (N / 4u) + g.x] = c; }`,
  flat: `${UN} ${B(1, 'X', 'vec4f')} ${B(2, 'M', 'vec4f')} ${B(3, 'O', 'vec4f', 1)}
@compute @workgroup_size(32) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x >= u.a.y) { return; } let r = (u.a.x + g.x) * 768u; var m = vec4f(0); for (var i = 0u; i < 768u; i++) { m += X[r + i]; } let a = dot(m, vec4f(1)) / 3072.0; var q = vec4f(0); for (var i = 0u; i < 768u; i++) { let d = X[r + i] - a; q += d * d; }
 let s = inverseSqrt(dot(q, vec4f(1)) / 3072.0 + 1e-6); for (var i = 0u; i < 768u; i++) { O[g.x * 768u + i] = (X[r + i] - a) * s * (1.0 + M[u.a.w + i]) + M[u.a.z + i]; } }`,
} }
/** 무게 이름과 GGUF 이름 */
export const TENSORS = [...Array.from({ length: 5 }, (_, i) => ['img', 'txt'].flatMap((s) => [[`d${i}.${s}.qkv`, `double_blocks.${i}.${s}_attn.qkv.weight`, 9216, D], [`d${i}.${s}.o`, `double_blocks.${i}.${s}_attn.proj.weight`, D, D], [`d${i}.${s}.m1`, `double_blocks.${i}.${s}_mlp.0.weight`, MLP, D], [`d${i}.${s}.m2`, `double_blocks.${i}.${s}_mlp.2.weight`, D, MLP / 2]])).flat(),
  ...Array.from({ length: 20 }, (_, i) => [[`s${i}.a`, `single_blocks.${i}.linear1.weight`, 9216 + MLP, D], [`s${i}.o`, `single_blocks.${i}.linear2.weight`, D, D + MLP / 2]]).flat()]
/** GGUF Q4_0 배치를 곱셈에 맞는 배치로. 돌려주는 값: 배율(f16)이 앞, 4비트 무게가 뒤 */
export function arrange(buf, off, O, I) {
  const u = new Uint16Array(buf, off, (O * I / 32) * 9), nb = I / 32, E = new Uint16Array(O * nb), W = new Uint32Array(O * nb * 4); let p = 0
  for (let o = 0; o < O; o++) { let g = (o >> 4) * nb, l = o & 15, e = g * 16 + l, q = g * 64 + l; for (let b = 0; b < nb; b++, p += 9, e += 16, q += 64) { E[e] = u[p]; W[q] = u[p + 1] | (u[p + 2] << 16); W[q + 16] = u[p + 3] | (u[p + 4] << 16); W[q + 32] = u[p + 5] | (u[p + 6] << 16); W[q + 48] = u[p + 7] | (u[p + 8] << 16) } }
  return { E, W }
}
export function rope(ids) { const o = new Float32Array(al(ids.length, 16) * 128); ids.forEach((p, t) => { for (let a = 0; a < 4; a++) for (let j = 0; j < 16; j++) { const x = p[a] / 2000 ** (j / 16), i = t * 128 + a * 32 + j * 2; o[i] = Math.cos(x); o[i + 1] = Math.sin(x) } }); return o }

export async function able() {
  const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null); if (!a) return { ok: false, why: '이 브라우저에서는 그래픽 계산(WebGPU)을 쓸 수 없습니다.' }
  const i = a.info ?? {}, lo = i.subgroupMinSize, hi = i.subgroupMaxSize, ctl = a.features.has('subgroup-size-control'), sizes = (ctl ? [16, 32, 64] : [32, 16, 64]).filter((n) => n >= lo && n <= hi), SG = sizes[0], no = (need) => ({ ok: false, why: '이 그래픽카드에는 그리기에 필요한 계산 기능이 없습니다.', need })
  if (!a.features.has('shader-f16') || !a.features.has('subgroups') || !navigator.gpu.wgslLanguageFeatures.has('packed_4x8_integer_dot_product')) return no('f16·subgroups'); if (!SG) return no(`SG ${lo}~${hi}`); if (i.isFallbackAdapter || /swiftshader|llvmpipe/i.test([i.architecture, i.description].join())) return { ok: false, why: '이 기기에서 그래픽카드를 찾지 못했습니다.', soft: true, a, SG, sizes, ctl }
  if (a.limits.maxBufferSize < 2 ** 28 || a.limits.maxStorageBufferBindingSize < 2 ** 27) return no('buffer'); return { ok: true, a, SG, sizes, ctl } // sizes: 한꺼번에 도는 수로 해 볼 만한 것들. 고를 수 없는 기기(맥 등)에서는 확인 문제를 풀어 맞는 것을 찾음
}
export class Klein {
  constructor(dev) { this.dev = dev; this.pipe = {}; this.T = {}; this.bytes = 0 }
  static async open({ a, SG, ctl }) {
    const L = a.limits, dev = await a.requestDevice({ requiredFeatures: ['shader-f16', 'subgroups', ...(ctl ? ['subgroup-size-control'] : [])], requiredLimits: { maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 2 ** 30), maxBufferSize: Math.min(L.maxBufferSize, 2 ** 30), maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize } }), k = new Klein(dev); k.GR = SG / 16; k.SG = SG; k.ctl = ctl
    dev.lost.then((i) => { k.dead = i.message || '그래픽카드 연결이 끊겼습니다.' }); dev.addEventListener('uncapturederror', (e) => { k.bad ??= e.error.message }); k.mod = {}; for (const [n, c] of Object.entries(SRC(SG, ctl))) k.mod[n] = dev.createShaderModule({ code: c }); return k
  }
  async p(n, c = {}) { const key = n + JSON.stringify(c); return (this.pipe[key] ??= await this.dev.createComputePipelineAsync({ layout: 'auto', compute: { module: this.mod[n], entryPoint: 'main', constants: c } })) }
  buf(size, data) { const b = this.dev.createBuffer({ size: al(size, 16), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }); this.bytes += size; if (data) for (let o = 0; o < data.byteLength; o += 2 ** 25) this.dev.queue.writeBuffer(b, o, data.buffer, data.byteOffset + o, Math.min(2 ** 25, data.byteLength - o)); return b }
  weight(n, O, I, E, W) { this.T[n] = { O, I, e: this.buf(E.byteLength, E), w: this.buf(W.byteLength, W) } }
  /** 고정 값: {xe, fl, 'd0.in', …} Float32Array */
  fixed(c) { this.C = {}; for (const [k, v] of Object.entries(c)) this.C[k] = this.buf(v.byteLength, v) }

  /** o: { gh, gw, txt(글 조각 수), refs: [{h,w}], causal: 참고 사진끼리만 봄, refMod: [두 갈래 층, 한 갈래 층]에서 참고 사진에 시각 0 조절값을 씀 } */
  async plan(o) {
    const key = JSON.stringify(o); if (this.key === key) return; this.key = key; for (const b of Object.values(this.B ?? {})) { this.bytes -= b.size; b.destroy() } this.B = {}; for (const b of this.cache ?? []) { this.bytes -= b.size; b.destroy() }
    const QC = o.QC ?? 512, HC = o.HC ?? 4, RB = o.RB ?? 256, img = o.gh * o.gw, I = al(img, 16), T = al(o.txt, 16), nr = o.refs.reduce((s, r) => s + r.h * r.w, 0), R = al(nr, 16), cur = I + T, all = cur + R; Object.assign(this, { o, img, I, TX: T, nr, R, cur, all, QC, HC, RB })
    const ids = Array(all).fill([0, 0, 0, 0]), ok = new Float32Array(all * 2); for (let i = 0; i < img; i++) { ids[i] = [0, (i / o.gw) | 0, i % o.gw, 0]; ok[i] = 1 } for (let i = 0; i < o.txt; i++) { ids[I + i] = [0, 0, 0, i]; ok[I + i] = 1 } let q = cur; o.refs.forEach((r, k) => { for (let i = 0; i < r.h * r.w; i++, q++) { ids[q] = [10 + 10 * k, (i / r.w) | 0, i % r.w, 0]; ok[q] = 1 } }); ok.set(ok.subarray(cur, all), all + cur)
    const b = this.B = { rope: this.buf(all * 512, rope(ids)), ok: this.buf(ok.byteLength, ok), x: this.buf(all * D * 4), mod: this.buf(34 * D * 4), a: this.buf(RB * MLP / 2), s: this.buf(RB * 288 * 8), c: this.buf(RB * (9216 + MLP) * 2), q: this.buf(all * D), qs: this.buf(all * H * 4), k: this.buf(cur * (D * 2 + H * 8)), p: this.buf(QC * HC * all * 2), o: this.buf(all * D * 2), in: this.buf(al(Math.max(img, nr), 16) * 128 * 4), f: this.buf(RB * D * 4), out: this.buf(I * 128 * 4) }
    this.cache = Array.from({ length: 25 }, () => this.buf(R * (D * 2 + H * 8))); this.back?.destroy(); this.back = this.dev.createBuffer({ size: I * 128 * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
    const mul = (O, Z, nb) => this.p('mul', { N: O, Z, nb }), P = { qkv: await mul(9216, 96, 96), lin1: await mul(9216 + MLP, 96, 96), m1: await mul(MLP, 96, 96), m2: await mul(D, 288, 288), o: await mul(D, 96, 96), so: await mul(D, 384, 96), sm: await mul(D, 384, 288) }; for (const n of ['norm', 'quant', 'glu', 'add', 'split', 'flat']) P[n] = await this.p(n); for (const n of ['score', 'blend']) P[n] = await this.p(n, { QC }); P.xe = await this.p('lin', { I: 128, N: D }); P.fl = await this.p('lin', { I: D, N: 128 })
    const GR = this.GR, U = [], uni = (...v) => { U.push(Uint32Array.from({ length: 8 }, (_, i) => v[i] ?? 0)); return (U.length - 1) * 256 }
    const build = (rows) => { const ops = [], op = (p, u, bufs, wg, mac = 0, tag = '') => ops.push({ p: P[p], k: p, u, bufs, wg, mac }), cut = (name) => ops.push({ cut: name }), m4 = (k) => k * 768
      const chunks = (a, z) => { const r = []; for (let i = a; i < z; i += RB) r.push([i, Math.min(RB, z - i)]); return r }
      const mm = (p, t, n, nb, b0 = 0) => op(p, uni(b0), [b.a, b.s, t.w, t.e, b.c], [n / 8, t.O / 16 / GR, 1], n * t.O * nb * 32)
      const qkv = (r, n, ns, off, width, layer) => { const ref = r >= cur; op('split', uni(r, n, width / 4, rows, ref ? r - cur : r, ref ? R : cur, off), [b.c, this.C[ns], b.rope, b.q, b.qs, ref ? this.cache[layer] : b.k], [Math.ceil(n / 64), H, 1]) }
      const attn = (layer) => { const kr = this.cache[layer]; for (let q = 0; q < rows; q += QC) { const ref = q >= cur, n = Math.min(QC, (q < cur ? cur : rows) - q), mask = ref && o.causal ? all : 0; for (let h = 0; h < H; h += HC) { const hc = Math.min(HC, H - h); op('score', uni(q / 8, rows, cur, 0, h, all, mask), [b.q, b.qs, b.k, b.ok, b.p], [n / 8, Math.ceil(cur / 16 / GR), hc], n * cur * hc * HD); op('score', uni(q / 8, rows, R, cur, h, all, mask + cur), [b.q, b.qs, kr, b.ok, b.p], [n / 8, Math.ceil(R / 16 / GR), hc], n * R * hc * HD); op('blend', uni(q, cur, R, h), [b.p, b.k, kr, b.o], [n / 8, Math.ceil(2 / GR), hc], n * all * hc * HD) } if (q < cur && q + QC > cur) q = cur - QC } }
      // 조각 내기
      op('xe', uni(0, img, 0), [b.in, this.C.xe, b.x], [12, img, 1]); cut('in'); if (rows > cur) { ops.push({ ref: 1 }); op('xe', uni(0, nr, cur), [b.in, this.C.xe, b.x], [12, nr, 1]); cut('ref') }
      const parts = [...chunks(0, I), ...chunks(I, cur), ...chunks(cur, rows)]
      for (let i = 0; i < 5; i++) { const nm = (r) => (r >= I && r < cur ? 'txt' : 'img'), m = (r, k) => m4((nm(r) === 'txt' ? 6 : r >= cur && o.refMod[0] ? 17 : 0) + k)
        for (const [r, n] of parts) { const s = nm(r), t = this.T[`d${i}.${s}.qkv`]; op('norm', uni(r, n, m(r, 0), m(r, 1)), [b.x, b.mod, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('qkv', t, n, 96); qkv(r, n, `d${i}.${s[0]}n`, 0, 9216, i) } cut('dq' + i); attn(i); cut('da' + i)
        for (const [r, n] of parts) { const s = nm(r), t = this.T; op('quant', uni(r * 768, n, 768), [b.o, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('o', t[`d${i}.${s}.o`], n, 96); op('add', uni(r, n, m(r, 2)), [b.x, b.mod, b.c], [12, n, 1]); op('norm', uni(r, n, m(r, 3), m(r, 4)), [b.x, b.mod, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('m1', t[`d${i}.${s}.m1`], n, 96); op('glu', uni(0, n, MLP / 4), [b.c, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('m2', t[`d${i}.${s}.m2`], n, 288); op('add', uni(r, n, m(r, 5)), [b.x, b.mod, b.c], [12, n, 1]) } cut('d' + i) }
      const whole = [...chunks(0, cur), ...chunks(cur, rows)]
      for (let i = 0; i < 20; i++) { const m = (r, k) => m4((r >= cur && o.refMod[1] ? 17 : 0) + 12 + k), t = this.T
        for (const [r, n] of whole) { op('norm', uni(r, n, m(r, 0), m(r, 1)), [b.x, b.mod, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('lin1', t[`s${i}.a`], n, 96); qkv(r, n, `s${i}.n`, 0, 9216 + MLP, 5 + i); op('glu', uni(2304, n, (9216 + MLP) / 4), [b.c, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('sm', t[`s${i}.o`], n, 288, 96); op('add', uni(r, n, m(r, 2)), [b.x, b.mod, b.c], [12, n, 1]) } cut('sq' + i); attn(5 + i); cut('sa' + i)
        for (const [r, n] of whole) { op('quant', uni(r * 768, n, 768), [b.o, b.a, b.s], [Math.ceil(n / 32), 1, 1]); mm('so', t[`s${i}.o`], n, 96); op('add', uni(r, n, m(r, 2)), [b.x, b.mod, b.c], [12, n, 1]) } cut('s' + i) }
      for (const [r, n] of chunks(0, I)) { op('flat', uni(r, n, m4(15), m4(16)), [b.x, b.mod, b.f], [Math.ceil(n / 32), 1, 1]); op('fl', uni(0, n, r), [b.f, this.C.fl, b.out], [1, n, 1]) } cut('out'); return ops }
    this.first = build(all); this.next = build(cur); const big = new Uint8Array(U.length * 256); U.forEach((v, i) => big.set(new Uint8Array(v.buffer), i * 256)); this.ub?.destroy(); this.ub = this.dev.createBuffer({ size: big.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.dev.queue.writeBuffer(this.ub, 0, big)
    for (const x of [...this.first, ...this.next]) if (x.p) x.g = this.dev.createBindGroup({ layout: x.p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.ub, offset: x.u, size: 32 } }, ...x.bufs.map((z, i) => ({ binding: i + 1, resource: { buffer: z } }))] })
    if (this.bad) throw new Error(this.bad)
  }
  /** 한 단계. x: 그림(img×128), first면 refs(nr×128)·txt(글 조각 수×3072)도. mod: 17×3072(뒤에 시각 0 조절값 17×3072) */
  async step({ x, mod, refs, txt, first, tell, stop, watch, budget = 12e9 }) {
    const Q = this.dev.queue, ops = first ? this.first : this.next, b = this.B, total = ops.reduce((s, o) => s + (o.mac ?? 0), 0); Q.writeBuffer(b.in, 0, x); Q.writeBuffer(b.mod, 0, mod)
    let e = this.dev.createCommandEncoder(), q = null, mac = 0, done = 0; const flying = [], flush = async (wait) => { q?.end(); q = null; Q.submit([e.finish()]); e = this.dev.createCommandEncoder(); done += mac; mac = 0; flying.push(Q.onSubmittedWorkDone()); while (flying.length > (wait ? 0 : 2)) await flying.shift(); if (this.dead) throw new Error(this.dead); if (this.bad) throw new Error(this.bad); if (stop?.aborted) throw new DOMException('', 'AbortError'); tell?.(done / total) }
    for (const [f, z] of [[this.img, this.I], [this.I + this.o.txt, this.cur], ...(first ? [[this.cur + this.nr, this.all]] : [])]) if (z > f) Q.writeBuffer(b.x, f * D * 4, new Float32Array((z - f) * D)) // 자리 채우기 행은 비움
    Q.writeBuffer(b.x, this.I * D * 4, txt)
    for (const o of ops) { if (o.ref) { await flush(true); Q.writeBuffer(b.in, 0, refs); continue } if (o.cut) { if (watch?.[o.cut]) { await flush(true); await watch[o.cut](this) } continue } if (mac > budget) await flush(); q ??= e.beginComputePass(); q.setPipeline(o.p); q.setBindGroup(0, o.g); q.dispatchWorkgroups(...o.wg); mac += o.mac }
    q?.end(); q = null; e.copyBufferToBuffer(b.out, 0, this.back, 0, this.back.size); await flush(true); await this.back.mapAsync(GPUMapMode.READ); const r = new Float32Array(this.back.getMappedRange()).slice(0, this.img * 128); this.back.unmap(); return r
  }
  async read(b, off, size) { const r = this.dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = this.dev.createCommandEncoder(); e.copyBufferToBuffer(b, off, r, 0, size); this.dev.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); const o = r.getMappedRange().slice(0); r.destroy(); return o }
  /** 그림을 풀기 전에 담아 둔 열쇠·값을 비워 메모리를 내놓음 */
  rest() { for (const b of [...Object.values(this.B ?? {}), ...(this.cache ?? [])]) { this.bytes -= b.size; b.destroy() } this.B = {}; this.cache = []; this.key = null }
  close() { this.dev.destroy() }
}
