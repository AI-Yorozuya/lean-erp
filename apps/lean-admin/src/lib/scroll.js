import { nextTick } from 'vue'

export async function showFirstError(container) {
  await nextTick()
  container?.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ block: 'center' })
}
