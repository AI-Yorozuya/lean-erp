import { nextTick } from 'vue'

export async function showFirstError() {
  await nextTick()
  document.querySelector('.surface :is([aria-invalid="true"], [role="alert"])')?.scrollIntoView({ block: 'center' })
}
