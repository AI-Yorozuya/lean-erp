<script setup>
// 畫面：編輯內容明細對話框
import { computed, ref, watch } from 'vue'
import { BaseCheckbox, BaseFormDialog, BaseTable } from '@/components/base'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { localTime, money } from '@/lib/format'

const props = defineProps({ logs: { type: Array, required: true }, docName: { type: String, required: true }, comparing: Boolean })
const emit = defineEmits(['compare'])

const COLUMNS = [
  { key: 'pick', label: '', width: '48px', align: 'center', card: 'lead' },
  { key: 'time', label: '異動時間', width: '172px', card: 'title' },
  { key: 'staff_name', label: '編輯人員', width: '110px', card: 'meta' },
  { key: 'action_label', label: '類型', width: '104px', align: 'center', card: 'side' },
  { key: 'summary', label: '說明', minWidth: '360px', grow: true, card: 'text' },
  { key: 'actions', label: '操作', width: '90px', align: 'center' },
]
const DETAIL_COLUMNS = [
  { key: 'target', label: '異動項目', width: '200px', card: 'title' },
  { key: 'kind', label: '類型', width: '90px', align: 'center', card: 'side' },
  { key: 'lines', label: '異動內容', minWidth: '440px', card: 'text' },
]
const VERB = { CREATE: '新增', UPDATE: '修改', DELETE: '刪除' }
const KIND_LABEL = { ADD: '新增', REMOVE: '刪除' }

const find = (log, field) => log.changes.find((c) => !c.item && c.field === field)
function titleOf(log) {
  const status = find(log, '狀態')
  if (log.action === 'STATUS' && status) return `狀態：${status.before} → ${status.after}`
  return `${VERB[log.action] ?? log.action_label}${props.docName}`
}
function totalOf(log) {
  if (log.total === null) return ''
  const moved = log.total_before !== null && log.total_before !== log.total
  return moved ? `${money(log.total_before)} → ${money(log.total)}` : money(log.total)
}
function noteOf(log) {
  if (log.action === 'CANCEL') return `原因：${find(log, `${log.action_label}原因`)?.after ?? '-'}`
  if (log.action !== 'CREATE' && log.action !== 'UPDATE') return ''
  const count = (kind) => log.changes.filter((c) => c.kind === kind).length
  const edited = new Set(log.changes.filter((c) => c.item && c.kind === 'EDIT').map((c) => c.item)).size
  const items = [count('ADD') && `新增 ${count('ADD')}`, edited && `修改 ${edited}`, count('REMOVE') && `刪除 ${count('REMOVE')}`].filter(Boolean).join('、')
  const fields = log.changes.filter((c) => !c.item && !KIND_LABEL[c.kind]).map((c) => c.field)
  return [
    items && `品項：${items}`,
    log.action === 'UPDATE' && fields.length > 0 && `修改${fields.join('、')}`,
    totalOf(log) && `總計 ${totalOf(log)}`,
  ]
    .filter(Boolean)
    .join(' / ')
}
const rows = computed(() => props.logs.map((log) => ({ ...log, title: titleOf(log), note: noteOf(log) })))

const picked = ref([])
watch(
  () => props.logs,
  () => (picked.value = [])
)
const pickable = (row) => row.comparable && (picked.value.length < 2 || picked.value.includes(row.id))
const guide = computed(() => {
  const usable = props.logs.filter((log) => log.comparable).length
  if (usable >= 2) return '勾選兩筆紀錄比對內容'
  return usable < props.logs.length ? '較早的紀錄沒有保存完整內容，無法比對' : '有兩筆以上的紀錄才能比對'
})
const hintOf = (row) => (row.comparable ? (pickable(row) ? '' : '一次比對兩筆') : '這筆紀錄沒有保存完整內容，無法比對')
function pick(id, on) {
  picked.value = on ? [...picked.value, id] : picked.value.filter((other) => other !== id)
}

const open = ref(false)
const selected = ref(null)
function view(row) {
  selected.value = row
  open.value = true
}
const moveOf = (c) => `${c.field} ${c.before || '空白'} → ${c.after || '空白'}`
const details = computed(() => {
  const out = []
  for (const c of selected.value?.changes ?? []) {
    const last = out.at(-1)
    if (KIND_LABEL[c.kind]) out.push({ target: c.item || '品項', kind: KIND_LABEL[c.kind], lines: [c.after || c.before] })
    else if (last?.item === c.item && last.fields && !last.fields.includes(c.field)) {
      last.fields.push(c.field)
      last.lines.push(moveOf(c))
    } else out.push({ item: c.item, target: c.item || '基本資料', kind: '修改', fields: [c.field], lines: [moveOf(c)] })
  }
  return out.map((row, i) => ({ ...row, id: i + 1 }))
})
const facts = computed(() => [
  ['異動時間', localTime(selected.value.time)],
  ['編輯人員', selected.value.staff_name],
  ['類型', selected.value.action_label],
  ['總計', totalOf(selected.value) || '-'],
])
</script>

<template>
  <div class="mb-3 flex items-center justify-end gap-3 text-sm">
    <span class="text-muted-foreground">{{ guide }}</span>
    <Button variant="outline" size="sm" :disabled="picked.length !== 2 || comparing" @click="emit('compare', picked)">比對版本</Button>
  </div>
  <BaseTable :columns="COLUMNS" :data="rows" empty-text="尚無異動紀錄" row-click auto-height @row-click="view">
    <template #pick="{ row, index }">
      <span class="-m-3 inline-flex p-3" :title="hintOf(row)" @click.stop>
        <BaseCheckbox :model-value="picked.includes(row.id)" :disabled="!pickable(row)" @update:model-value="pick(row.id, $event)"><span class="sr-only">勾選第 {{ index + 1 }} 筆</span></BaseCheckbox>
      </span>
    </template>
    <template #time="{ value }"><span class="whitespace-nowrap tabular-nums">{{ localTime(value) }}</span></template>
    <template #action_label="{ value }"><Badge variant="outline">{{ value }}</Badge></template>
    <template #summary="{ row }">
      <span>{{ row.title }}</span>
      <span v-if="row.note" class="ml-3 text-muted-foreground tabular-nums">{{ row.note }}</span>
    </template>
    <template #actions="{ row }">
      <Button variant="outline" size="xs" @click.stop="view(row)">查看</Button>
    </template>
  </BaseTable>

  <BaseFormDialog v-model:open="open" title="編輯內容明細" width="820px" hide-confirm cancel-text="關閉">
    <template v-if="selected">
      <dl class="mb-4 grid grid-cols-[max-content_1fr] md:grid-cols-[max-content_1fr_max-content_1fr] gap-x-4 gap-y-2 text-sm">
        <template v-for="[name, value] in facts" :key="name">
          <dt class="text-muted-foreground">{{ name }}</dt>
          <dd class="tabular-nums">{{ value }}</dd>
        </template>
      </dl>
      <BaseTable :columns="DETAIL_COLUMNS" :data="details">
        <template #lines="{ value }">
          <ul class="space-y-1 py-1.5 tabular-nums">
            <li v-for="(line, i) in value" :key="i" class="break-words whitespace-pre-line">{{ line }}</li>
          </ul>
        </template>
      </BaseTable>
    </template>
  </BaseFormDialog>
</template>
