<script setup>
// 畫面：關帳、重開關帳對話框
import { ref } from 'vue'
import { closeMonth, getClosings, reopenMonth } from '@/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BaseConfirmDialog, BaseFormDialog, BaseFormGrid, BaseFormItem, BasePageCard, BasePageTitle, BaseTable, BaseTextarea, BaseTitleCard } from '@/components/base'
import { useAction } from '@/composables/useAction'
import { errorText } from '@/lib/errors'
import { localTime, money } from '@/lib/format'
import { pageReady } from '@/lib/pageReady'
import { canBook, isBoss, monthText } from '@/lib/receivable'

const books = canBook()
const boss = isBoss()
const { busy, run } = useAction()

const months = ref([])
const events = ref([])
const failed = ref('')
function show(found) {
  months.value = found.months.map((m) => ({ ...m, id: m.month }))
  events.value = found.events.map((e, i) => ({ ...e, id: i }))
}
async function load() {
  try {
    show(await getClosings())
  } catch (err) {
    failed.value = errorText(err, '載入失敗，重新整理再試一次')
  }
}
const loaded = load()

const closing = ref({ open: false, row: null })
async function close() {
  const ok = await run(async () => show(await closeMonth(closing.value.row.month)), '已關帳')
  if (ok) closing.value.open = false
}
const reopening = ref({ open: false, row: null, reason: '', error: '' })
async function reopen() {
  const d = reopening.value
  const reason = d.reason.trim()
  d.error = reason ? '' : '重開要填原因'
  if (!reason) return
  const ok = await run(async () => show(await reopenMonth(d.row.month, reason)), '已重開')
  if (ok) d.open = false
}

const columns = [
  { key: 'month', label: '月份', width: '130px', fixed: 'left', card: 'title' },
  { key: 'closed', label: '狀態', width: '96px', align: 'center', card: 'side' },
  { key: 'notes', label: '銷貨單', width: '84px', align: 'right', card: 'meta' },
  { key: 'shipped', label: '出貨金額', width: '130px', align: 'right' },
  { key: 'received', label: '已收', width: '130px', align: 'right' },
  { key: 'unpaid', label: '未收', width: '130px', align: 'right' },
  { key: 'closed_by', label: '關帳人員', minWidth: '110px' },
  { key: 'closed_at', label: '關帳時間', width: '160px' },
  ...(books ? [{ key: 'actions', label: '操作', width: '96px', align: 'center', fixed: 'right' }] : []),
]
const eventColumns = [
  { key: 'time', label: '時間', width: '160px', card: 'meta' },
  { key: 'month', label: '月份', width: '130px', card: 'title' },
  { key: 'action_label', label: '動作', width: '96px', align: 'center', card: 'side' },
  { key: 'staff_name', label: '人員', width: '130px', card: 'meta' },
  { key: 'reason', label: '原因', minWidth: '200px', card: 'text' },
]

await pageReady(loaded)
</script>

<template>
  <div class="space-y-4">
    <BasePageTitle title="關帳" />

    <BasePageCard class="pb-[13px]">
      <p class="mb-3 text-sm text-muted-foreground">關了的月份，銷貨單和收款單不能新增、修改、作廢；要改就記在還沒關的月份。要照月份順序關，重開只能開最後關的那個月。</p>
      <BaseTable :columns="columns" :data="months" max-height="520px" :empty-text="failed || '沒有月份'">
        <template #month="{ value }"><span class="font-medium tabular-nums">{{ monthText(value) }}</span></template>
        <template #closed="{ value }"><Badge :variant="value ? 'success' : 'outline'">{{ value ? '已關帳' : '未關帳' }}</Badge></template>
        <template #notes="{ value }"><span class="tabular-nums">{{ value }} 張</span></template>
        <template #shipped="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #received="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #unpaid="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #closed_by="{ value }"><span :class="!value && 'text-muted-foreground'">{{ value || '-' }}</span></template>
        <template #closed_at="{ value }"><span class="tabular-nums" :class="!value && 'text-muted-foreground'">{{ value ? localTime(value) : '-' }}</span></template>
        <template #actions="{ row }">
          <Button v-if="row.can_close" size="sm" variant="outline" class="min-w-17" :aria-label="`${monthText(row.month)} 關帳`" @click="closing = { open: true, row }">關帳</Button>
          <Button v-else-if="row.can_reopen && boss" size="sm" variant="outline" class="min-w-17" :aria-label="`${monthText(row.month)} 重開`" @click="reopening = { open: true, row, reason: '', error: '' }">重開</Button>
        </template>
      </BaseTable>
    </BasePageCard>

    <BaseTitleCard title="關帳紀錄">
      <BaseTable :columns="eventColumns" :data="events" max-height="360px" empty-text="還沒有關過帳">
        <template #time="{ value }"><span class="whitespace-nowrap tabular-nums">{{ localTime(value) }}</span></template>
        <template #month="{ value }"><span class="tabular-nums">{{ monthText(value) }}</span></template>
        <template #action_label="{ value }"><Badge variant="outline">{{ value }}</Badge></template>
        <template #reason="{ value }"><span :class="!value && 'text-muted-foreground'">{{ value || '-' }}</span></template>
      </BaseTable>
    </BaseTitleCard>

    <BaseConfirmDialog
      v-model:open="closing.open"
      title="關帳"
      :message="`${monthText(closing.row?.month)} 關帳後，這個月和之前的銷貨單、收款單都不能新增、修改、作廢。`"
      confirm-text="關帳"
      :loading="busy"
      @confirm="close"
    />
    <BaseFormDialog v-model:open="reopening.open" :title="`重開 ${monthText(reopening.row?.month)}`" confirm-text="重開" :loading="busy" width="460px" @confirm="reopen">
      <p class="mb-4 text-sm text-muted-foreground">重開後這個月的單據可以再改，改完要再關一次。</p>
      <BaseFormGrid>
        <BaseFormItem label="原因" required :error="reopening.error"><BaseTextarea v-model="reopening.reason" :rows="2" maxlength="200" aria-label="重開原因" /></BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
  </div>
</template>
