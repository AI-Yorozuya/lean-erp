import { ref } from 'vue'

export const toasts = ref([])
let seq = 0

export function toast(message, kind = 'error', timeout = 4500) {
  const id = ++seq
  toasts.value.push({ id, message, kind })
  setTimeout(() => dismiss(id), timeout)
}

export function dismiss(id) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}
