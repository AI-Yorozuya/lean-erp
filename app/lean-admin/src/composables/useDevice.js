import { computed, ref } from 'vue'

const MOBILE_MAX = 768
const DESKTOP_MIN = 1024

const width = ref(window.innerWidth)
window.addEventListener('resize', () => { width.value = window.innerWidth }, { passive: true })

const isMobile = computed(() => width.value < MOBILE_MAX)
const isDesktop = computed(() => width.value >= DESKTOP_MIN)

export function useDevice() {
  return { isMobile, isDesktop }
}
