
function show(el, e) {
  if (el.dataset.rippleOff === 'true') return
  let box = el.querySelector(':scope > .v-ripple-container')
  if (!box) {
    box = document.createElement('span')
    box.className = 'v-ripple-container'
    el.appendChild(box)
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative'
  }
  const rect = el.getBoundingClientRect()
  const x = (e.clientX ?? rect.left + rect.width / 2) - rect.left
  const y = (e.clientY ?? rect.top + rect.height / 2) - rect.top
  const r = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y))
  const wave = document.createElement('span')
  wave.className = 'v-ripple-wave'
  wave.style.width = wave.style.height = `${r * 2}px`
  wave.style.left = `${x - r}px`
  wave.style.top = `${y - r}px`
  box.appendChild(wave)
  wave.dataset.start = String(performance.now())
  requestAnimationFrame(() => requestAnimationFrame(() => wave.classList.add('is-in')))
}

function hide(el) {
  const waves = el.querySelectorAll(':scope > .v-ripple-container > .v-ripple-wave:not(.is-out)')
  waves.forEach((wave) => {
    const wait = Math.max(0, 250 - (performance.now() - Number(wave.dataset.start)))
    setTimeout(() => {
      wave.classList.add('is-out')
      setTimeout(() => wave.remove(), 300)
    }, wait)
  })
}

function bind(el, value) {
  el.dataset.rippleOff = value === false ? 'true' : 'false'
}

export const ripple = {
  mounted(el, { value }) {
    bind(el, value)
    el._rippleDown = (e) => { if (!el.disabled) show(el, e) }
    el._rippleUp = () => hide(el)
    el.addEventListener('pointerdown', el._rippleDown)
    for (const t of ['pointerup', 'pointerleave', 'pointercancel', 'dragstart']) el.addEventListener(t, el._rippleUp)
  },
  updated(el, { value }) {
    bind(el, value)
  },
  unmounted(el) {
    el.removeEventListener('pointerdown', el._rippleDown)
    for (const t of ['pointerup', 'pointerleave', 'pointercancel', 'dragstart']) el.removeEventListener(t, el._rippleUp)
  },
}
