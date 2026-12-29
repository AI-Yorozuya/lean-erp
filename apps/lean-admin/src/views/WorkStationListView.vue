<script setup>
// 畫面：站別列表、站別編輯對話框
import { computed, ref } from 'vue'
import { ArrowDown, ArrowUp, Ban, Pencil, Plus, RotateCcw } from '@lucide/vue'
import { activateWorkStation, createWorkStation, deactivateWorkStation, listWorkStations, renameWorkStation, sortWorkStations } from '@/api'
import { Button } from '@/components/ui/button'
import { BasePageTitle, BasePageCard, BaseTable, BaseConfirmDialog, BaseFormDialog, BaseFormGrid, BaseFormItem, BaseIconButton, BaseInput } from '@/components/base'
import { useAction } from '@/composables/useAction'
import { useRowConfirm } from '@/composables/useRowConfirm'
import { pageReady } from '@/lib/pageReady'

const list = ref([])
const loading = ref(false)
const failed = ref(false)
const active = computed(() => list.value.filter((s) => s.active))
const { busy, run } = useAction()

async function refresh() {
  loading.value = true
  failed.value = false
  try {
    list.value = await listWorkStations('all')
  } catch {
    failed.value = true
    list.value = []
  } finally {
    loading.value = false
  }
}
const loaded = refresh()

const columns = [
  { key: 'position', label: '順序', width: '70px', align: 'center', card: 'lead' },
  { key: 'name', label: '名稱', minWidth: '180px', grow: true, card: 'title' },
  { key: 'active', label: '狀態', width: '90px', card: 'side' },
  { key: 'actions', label: '操作', width: '180px', align: 'center', card: 'side' },
]
function move(index, step) {
  const ids = active.value.map((s) => s.id)
  ;[ids[index], ids[index + step]] = [ids[index + step], ids[index]]
  run(async () => { list.value = await sortWorkStations(ids) })
}

const dialog = ref({ open: false, id: null, title: '', name: '', error: '' })
const openDialog = (row) => { dialog.value = { open: true, id: row?.id ?? null, title: row ? `編輯 ${row.name}` : '新增站別', name: row?.name ?? '', error: '' } }
async function save() {
  const { id, name } = dialog.value
  dialog.value.error = name.trim() ? '' : '名稱要填'
  if (dialog.value.error) return
  const ok = await run(() => (id ? renameWorkStation(id, name.trim()) : createWorkStation(name.trim())), '已儲存')
  if (!ok) return
  dialog.value.open = false
  refresh()
}

const { confirm, ask, submit: submitConfirm } = useRowConfirm({
  action: (row) => (row.active ? deactivateWorkStation(row.id) : activateWorkStation(row.id)),
  done: (row) => (row.active ? `${row.name} 停用了` : `${row.name} 可以用了`),
  failed: '改不成功，稍後再試一次',
  after: refresh,
})

await pageReady(loaded)
</script>

<template>
  <div>
    <BasePageTitle title="站別" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-muted-foreground">工廠裡一件東西會經過的站，照做的順序排。</p>
        <Button class="h-control shrink-0 max-sm:w-full" @click="openDialog()"><Plus class="size-4" />新增站別</Button>
      </div>

      <BaseTable :columns="columns" :data="list" :loading="loading" :empty-text="failed ? '載入失敗，重新整理再試一次' : '還沒有站別'" :row-muted="(row) => !row.active" auto-height>
        <template #position="{ index, row }"><span class="tabular-nums text-muted-foreground">{{ row.active ? index + 1 : '-' }}</span></template>
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #active="{ value }">{{ value ? '使用中' : '停用' }}</template>
        <template #actions="{ row, index }">
          <div class="flex items-center justify-center md:gap-2">
            <template v-if="row.active">
              <BaseIconButton :icon="ArrowUp" label="往前移" :disabled="busy || index === 0" @click="move(index, -1)" />
              <BaseIconButton :icon="ArrowDown" label="往後移" :disabled="busy || index === active.length - 1" @click="move(index, 1)" />
            </template>
            <BaseIconButton :icon="Pencil" label="編輯" @click="openDialog(row)" />
            <BaseIconButton :icon="row.active ? Ban : RotateCcw" :label="row.active ? '停用' : '啟用'" :danger="row.active" @click="ask(row)" />
          </div>
        </template>
      </BaseTable>
    </BasePageCard>

    <BaseFormDialog v-model:open="dialog.open" :title="dialog.title" :loading="busy" confirm-text="儲存" width="420px" @confirm="save">
      <BaseFormGrid>
        <BaseFormItem label="名稱" required :error="dialog.error"><BaseInput v-model="dialog.name" name="station-name" placeholder="例：雷射、折彎" autocomplete="off" maxlength="20" :error="!!dialog.error" /></BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      :title="confirm.row?.active ? '停用站別' : '啟用站別'"
      :message="confirm.row?.active ? `${confirm.row?.name} 停用後，開始生產時就選不到了；已經勾的不受影響。` : `${confirm.row?.name} 啟用後，開始生產時又選得到。`"
      :confirm-text="confirm.row?.active ? '停用' : '啟用'"
      :variant="confirm.row?.active ? 'danger' : 'default'"
      :loading="confirm.loading"
      @confirm="submitConfirm"
    />
  </div>
</template>
