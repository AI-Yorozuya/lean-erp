<script setup>
// 畫面：訂單列表
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Eye, Pencil, Plus, Trash2 } from '@lucide/vue'
import { deleteSalesOrder, listSalesOrders } from '@/api'
import { Button } from '@/components/ui/button'
import { BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseSearchInput, BaseTabs, BaseConfirmDialog, BaseIconButton } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { useRowConfirm } from '@/composables/useRowConfirm'
import { day, money } from '@/lib/format'
import { PRODUCTION_LABEL } from '@/lib/order'

const STATUS = [
  { key: 'ACTIVE', label: '全部' },
  { key: 'DRAFT', label: '草稿' },
  { key: 'WAITING', label: '未出貨' },
  { key: 'PARTIAL', label: '部分出貨' },
  { key: 'DONE', label: '已出完' },
  { key: 'CANCELLED', label: '已取消' },
]
const router = useRouter()
const { ready, query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'ACTIVE', search: '' },
  fetcher: listSalesOrders,
})
const tabs = computed(() => STATUS.map((s) => ({ ...s, count: extra.value.counts?.[s.key] ?? 0 })))
const rows = computed(() => list.value.map((row) => ({ ...row, production_text: ['WAITING', 'PARTIAL'].includes(row.stage) ? (PRODUCTION_LABEL[row.production] ?? '') : '' })))

const columns = [
  { key: 'number', label: '單號', width: '172px', fixed: 'left', card: 'title' },
  { key: 'status_label', label: '狀態', width: '84px', card: 'side' },
  { key: 'production_text', label: '生產', width: '76px', card: 'meta' },
  { key: 'staff_name', label: '業務', width: '70px', card: 'meta' },
  { key: 'customer_name', label: '客戶', minWidth: '170px', card: 'text' },
  { key: 'total', label: '總計', width: '122px', align: 'right', card: 'end' },
  { key: 'items_text', label: '品項', minWidth: '166px', card: 'meta' },
  { key: 'order_date', label: '訂單日', width: '110px', card: 'meta' },
  { key: 'due_date', label: '交期', width: '110px' },
  { key: 'actions', label: '操作', width: '96px', align: 'center' },
]
const open = (row) => router.push(`/orders/${row.id}`)

const keepReason = (row) => (row.stage === 'DRAFT' ? '' : '確認過的不能刪，要取消請點進去')
const { confirm, ask, submit: submitConfirm } = useRowConfirm({
  action: (row) => deleteSalesOrder(row.id),
  done: () => '已刪除',
  failed: '刪不掉，稍後再試一次',
  after: refresh,
})

await ready
</script>

<template>
  <div>
    <BasePageTitle title="訂單列表" />

    <BasePageCard class="pt-0 pb-[13px]">
      <BaseTabs v-model="query.status" :tabs="tabs" aria-label="訂單狀態" class="-mx-card mb-card" @change="onSearch" />
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2 md:flex-nowrap md:gap-3">
        <div class="flex min-w-[240px] flex-1 items-center gap-2">
          <BaseSearchInput v-model="query.search" placeholder="單號、客戶、採購單號、品名、規格" class="w-full min-w-0 sm:w-96" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0 max-md:grow" @click="router.push('/orders/new')"><Plus class="size-4" />新增訂單</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="rows"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.status !== 'ACTIVE' ? '找不到符合的訂單' : '還沒有訂單'"
        row-click
        auto-height
        @row-click="open"
      >
        <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
        <template #order_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
        <template #due_date="{ value, row }"><span class="whitespace-nowrap tabular-nums" :class="row.overdue && 'text-destructive'" :title="row.overdue ? '已過交期' : undefined">{{ day(value) || '-' }}</span></template>
        <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-3">
            <BaseIconButton :icon="row.stage === 'DRAFT' ? Pencil : Eye" :label="row.stage === 'DRAFT' ? '編輯' : '查看'" @click.stop="open(row)" />
            <span :title="keepReason(row) || '刪除'" @click.stop>
              <BaseIconButton :icon="Trash2" label="刪除" danger :disabled="!!keepReason(row)" @click="ask(row)" />
            </span>
          </div>
        </template>
      </BaseTable>

      <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      title="刪除草稿"
      :message="`刪掉 ${confirm.row?.number} 之後救不回來，這個號碼也不會再用。`"
      confirm-text="刪除"
      variant="danger"
      :loading="confirm.loading"
      @confirm="submitConfirm"
    />
  </div>
</template>
