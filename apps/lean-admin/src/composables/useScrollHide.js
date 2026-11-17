import { onBeforeUnmount, ref, watch } from 'vue'

export function useScrollHide(elRef) {
  const hidden = ref(false)
  let last = 0
  let down = 0
  let up = 0
  let idle = null
  let el = null

  function onScroll() {
    const top = el.scrollTop
    const delta = top - last
    last = top
    clearTimeout(idle)
    idle = setTimeout(() => { down = 0; up = 0 }, 150)
    if (el.scrollHeight - top - el.clientHeight < 50) { hidden.value = false; down = 0; return }
    if (Math.abs(delta) < 8) return
    if (delta > 0) {
      down += delta; up = 0
      if (down > 30 && top > 30) hidden.value = true
    } else {
      up -= delta; down = 0
      if (up > 20) hidden.value = false
    }
  }

  function attach(next) {
    if (el) el.removeEventListener('scroll', onScroll)
    el = next
    if (el) { last = el.scrollTop; el.addEventListener('scroll', onScroll, { passive: true }) }
  }

  watch(elRef, attach, { immediate: true })
  onBeforeUnmount(() => { attach(null); clearTimeout(idle) })

  function reset() { hidden.value = false; down = 0; up = 0 }
  return { hidden, reset }
}
