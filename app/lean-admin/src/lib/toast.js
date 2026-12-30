import { ref } from 'vue'

const ERROR_MS = 4500
const DONE_MS = 2500

export const toasts = ref([])
let seq = 0

function show(message, kind, timeout) {
  const id = ++seq
  toasts.value.push({ id, message, kind })
  setTimeout(() => dismiss(id), timeout)
}
export const toast = (message) => show(message, 'error', ERROR_MS)
export const toastDone = (message) => show(message, 'success', DONE_MS)

export function dismiss(id) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}
