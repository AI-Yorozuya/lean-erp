import { onBeforeUnmount, ref } from 'vue'

let current = null
let answer = null
const asking = ref(false)

const isUnsaved = () => !!current?.value

export function trackUnsaved(dirty) {
  current = dirty
  onBeforeUnmount(() => {
    if (current === dirty) current = null
  })
}

function reply(leave) {
  asking.value = false
  answer?.(leave)
  answer = null
}

function confirmLeave() {
  reply(false)
  if (!isUnsaved()) return true
  asking.value = true
  return new Promise((resolve) => { answer = resolve })
}

const discard = () => { current = null }

export const useUnsaved = () => ({ asking, isUnsaved, confirmLeave, discard, reply })
