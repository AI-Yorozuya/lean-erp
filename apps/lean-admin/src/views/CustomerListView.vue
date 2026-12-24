<script setup>
// 畫面：客戶列表、客戶編輯對話框
import { ref } from 'vue'
import { Plus, Pencil } from '@lucide/vue'
import { listCustomers, createCustomer, updateCustomer } from '@/api'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseFormDialog,
  BaseFormGrid, BaseFormItem, BaseInput, BaseSearchInput,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { toast } from '@/lib/toast'

const { query, list, total, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { search: '' },
  fetcher: listCustomers,
})

const columns = [
  { key: 'name', label: '名稱', minWidth: '180px', fixed: 'left' },
  { key: 'tax_id', label: '統編', width: '110px' },
  { key: 'contact', label: '聯絡人', width: '110px' },
  { key: 'phone', label: '電話', width: '140px' },
  { key: 'source', label: '來源', width: '110px' },
  { key: 'actions', label: '操作', width: '70px', align: 'center', fixed: 'right' },
]

const FIELDS = ['name', 'tax_id', 'contact', 'phone', 'source']
const dialog = ref({ open: false, loading: false, id: null, title: '', form: {}, errors: {} })
function openDialog(row = null) {
  dialog.value = {
    open: true,
    loading: false,
    id: row?.id ?? null,
    title: row ? `編輯 ${row.name}` : '新增客戶',
    form: Object.fromEntries(FIELDS.map((k) => [k, row?.[k] ?? ''])),
    errors: {},
  }
}

async function save() {
  const { id, form } = dialog.value
  const payload = Object.fromEntries(FIELDS.map((k) => [k, form[k].trim()]))
  const e = {}
  if (!payload.name) e.name = '名稱要填'
  if (payload.tax_id && !/^\d{8}$/.test(payload.tax_id)) e.tax_id = '統編是 8 個數字'
  dialog.value.errors = e
  if (Object.keys(e).length) return
  dialog.value.loading = true
  try {
    if (id) await updateCustomer(id, payload)
    else await createCustomer(payload)
    dialog.value.open = false
    toast('已儲存', 'success', 2500)
    refresh()
  } catch (err) {
    toast(err.response?.data?.detail || '儲存失敗，稍後再試一次')
  } finally {
    dialog.value.loading = false
  }
}
</script>

<template>
  <div>
    <BasePageTitle title="客戶列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex items-center justify-between gap-3">
        <BaseSearchInput v-model="query.search" placeholder="名稱、統編、聯絡人、電話" class="w-72 min-w-0" @search="onSearch" />
        <Button class="h-control shrink-0" @click="openDialog()"><Plus class="size-4" />新增客戶</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search ? '找不到符合的客戶' : '還沒有客戶'"
        auto-height
      >
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #actions="{ row }">
          <Button variant="ghost" size="icon" class="hit-44 size-8" title="編輯" aria-label="編輯" @click="openDialog(row)">
            <Pencil class="size-4" />
          </Button>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseFormDialog v-model:open="dialog.open" :title="dialog.title" :loading="dialog.loading" confirm-text="儲存" width="500px" @confirm="save">
      <BaseFormGrid>
        <BaseFormItem label="名稱" required :error="dialog.errors.name">
          <BaseInput v-model="dialog.form.name" name="customer-name" autocomplete="off" maxlength="100" :error="!!dialog.errors.name" />
        </BaseFormItem>
        <BaseFormItem label="統編" :error="dialog.errors.tax_id">
          <BaseInput v-model="dialog.form.tax_id" name="tax-id" placeholder="8 個數字，可以空著" inputmode="numeric" autocomplete="off" maxlength="8" :error="!!dialog.errors.tax_id" />
        </BaseFormItem>
        <BaseFormItem label="聯絡人">
          <BaseInput v-model="dialog.form.contact" name="contact" autocomplete="off" maxlength="50" />
        </BaseFormItem>
        <BaseFormItem label="電話">
          <BaseInput v-model="dialog.form.phone" name="phone" autocomplete="off" maxlength="50" />
        </BaseFormItem>
        <BaseFormItem label="來源">
          <BaseInput v-model="dialog.form.source" name="source" placeholder="例：展覽、客戶介紹" autocomplete="off" maxlength="50" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
  </div>
</template>
