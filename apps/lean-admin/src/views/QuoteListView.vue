<script setup>
// 畫面：報價單列表
import { useRouter } from 'vue-router'
import { Plus } from '@lucide/vue'
import { listQuotes } from '@/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseSearchInput, BaseSelect } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { day, money } from '@/lib/format'
import { STATUS_VARIANT } from '@/lib/quote'

const STATUS = [
  { value: 'ACTIVE', label: '作廢以外' },
  { value: 'DRAFT', label: '草稿' },
  { value: 'SENT', label: '已送出' },
  { value: 'WON', label: '成交' },
  { value: 'LOST', label: '沒成交' },
  { value: 'CANCELLED', label: '作廢' },
]
const router = useRouter()
const { query, list, total, loading, failed, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'ACTIVE', search: '' },
  fetcher: listQuotes,
})

const columns = [
  { key: 'number', label: '單號', width: '150px', fixed: 'left' },
  { key: 'quote_date', label: '報價日', width: '115px' },
  { key: 'customer_name', label: '客戶', minWidth: '140px' },
  { key: 'items_text', label: '品項', minWidth: '108px' },
  { key: 'total', label: '總計', width: '92px', align: 'right' },
  { key: 'staff_name', label: '業務', width: '70px' },
  { key: 'status_label', label: '狀態', width: '80px' },
]
const open = (row) => router.push(`/quotes/${row.id}`)
</script>

<template>
  <div>
    <BasePageTitle title="報價單列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <BaseSelect v-model="query.status" :options="STATUS" aria-label="報價單狀態" class="w-32 shrink-0" @change="onSearch" />
          <BaseSearchInput v-model="query.search" placeholder="單號、客戶、品名、規格" class="w-72 min-w-0" @search="onSearch" />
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
        <template #status_label="{ row, value }"><Badge :variant="STATUS_VARIANT[row.status]">{{ value }}</Badge></template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>
  </div>
</template>
