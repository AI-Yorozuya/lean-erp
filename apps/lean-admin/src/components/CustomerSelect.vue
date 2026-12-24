<script setup>
import { inject, ref, watch } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { ChevronDown } from '@lucide/vue'
import { listCustomers } from '@/api'
import { BaseInput } from '@/components/base'
import { Button } from '@/components/ui/button'

defineProps({ modelValue: { type: Number, default: null }, name: { type: String, default: '' }, disabled: Boolean, error: Boolean })
const emit = defineEmits(['select'])
const item = inject('formItem', null)

const open = ref(false)
const search = ref('')
const list = ref([])
const total = ref(0)
const failed = ref(false)

let seq = 0
async function load() {
  const mine = ++seq
  try {
    const res = await listCustomers({ search: search.value.trim(), page_size: 20 })
    if (mine !== seq) return
    list.value = res.results
    total.value = res.count
    failed.value = false
  } catch {
    if (mine === seq) failed.value = true
  }
}
let timer = null
watch(search, () => {
  clearTimeout(timer)
  timer = setTimeout(load, 200)
})
watch(open, (isOpen) => {
  if (!isOpen) return
  search.value = ''
  load()
})
function pick(customer) {
  emit('select', customer)
  open.value = false
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <Button
        :id="item?.id"
        variant="outline"
        :disabled="disabled"
        :aria-describedby="item?.describedBy.value"
        class="h-control w-full justify-between bg-card px-3 font-normal"
        :class="{ 'border-destructive': error, 'text-muted-foreground': !name }"
      >
        <span class="truncate">{{ name || '選客戶' }}</span>
        <ChevronDown class="size-4 shrink-0 opacity-50" />
      </Button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent align="start" :side-offset="4" class="z-50 w-80 rounded-md border bg-popover p-2 text-popover-foreground shadow-md">
        <BaseInput v-model="search" placeholder="搜尋客戶" aria-label="搜尋客戶" autocomplete="off" />
        <div class="scroll-thin mt-2 max-h-64 overflow-y-auto">
          <Button
            v-for="customer in list"
            :key="customer.id"
            variant="ghost"
            class="h-9 w-full justify-start px-2 font-normal"
            :class="{ 'bg-accent': customer.id === modelValue }"
            @click="pick(customer)"
          >
            <span class="truncate">{{ customer.name }}</span>
          </Button>
          <p v-if="failed" class="px-2 py-3 text-sm text-muted-foreground">載入失敗，稍後再試一次</p>
          <p v-else-if="!list.length" class="px-2 py-3 text-sm text-muted-foreground">找不到客戶，先到「客戶」新增</p>
          <p v-else-if="total > list.length" class="px-2 py-2 text-xs text-muted-foreground">還有 {{ total - list.length }} 家，打名稱縮小範圍</p>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
