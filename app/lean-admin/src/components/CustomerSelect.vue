<script setup>
// 畫面：選擇客戶對話框
import { inject, ref } from 'vue'
import { Plus, Search } from '@lucide/vue'
import { listCustomers } from '@/api'
import { Button } from '@/components/ui/button'
import CustomerCreateDialog from '@/components/CustomerCreateDialog.vue'
import PickerDialog from '@/components/PickerDialog.vue'
import { LOCKED } from '@/lib/field'

defineProps({ name: { type: String, default: '' }, disabled: Boolean, error: Boolean })
const emit = defineEmits(['select'])
const item = inject('formItem', null)

const columns = [
  { key: 'name', label: '名稱', minWidth: '200px', card: 'title' },
  { key: 'tax_id', label: '統編', width: '120px', card: 'meta' },
  { key: 'contact', label: '聯絡人', width: '130px', card: 'text' },
  { key: 'phone', label: '電話', width: '160px', card: 'text' },
]
const open = ref(false)
const lastSearch = ref('')
const creating = ref({ open: false, name: '' })
function choose() {
  lastSearch.value = ''
  open.value = true
}
function create(name) {
  open.value = false
  creating.value = { open: true, name }
}
function backToList() {
  if (!creating.value.open) return
  lastSearch.value = creating.value.name
  creating.value.open = false
  open.value = true
}
function created(customer) {
  creating.value.open = false
  open.value = false
  emit('select', customer)
}
</script>

<template>
  <Button
    :id="item?.id"
    variant="outline"
    :disabled="disabled"
    :aria-describedby="item?.describedBy.value"
    class="w-full justify-between px-3 font-normal"
    :class="[error ? 'border-destructive' : 'border-input', !name && 'text-muted-foreground', LOCKED]"
    @click="choose"
  >
    <span class="truncate">{{ name || '選擇客戶' }}</span>
    <Search class="size-4 shrink-0 opacity-60" />
  </Button>
  <PickerDialog
    v-model:open="open"
    title="選擇客戶"
    search-label="搜尋客戶"
    placeholder="名稱、統編、聯絡人、電話"
    empty-text="找不到客戶"
    :initial-search="lastSearch"
    :columns="columns"
    :fetcher="listCustomers"
    @select="emit('select', $event)"
  >
    <template #actions="{ search }">
      <Button variant="outline" class="h-control" @click="create(search)"><Plus class="size-4" />新增客戶</Button>
    </template>
  </PickerDialog>
  <CustomerCreateDialog :open="creating.open" :name="creating.name" @update:open="backToList" @created="created" />
</template>
