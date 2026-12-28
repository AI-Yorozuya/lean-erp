<script setup>
// 畫面：客戶列表
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Ban, Pencil, Plus, RotateCcw } from '@lucide/vue'
import { listCustomers, deactivateCustomer, activateCustomer } from '@/api'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseConfirmDialog, BaseSearchInput, BaseSelect,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { toast } from '@/lib/toast'

const router = useRouter()
const STATUS = [
  { value: 'active', label: '使用中' },
  { value: 'inactive', label: '停用' },
  { value: 'all', label: '全部' },
]
const { query, list, total, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'active', search: '' },
  fetcher: listCustomers,
})

const columns = [
  { key: 'name', label: '名稱', minWidth: '180px', fixed: 'left' },
  { key: 'tax_id', label: '統編', width: '110px' },
  { key: 'contact', label: '聯絡人', width: '110px' },
  { key: 'phone', label: '電話', width: '140px' },
  { key: 'source', label: '來源', width: '110px' },
  { key: 'actions', label: '操作', width: '110px', align: 'center', fixed: 'right' },
]

const open = (row) => router.push(`/customers/${row.id}`)

const confirm = ref({ open: false, loading: false, row: null })
async function setActive() {
  const row = confirm.value.row
  confirm.value.loading = true
  try {
    await (row.active ? deactivateCustomer(row.id) : activateCustomer(row.id))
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
    <BasePageTitle title="客戶列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
        <div class="contents min-w-0 items-center gap-2 sm:flex">
          <BaseSelect v-model="query.status" :options="STATUS" aria-label="客戶狀態" class="w-28 shrink-0" @change="onSearch" />
          <BaseSearchInput v-model="query.search" placeholder="名稱、統編、聯絡人、電話" class="order-last w-full min-w-0 sm:order-none sm:w-80" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0" @click="router.push('/customers/new')"><Plus class="size-4" />新增客戶</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.status !== 'active' ? '找不到符合的客戶' : '還沒有客戶'"
        :row-class-name="({ row }) => (row.active ? '' : 'is-muted')"
        row-click
        auto-height
        @row-click="open"
      >
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-3">
            <Button variant="ghost" size="icon" class="hit-44 size-8" title="編輯" aria-label="編輯" @click.stop="open(row)">
              <Pencil class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="hit-44 size-8"
              :class="{ 'text-destructive': row.active }"
              :title="row.active ? '停用' : '啟用'"
              :aria-label="row.active ? '停用' : '啟用'"
              @click.stop="confirm = { open: true, loading: false, row }"
            >
              <component :is="row.active ? Ban : RotateCcw" class="size-4" />
            </Button>
          </div>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      :title="confirm.row?.active ? '停用客戶' : '啟用客戶'"
      :message="confirm.row?.active ? `停用後，開報價單時選不到「${confirm.row?.name}」；已經開好的單據不受影響。` : `「${confirm.row?.name}」又可以選了。`"
      :confirm-text="confirm.row?.active ? '停用' : '啟用'"
      :variant="confirm.row?.active ? 'danger' : 'default'"
      :loading="confirm.loading"
      @confirm="setActive"
    />
  </div>
</template>
