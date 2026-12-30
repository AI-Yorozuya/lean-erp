import { ref } from 'vue'
import { getHealth } from '@/api'

const RETRY_MS = 5000

const down = ref(false)
let checking = false
let timer = null

async function check() {
  if (checking) return
  checking = true
  clearTimeout(timer)
  try {
    down.value = (await getHealth()).status !== 'ok'
  } catch {
    down.value = true
  } finally {
    checking = false
  }
  if (down.value) timer = setTimeout(check, RETRY_MS)
}

export const useConnection = () => ({ down, check })
