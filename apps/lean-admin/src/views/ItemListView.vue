<script setup>
// 畫面：品項列表、品項編輯對話框
import { ref } from 'vue'
import { Ban, Pencil, Plus, RotateCcw } from '@lucide/vue'
import { listItems, createItem, updateItem, deactivateItem, activateItem } from '@/api'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseFormDialog, BaseConfirmDialog,
  BaseFormGrid, BaseFormItem, BaseInput, BaseSearchInput, BaseSelect,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { toast } from '@/lib/toast'

const STATUS = [
  { value: 'active', label: '使用中' },
  { value: 'inactive', label: '停用' },
  { value: 'all', label: '全部' },
]
const { query, list, total, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'active', search: '' },
  fetcher: listItems,
})

const columns = [
  { key: 'name', label: '品名', minWidth: '160px', fixed: 'left' },
  { key: 'code', label: '料號', width: '120px' },
  { key: 'drawing_no', label: '圖號', width: '120px' },
  { key: 'drawing_rev', label: '版次', width: '70px' },
  { key: 'material', label: '材質尺寸', minWidth: '150px' },
  { key: 'unit', label: '單位', width: '70px' },
  { key: 'active', label: '狀態', width: '80px' },
  { key: 'actions', label: '操作', width: '110px', align: 'center', fixed: 'right' },
]

const FIELDS = ['name', 'code', 'drawing_no', 'drawing_rev', 'material', 'unit']
const dialog = ref({ open: false, loading: false, id: null, title: '', form: {}, errors: {} })
function openDialog(row = null) {
  dialog.value = {
    open: true,
    loading: false,
    id: row?.id ?? null,
    title: row ? `編輯 ${row.name}` : '新增品項',
    form: Object.fromEntries(FIELDS.map((k) => [k, row ? row[k] : k === 'unit' ? '個' : ''])),
    errors: {},
  }
}
async function save() {
  const { id, form } = dialog.value
  const payload = Object.fromEntries(FIELDS.map((k) => [k, form[k].trim()]))
  dialog.value.errors = payload.name ? {} : { name: '品名要填' }
  if (!payload.name) return
  dialog.value.loading = true
  try {
    if (id) await updateItem(id, payload)
    else await createItem(payload)
    dialog.value.open = false
    toast('已儲存', 'success', 2500)
    refresh()
  } catch (err) {
    const message = err.response?.data?.detail || '儲存失敗，稍後再試一次'
    if (err.response?.data?.code === 'CODE_TAKEN') dialog.value.errors = { code: message }
    else toast(message)
  } finally {
    dialog.value.loading = false
  }
}

const confirm = ref({ open: false, loading: false, row: null })
async function setActive() {
  const row = confirm.value.row
  confirm.value.loading = true
  try {
    await (row.active ? deactivateItem(row.id) : activateItem(row.id))
    confirm.value.open = false
    toast(row.active ? `${row.name} 停用了` : `${row.name} 可以用了`, 'success', 2500)
    refresh()
  } catch (err) {
    toast(err.response?.data?.detail || '改不成功，稍後再試一次')
  } finally {
    confirm.value.loading = false
  }
}
</script>

<template>
  <div>
    <BasePageTitle title="品項列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <BaseSelect v-model="query.status" :options="STATUS" aria-label="品項狀態" class="w-28 shrink-0" @change="onSearch" />
          <BaseSearchInput v-model="query.search" placeholder="品名、料號、圖號、材質" class="w-72 min-w-0" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0" @click="openDialog()"><Plus class="size-4" />新增品項</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.status !== 'active' ? '找不到符合的品項' : '還沒有品項'"
        :row-class-name="({ row }) => (row.active ? '' : 'is-muted')"
        auto-height
      >
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #active="{ value }">
          <span :class="value ? 'font-medium' : 'text-muted-foreground'">{{ value ? '使用中' : '停用' }}</span>
        </template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-3">
            <Button variant="ghost" size="icon" class="hit-44 size-8" title="編輯" aria-label="編輯" @click="openDialog(row)">
              <Pencil class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="hit-44 size-8"
              :class="{ 'text-destructive': row.active }"
              :title="row.active ? '停用' : '啟用'"
              :aria-label="row.active ? '停用' : '啟用'"
              @click="confirm = { open: true, loading: false, row }"
            >
              <component :is="row.active ? Ban : RotateCcw" class="size-4" />
            </Button>
          </div>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseFormDialog v-model:open="dialog.open" :title="dialog.title" :loading="dialog.loading" confirm-text="儲存" width="500px" @confirm="save">
      <BaseFormGrid>
        <BaseFormItem label="品名" required :error="dialog.errors.name">
          <BaseInput v-model="dialog.form.name" name="item-name" autocomplete="off" maxlength="100" :error="!!dialog.errors.name" />
        </BaseFormItem>
        <BaseFormItem label="料號" :error="dialog.errors.code">
          <BaseInput v-model="dialog.form.code" name="item-code" placeholder="可以空著" autocomplete="off" maxlength="50" :error="!!dialog.errors.code" />
        </BaseFormItem>
        <BaseFormItem label="圖號"><BaseInput v-model="dialog.form.drawing_no" name="drawing-no" autocomplete="off" maxlength="50" /></BaseFormItem>
        <BaseFormItem label="版次"><BaseInput v-model="dialog.form.drawing_rev" name="drawing-rev" autocomplete="off" maxlength="20" /></BaseFormItem>
        <BaseFormItem label="材質尺寸"><BaseInput v-model="dialog.form.material" name="material" autocomplete="off" maxlength="100" /></BaseFormItem>
        <BaseFormItem label="單位"><BaseInput v-model="dialog.form.unit" name="unit" placeholder="例：個、組、片" autocomplete="off" maxlength="10" /></BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      :title="confirm.row?.active ? '停用品項' : '啟用品項'"
      :message="confirm.row?.active ? `${confirm.row?.name} 停用後，報價單上就選不到了；已經用到的不受影響。` : `${confirm.row?.name} 啟用後，報價單上又選得到。`"
      :confirm-text="confirm.row?.active ? '停用' : '啟用'"
      :variant="confirm.row?.active ? 'danger' : 'default'"
      :loading="confirm.loading"
      @confirm="setActive"
    />
  </div>
</template>

<style scoped>
:deep(.is-muted .table-body-cell) {
  color: var(--muted-foreground);
}
</style>
