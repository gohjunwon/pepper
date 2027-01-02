// 데스크탑과 노트북에서만 엶. 휴대폰과 태블릿에서는 아무것도 내려받지 않고 안내만 보여 줌
const N = navigator, ua = N.userAgent, pads = N.maxTouchPoints > 1 && (/Mac/.test(N.platform) || (/Linux/.test(N.platform) && !/CrOS/.test(ua) && !matchMedia('(any-pointer:fine)').matches))
if (N.userAgentData?.mobile || N.userAgentData?.platform === 'Android' || /iPhone|iPad|iPod|Android|Mobile|Tablet/i.test(ua.replace(/Tablet PC/g, '')) || pads) {
  const at = location.origin + location.pathname.replace(/index\.html$/, '')
  document.querySelector('#app').innerHTML = `<main class="pconly"><h1>입어봄</h1><h2>컴퓨터에서 열어 주세요</h2><p>입어봄은 데스크탑과 노트북에서 쓰는 사이트입니다. 컴퓨터의 크롬이나 엣지에서 아래 주소를 열어 주세요.</p><p class="at">${at.replace(/^https?:\/\//, '')}</p><button class="btn pin w" type="button">주소 복사</button></main>`
  document.querySelector('.pconly button').onclick = async (e) => { const b = e.currentTarget; try { await N.clipboard.writeText(at); b.textContent = '복사했습니다' } catch { b.textContent = '길게 눌러 주소를 복사해 주세요' } }
  await new Promise(() => {})
}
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
