<script setup>
// 畫面：銷貨單列表
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Eye, Pencil } from '@lucide/vue'
import { listDeliveryNotes } from '@/api'
import { BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseSearchInput, BaseTabs, BaseIconButton } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { day, money } from '@/lib/format'

const STATUS = [
  { key: 'SHIPPED', label: '已出貨' },
  { key: 'CANCELLED', label: '作廢' },
]
const router = useRouter()
const { ready, query, list, total, extra, loading, failed, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'SHIPPED', search: '' },
  fetcher: listDeliveryNotes,
})
const tabs = computed(() => STATUS.map((s) => ({ ...s, count: extra.value.counts?.[s.key] ?? 0 })))

const columns = [
  { key: 'number', label: '單號', width: '152px', fixed: 'left', card: 'title' },
  { key: 'status_label', label: '狀態', width: '70px', card: 'side' },
  { key: 'staff_name', label: '業務', width: '70px', card: 'meta' },
  { key: 'customer_name', label: '客戶', minWidth: '170px', card: 'text' },
  { key: 'total', label: '總計', width: '122px', align: 'right', card: 'end' },
  { key: 'items_text', label: '品項', minWidth: '166px', card: 'meta' },
  { key: 'order_number', label: '訂單', width: '152px' },
  { key: 'ship_date', label: '出貨日', width: '110px', card: 'meta' },
  { key: 'actions', label: '操作', width: '70px', align: 'center' },
]
const open = (row) => router.push(`/deliveries/${row.id}`)

await ready
</script>

<template>
  <div>
    <BasePageTitle title="銷貨單列表" />

    <BasePageCard class="pt-0 pb-[13px]">
      <BaseTabs v-model="query.status" :tabs="tabs" aria-label="銷貨單狀態" class="-mx-card mb-card" @change="onSearch" />
      <div class="mb-4 flex items-center gap-2">
        <BaseSearchInput v-model="query.search" placeholder="單號、客戶、採購單號、品名、規格" class="w-full min-w-0 sm:w-96" @search="onSearch" />
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.status !== 'SHIPPED' ? '找不到符合的銷貨單' : '還沒有銷貨單，從訂單按「全部出貨」或「部分出貨」'"
        row-click
        auto-height
        @row-click="open"
      >
        <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
        <template #order_number="{ value }"><span class="tabular-nums">{{ value }}</span></template>
        <template #ship_date="{ value }"><span class="tabular-nums">{{ day(value) }}</span></template>
        <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #actions="{ row }">
          <BaseIconButton :icon="row.status === 'SHIPPED' ? Pencil : Eye" :label="row.status === 'SHIPPED' ? '編輯' : '查看'" @click.stop="open(row)" />
        </template>
      </BaseTable>

      <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>
  </div>
</template>
