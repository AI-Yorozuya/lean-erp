<script setup>
// 畫面：生產進度列表、站別完成對話框、站別退回對話框
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { finishStation, listProduction, undoStation } from '@/api'
import { Badge } from '@/components/ui/badge'
import { BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseSearchInput, BaseTabs, BaseConfirmDialog } from '@/components/base'
import StationCell from '@/components/StationCell.vue'
import { useAction } from '@/composables/useAction'
import { useDevice } from '@/composables/useDevice'
import { useListQuery } from '@/composables/useListQuery'
import { day } from '@/lib/format'
import { PRODUCTION_VARIANT } from '@/lib/order'
import { stationIcon } from '@/lib/station'

const STATUS = [
  { key: 'ALL', label: '全部' },
  { key: 'NONE', label: '未開始' },
  { key: 'MAKING', label: '生產中' },
  { key: 'READY', label: '可出貨' },
]
const router = useRouter()
const { isMobile } = useDevice()
const { ready, query, list, total, extra, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'ALL', work_station_id: '', search: '' },
  fetcher: listProduction,
})
const tabs = computed(() => STATUS.map((s) => ({ ...s, count: extra.value.counts?.[s.key] ?? 0 })))

const stations = computed(() => extra.value.stations ?? [])
const progress = computed(() => extra.value.progress ?? { making: 0, finished_today: 0, finish_rate: 0 })
const dateText = (options) => new Date().toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', ...options })
const todayText = `${dateText({ year: 'numeric', month: 'long', day: 'numeric' })}｜${dateText({ weekday: 'long' })}`
const chosen = (station) => query.work_station_id === String(station.id)
function choose(station) {
  query.work_station_id = chosen(station) ? '' : String(station.id)
  onSearch()
}

const columns = computed(() => [
  { key: 'number', label: '單號', width: '160px', fixed: 'left', card: 'title' },
  { key: 'production_label', label: '狀態', width: '84px', card: 'side' },
  { key: 'due_date', label: '交期', width: '110px', card: 'end' },
  ...(isMobile.value
    ? [{ key: 'customer_name', label: '客戶', card: 'text' }, { key: 'items_text', label: '品項', card: 'text' }, { key: 'stations', label: '站別', card: 'meta' }]
    : [
        { key: 'customer_name', label: '客戶', minWidth: '130px' },
        { key: 'items_text', label: '品項', minWidth: '140px' },
        ...stations.value.map((s) => ({ key: `station_${s.id}`, label: s.name, width: '92px', align: 'center', fixed: 'right' })),
      ]),
])
const stationOf = (row, id) => row.stations.find((s) => s.work_station_id === id)
const open = (row) => router.push(`/production/${row.id}`)

const { busy, run } = useAction()
const asking = ref({ open: false, row: null, station: null, undo: false })
const ask = (row, station) => { asking.value = { open: true, row, station, undo: station.finished } }
const question = computed(() => {
  const { row, station, undo } = asking.value
  if (!row) return ''
  const order = `${row.number}，${row.customer_name}`
  return undo ? `${order}：「${station.station_name}」退回成還沒做。` : `${order}：「${station.station_name}」記成完成。`
})
async function submit() {
  const { row, station, undo } = asking.value
  const ok = await run(() => (undo ? undoStation : finishStation)(row.id, station.work_station_id), undo ? '已退回' : `${station.station_name}完成`)
  if (!ok) return
  asking.value.open = false
  refresh()
}

await ready
</script>

<template>
  <div>
    <BasePageTitle title="生產進度" />

    <section class="card-surface mb-3 flex flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3 md:mt-3 md:px-6" aria-label="今日進度">
      <h2 class="text-base font-bold md:text-lg">{{ todayText }}</h2>
      <div class="flex min-w-60 flex-1 items-center justify-end gap-4">
        <div class="h-5 w-full max-w-88 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="今日完成率" :aria-valuenow="progress.finish_rate" aria-valuemin="0" aria-valuemax="100">
          <div v-if="progress.finish_rate" class="flex h-full items-center justify-end rounded-full bg-primary pr-2 text-xs text-primary-foreground tabular-nums transition-[width] duration-300" :style="{ width: `${progress.finish_rate}%` }">
            <span v-if="progress.finish_rate >= 12">{{ progress.finish_rate }}%</span>
          </div>
        </div>
        <span class="shrink-0 font-bold italic tabular-nums">完成率 {{ progress.finish_rate }} %</span>
      </div>
      <dl class="flex divide-x divide-border">
        <div class="flex flex-col items-end px-6 md:px-10"><dt class="text-sm font-bold">今日完成</dt><dd class="text-2xl font-bold tabular-nums">{{ progress.finished_today }}</dd></div>
        <div class="flex flex-col items-end pl-6 md:pl-10"><dt class="text-sm font-bold">生產中</dt><dd class="text-2xl font-bold tabular-nums">{{ progress.making }}</dd></div>
      </dl>
    </section>

    <ul v-if="stations.length" class="mb-4 grid grid-cols-3 gap-2 md:flex md:flex-wrap md:gap-3" aria-label="每一站還沒做完的訂單">
      <li v-for="s in stations" :key="s.id" class="md:min-w-32 md:flex-1">
        <button
          v-ripple
          type="button"
          class="card-surface state-layer relative flex w-full items-center justify-between gap-2 px-3 py-2 md:px-5 md:py-3"
          :class="chosen(s) && 'border-primary ring-1 ring-primary'"
          :aria-pressed="chosen(s)"
          :aria-label="`${s.name} 剩 ${s.waiting} 張`"
          :title="chosen(s) ? '看全部訂單' : `只看${s.name}還沒做完的`"
          @click="choose(s)"
        >
          <component :is="stationIcon(s.name)" class="size-7 shrink-0 text-brand md:size-10" stroke-width="1.5" aria-hidden="true" />
          <span class="flex min-w-0 flex-col items-end">
            <span class="max-w-full truncate text-sm font-bold text-muted-foreground">{{ s.name }}</span>
            <span class="text-2xl font-bold italic tabular-nums md:text-3xl" :class="!s.waiting && 'text-muted-foreground'">{{ s.waiting }}</span>
          </span>
        </button>
      </li>
    </ul>

    <BasePageCard class="pt-0 pb-[13px]">
      <BaseTabs v-model="query.status" :tabs="tabs" aria-label="生產狀態" class="-mx-card mb-card" @change="onSearch" />
      <BaseSearchInput v-model="query.search" placeholder="單號、客戶、採購單號、品名、規格" class="mb-4 w-full min-w-0 sm:w-96" @search="onSearch" />

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.work_station_id || query.status !== 'ALL' ? '找不到符合的訂單' : '沒有要出貨的訂單'"
        row-click
        auto-height
        @row-click="open"
      >
        <template #number="{ value }"><span class="font-medium tabular-nums">{{ value }}</span></template>
        <template #production_label="{ value, row }"><Badge :variant="PRODUCTION_VARIANT[row.production]">{{ value }}</Badge></template>
        <template #due_date="{ value, row }"><span class="whitespace-nowrap tabular-nums" :class="row.overdue && 'text-destructive'" :title="row.overdue ? '已過交期' : undefined">{{ day(value) || '-' }}</span></template>
        <template v-for="s in stations" :key="s.id" #[`station_${s.id}`]="{ row }">
          <StationCell v-if="stationOf(row, s.id)" :planned="row.production === 'NONE'" :station="stationOf(row, s.id)" :number="row.number" @click.stop="ask(row, stationOf(row, s.id))" />
          <span v-else class="block h-10 w-full bg-foreground/80" role="img" :aria-label="`${row.number} 不用經過${s.name}`" title="不用經過這一站"></span>
        </template>
        <template #stations="{ value, row }">
          <span class="flex flex-wrap gap-2 py-1"><StationCell v-for="s in value" :key="s.work_station_id" named :planned="row.production === 'NONE'" :station="s" :number="row.number" @click.stop="ask(row, s)" /></span>
        </template>
      </BaseTable>

      <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseConfirmDialog
      v-model:open="asking.open"
      :title="asking.undo ? '站別退回' : '站別完成'"
      :message="question"
      :confirm-text="asking.undo ? '退回' : '完成'"
      :loading="busy"
      @confirm="submit"
    />
  </div>
</template>
