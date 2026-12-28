<script setup>
// 畫面：報價單列表
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Eye, Pencil, Plus, Trash2 } from '@lucide/vue'
import { deleteQuote, listQuotes } from '@/api'
import { Button } from '@/components/ui/button'
import { BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseSearchInput, BaseTabs, BaseConfirmDialog } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { day, money } from '@/lib/format'
import { toast } from '@/lib/toast'

const STATUS = [
  { key: 'ACTIVE', label: '全部' },
  { key: 'DRAFT', label: '草稿' },
  { key: 'SENT', label: '已送出' },
  { key: 'WON', label: '成交' },
  { key: 'LOST', label: '未成交' },
  { key: 'CANCELLED', label: '作廢' },
]
const router = useRouter()
const { query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'ACTIVE', search: '' },
  fetcher: listQuotes,
})
const tabs = computed(() => STATUS.map((s) => ({ ...s, count: extra.value.counts?.[s.key] ?? 0 })))

const columns = [
  { key: 'number', label: '單號', width: '146px', fixed: 'left' },
  { key: 'status_label', label: '狀態', width: '70px' },
  { key: 'staff_name', label: '業務', width: '70px' },
  { key: 'customer_name', label: '客戶', minWidth: '170px' },
  { key: 'total', label: '總計', width: '122px', align: 'right' },
  { key: 'items_text', label: '品項', minWidth: '166px' },
  { key: 'quote_date', label: '報價日', width: '110px' },
  { key: 'actions', label: '操作', width: '96px', align: 'center' },
]
const open = (row) => router.push(`/quotes/${row.id}`)

function keepReason(row) {
  if (row.status === 'CANCELLED') return '已經作廢，留著當紀錄'
  if (row.status !== 'DRAFT') return '送出過的不能刪，要作廢請點進去'
  return row.printed ? '印過的不能刪，要作廢請點進去' : ''
}
const confirm = ref({ open: false, loading: false, row: null })
async function remove() {
  confirm.value.loading = true
  try {
    await deleteQuote(confirm.value.row.id)
    confirm.value.open = false
    toast('已刪除', 'success', 2500)
    refresh()
  } catch (err) {
    toast(err.response?.data?.detail || '刪不掉，稍後再試一次')
  } finally {
    confirm.value.loading = false
  }
}
</script>

<template>
  <div>
    <BasePageTitle title="報價單列表" />

    <BasePageCard class="pt-0 pb-[13px]">
      <BaseTabs v-model="query.status" :tabs="tabs" aria-label="報價單狀態" class="-mx-[var(--spacing-card)] mb-[var(--spacing-card)]" @change="onSearch" />
      <div class="mb-4 flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <BaseSearchInput v-model="query.search" placeholder="單號、客戶、品名、規格" class="w-80 min-w-0" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0" @click="router.push('/quotes/new')"><Plus class="size-4" />新增報價單</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.status !== 'ACTIVE' ? '找不到符合的報價單' : '還沒有報價單'"
        row-click
        auto-height
        @row-click="open"
      >
        <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
        <template #quote_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
        <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              class="hit-44 size-8"
              :title="row.status === 'DRAFT' ? '編輯' : '查看'"
              :aria-label="row.status === 'DRAFT' ? '編輯' : '查看'"
              @click.stop="open(row)"
            >
              <component :is="row.status === 'DRAFT' ? Pencil : Eye" class="size-4" />
            </Button>
            <span :title="keepReason(row) || '刪除'" @click.stop>
              <Button
                variant="ghost"
                size="icon"
                class="hit-44 size-8 text-destructive"
                aria-label="刪除"
                :disabled="!!keepReason(row)"
                @click="confirm = { open: true, loading: false, row }"
              >
                <Trash2 class="size-4" />
              </Button>
            </span>
          </div>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      title="刪除草稿"
      :message="`刪掉 ${confirm.row?.number} 之後救不回來，這個號碼也不會再用。`"
      confirm-text="刪除"
      variant="danger"
      :loading="confirm.loading"
      @confirm="remove"
    />
  </div>
</template>
