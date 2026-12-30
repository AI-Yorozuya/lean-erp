<script setup>
// 畫面：收款單列表、收款內容對話框、支票兌現對話框、收款作廢對話框
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Plus } from '@lucide/vue'
import { listReceipts } from '@/api'
import { Button } from '@/components/ui/button'
import { BasePageTitle, BasePageCard, BasePagination, BaseSearchInput, BaseTabs } from '@/components/base'
import ReceiptRows from '@/components/ReceiptRows.vue'
import { useListQuery } from '@/composables/useListQuery'
import { canBook } from '@/lib/receivable'

const router = useRouter()
const books = canBook()
const STATUS = [
  { key: 'ALL', label: '全部' },
  { key: 'RECEIVED', label: '已收' },
  { key: 'PENDING', label: '未兌現' },
  { key: 'CANCELLED', label: '作廢' },
]
const { ready, query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'ALL', search: '' },
  fetcher: listReceipts,
})
const tabs = computed(() => STATUS.map((s) => ({ ...s, count: extra.value.counts?.[s.key] ?? 0 })))

await ready
</script>

<template>
  <div>
    <BasePageTitle title="收款單列表" />

    <BasePageCard class="pt-0 pb-[13px]">
      <BaseTabs v-model="query.status" :tabs="tabs" aria-label="收款狀態" class="-mx-card mb-card" @change="onSearch" />
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2 md:flex-nowrap md:gap-3">
        <div class="flex min-w-[240px] flex-1 items-center gap-2">
          <BaseSearchInput v-model="query.search" placeholder="單號、客戶、票號、銷貨單號" class="w-full min-w-0 sm:w-96" @search="onSearch" />
        </div>
        <Button v-if="books" class="h-control shrink-0 max-md:grow" @click="router.push('/receipts/new')"><Plus class="size-4" />新增收款單</Button>
      </div>
      <ReceiptRows
        :rows="list"
        :loading="loading"
        auto-height
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.status !== 'ALL' ? '找不到符合的收款單' : '還沒有收款單'"
        @changed="refresh"
      />
      <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>
  </div>
</template>
