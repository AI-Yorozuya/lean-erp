import { computed, readonly, ref } from 'vue'

export const MOBILE_MAX = 768
export const DESKTOP_MIN = 1024

const width = ref(typeof window === 'undefined' ? DESKTOP_MIN : window.innerWidth)
if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => { width.value = window.innerWidth }, { passive: true })
}

const isMobile = computed(() => width.value < MOBILE_MAX)
const isDesktop = computed(() => width.value >= DESKTOP_MIN)

export function useDevice() {
  return { width: readonly(width), isMobile, isDesktop }
}
