// 手機、平板、桌機：只看寬度，一組斷點全站共用（.agents/skills/intent-driven-design/手機與前台.md 第一節）。
//   手機 < 768：MobileShell（上面一條、下方導覽列、☰ 抽屜），頁面可以另做 XxxMobile.vue
//   平板 768–1023：桌機版面，側欄自動收起
//   桌機 ≥ 1024
// 寬度在模組載入（setup 之前）就量好，不等 onMounted：晚一步才翻成手機，每一頁會掛兩次、每支 API 打兩次。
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
