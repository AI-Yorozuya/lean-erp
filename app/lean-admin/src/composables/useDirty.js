import { computed, ref } from 'vue'
import { trackUnsaved } from '@/composables/useUnsaved'

export function useDirty(content) {
  const saved = ref(null)
  const current = computed(() => JSON.stringify(content.value))
  const dirty = computed(() => saved.value !== null && current.value !== saved.value)
  trackUnsaved(dirty)
  const markSaved = () => {
    saved.value = current.value
  }
  return { dirty, markSaved }
}
