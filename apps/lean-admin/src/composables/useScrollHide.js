// 浮動按鈕往下捲就藏、往上捲就回來（.agents/skills/intent-driven-design/手機與前台.md 第三節）。
// 數字是三套上線系統一起用的那組：
//   小於 8px 的移動不理（手指放上去的雜訊）；往下累計超過 30px（而且不在頂端）就藏；往上累計 20px 就回來；
//   離底 50px 內一定顯示（捲到底要按得到）；停 150ms 累計歸零。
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

  // 換頁籤、換條件時叫它：重新顯示
  function reset() { hidden.value = false; down = 0; up = 0 }
  return { hidden, reset }
}
