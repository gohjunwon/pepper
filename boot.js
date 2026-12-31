// 처음 한 번만 새로 고쳐 여러 CPU 코어를 쓰는 빠른 방식으로 실행되게 한 뒤 화면을 띄움
const sw = navigator.serviceWorker; let tried = true
try { tried = !!sessionStorage.getItem('iso') } catch { /* 저장 불가: 새로 고치지 않음 */ }
if (sw && location.protocol === 'https:') {
  const r = sw.register('./sw.js').catch(() => null)
  if (!self.crossOriginIsolated && !tried) {
    await Promise.race([r.then(() => sw.controller || new Promise((ok) => sw.addEventListener('controllerchange', ok))), new Promise((ok) => setTimeout(ok, 5000))])
    try { sessionStorage.setItem('iso', '1') } catch { /* 저장 불가 */ }
    if (sw.controller) { location.reload(); await new Promise(() => {}) }
  }
}
await import('./app.js')
