<script setup>
// 畫面：應收帳款列表
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { listReceivables } from '@/api'
import { Button } from '@/components/ui/button'
import { BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseSearchInput, BaseTabs } from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { money } from '@/lib/format'
import { canBook, todayText } from '@/lib/receivable'

const TABS = [
  { key: 'ALL', label: '全部' },
  { key: 'OVERDUE', label: '已過期' },
]
const router = useRouter()
const { ready, query, list, total, extra, loading, failed, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { only: 'ALL', search: '' },
  fetcher: listReceivables,
})
const sums = computed(() => extra.value.sums ?? { unpaid: 0, overdue: 0, pending: 0 })
const books = canBook()

const columns = [
  { key: 'customer_name', label: '客戶', minWidth: '180px', fixed: 'left', card: 'title' },
  { key: 'notes', label: '未結清', width: '84px', align: 'right', card: 'meta' },
  { key: 'total', label: '應收', width: '122px', align: 'right' },
  { key: 'received', label: '已收', width: '122px', align: 'right' },
  { key: 'unpaid', label: '未收', width: '122px', align: 'right', card: 'end' },
  { key: 'overdue', label: '過期金額', width: '122px', align: 'right', card: 'side' },
  { key: 'overdue_days', label: '過期天數', width: '96px', align: 'right', card: 'meta' },
  ...(books ? [{ key: 'actions', label: '操作', width: '96px', align: 'center', fixed: 'right' }] : []),
]
const open = (row) => router.push(`/receivables/${row.customer_id}`)

await ready
</script>

<template>
  <div>
    <BasePageTitle title="應收帳款" />

    <section class="card-surface mb-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-3 md:mt-3 md:px-6" aria-label="應收合計">
      <h2 class="text-base font-bold md:text-lg">{{ todayText() }}</h2>
      <dl class="flex divide-x divide-border">
        <div class="flex flex-col items-end pr-3 md:pr-10"><dt class="text-sm font-bold">未收</dt><dd class="text-lg font-bold tabular-nums md:text-2xl">{{ money(sums.unpaid) }}</dd></div>
        <div class="flex flex-col items-end px-3 md:px-10"><dt class="text-sm font-bold">已過期</dt><dd class="text-lg font-bold tabular-nums md:text-2xl" :class="sums.overdue && 'text-destructive'">{{ money(sums.overdue) }}</dd></div>
        <div class="flex flex-col items-end pl-3 md:pl-10"><dt class="text-sm font-bold">支票未兌現</dt><dd class="text-lg font-bold tabular-nums md:text-2xl">{{ money(sums.pending) }}</dd></div>
      </dl>
    </section>

    <BasePageCard class="pt-0 pb-[13px]">
      <BaseTabs v-model="query.only" :tabs="TABS" aria-label="應收帳款篩選" class="-mx-card mb-card" @change="onSearch" />
      <div class="mb-4 flex items-center gap-2">
        <BaseSearchInput v-model="query.search" placeholder="客戶名稱" class="w-full min-w-0 sm:w-96" @search="onSearch" />
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.only !== 'ALL' ? '找不到符合的客戶' : '沒有還沒收的帳款'"
        row-click
        auto-height
        @row-click="open"
      >
        <template #customer_name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #notes="{ value }"><span class="tabular-nums">{{ value }} 張</span></template>
        <template #total="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #received="{ value }"><span class="tabular-nums">{{ money(value) }}</span></template>
        <template #unpaid="{ value }"><span class="font-medium tabular-nums">{{ money(value) }}</span></template>
        <template #overdue="{ value }"><span class="tabular-nums" :class="value ? 'text-destructive' : 'text-muted-foreground'">{{ value ? money(value) : '-' }}</span></template>
        <template #overdue_days="{ value }"><span class="tabular-nums" :class="value ? 'text-destructive' : 'text-muted-foreground'">{{ value ? `${value} 天` : '-' }}</span></template>
        <template #actions="{ row }">
          <Button size="sm" variant="outline" class="min-w-17" @click.stop="router.push(`/receipts/new?customer=${row.customer_id}`)">收款</Button>
        </template>
      </BaseTable>

      <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>
  </div>
</template>
