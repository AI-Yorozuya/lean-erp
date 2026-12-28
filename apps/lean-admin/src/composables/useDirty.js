import { computed, ref } from 'vue'

export function useDirty(content) {
  const saved = ref('')
  const current = computed(() => JSON.stringify(content.value))
  const dirty = computed(() => current.value !== saved.value)
  const markSaved = () => {
    saved.value = current.value
  }
  return { dirty, markSaved }
}
