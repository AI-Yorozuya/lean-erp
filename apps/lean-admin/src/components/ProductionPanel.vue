<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { Check } from '@lucide/vue'
import { finishStation, getProduction, startProduction, undoStation } from '@/api'
import { Button } from '@/components/ui/button'
import { BaseConfirmDialog, BasePageLoading, BaseTitleCard } from '@/components/base'
import ProductionPrint from '@/components/ProductionPrint.vue'
import { useAction } from '@/composables/useAction'
import { errorText } from '@/lib/errors'
import { day, localTime, quantity } from '@/lib/format'
import { sizeText } from '@/lib/pricing'
import { openPrint } from '@/lib/print'
import { useSession } from '@/session'

const props = defineProps({ orderId: { type: Number, required: true }, unsaved: Boolean })
const emit = defineEmits(['change', 'loaded', 'pick'])

const session = useSession()
const production = ref(null)
const failed = ref('')
const { busy, run } = useAction()
const canPlan = computed(() => session.user.value?.role !== 'WORKER' && production.value?.editable)
const started = computed(() => production.value?.production !== 'NONE')
const planned = computed(() => production.value?.stations.length > 0)

let seq = 0
async function load() {
  const mine = ++seq
  failed.value = ''
  production.value = null
  try {
    const found = await getProduction(props.orderId)
    if (mine !== seq) return
    production.value = found
    emit('loaded', found)
  } catch (err) {
    if (mine === seq) failed.value = errorText(err, '載入失敗，重新整理再試一次')
  }
}
const ready = load()
watch(() => props.orderId, load)
defineExpose({ ready })

function show(found) {
  production.value = found
  emit('change', found)
}

const finish = (station) => run(async () => show(await finishStation(props.orderId, station.work_station_id)), `${station.station_name}完成`)
const undoing = ref({ open: false, station: null })
async function undo() {
  if (await run(async () => show(await undoStation(props.orderId, undoing.value.station.work_station_id)), '已退回')) undoing.value.open = false
}

const start = () => run(async () => show(await startProduction(props.orderId)), '開始生產了')
const printing = ref(false)
async function print() {
  printing.value = true
  await nextTick()
  await openPrint(`生產單 ${production.value.number}`, () => { printing.value = false })
}
const about = (item) => [item.spec, sizeText(item)].filter(Boolean).join('、')
</script>

<template>
  <div class="card-stack">
    <BasePageLoading v-if="failed || !production" :failed="failed" />
    <template v-else>
      <BaseTitleCard title="生產進度">
        <template #actions>
          <Button v-if="planned" size="xs" variant="outline" class="min-w-17" @click="print">列印</Button>
          <Button v-if="canPlan" size="xs" variant="outline" class="min-w-17" @click="emit('pick')">{{ planned ? '改站別' : '選站別' }}</Button>
          <Button v-if="canPlan && !started && planned" size="xs" class="min-w-17" :disabled="busy || unsaved" @click="start">開始生產</Button>
        </template>

        <p v-if="!started && production.editable && planned" class="mb-4 text-sm" :class="unsaved ? 'text-destructive' : 'text-muted-foreground'">{{ unsaved ? '訂單有改動還沒儲存，先儲存再開始生產。' : '還沒開始生產，要經過的站如下。' }}</p>
        <p v-if="!planned" class="py-8 text-center text-sm text-muted-foreground">{{ production.editable ? '還沒選站別。不用生產的訂單可以直接出貨。' : '這張訂單沒有經過生產，已經出完了。' }}</p>
        <ul v-else class="divide-y divide-border rounded-md border border-border" aria-label="站別">
          <li v-for="station in production.stations" :key="station.work_station_id" class="flex min-h-14 items-center gap-3 px-3 py-2 text-sm">
            <span class="min-w-0 flex-1 break-words font-medium">{{ station.station_name }}</span>
            <template v-if="station.finished">
              <span class="flex flex-wrap justify-end gap-x-3 text-xs text-muted-foreground tabular-nums"><span>{{ station.staff_name }}</span><span>{{ localTime(station.finish_time) }}</span></span>
              <span class="inline-flex items-center gap-1 font-medium text-success"><Check class="size-4" />完成</span>
              <Button v-if="started" variant="outline" size="sm" class="min-w-17 max-md:h-10" :disabled="busy" @click="undoing = { open: true, station }">退回</Button>
            </template>
            <Button v-else-if="started" size="sm" class="min-w-17 max-md:h-10" :disabled="busy" @click="finish(station)">完成</Button>
          </li>
        </ul>
      </BaseTitleCard>

      <BaseTitleCard title="品項">
        <ol class="divide-y divide-border" aria-label="生產品項">
          <li v-for="(item, i) in production.items" :key="item.sales_order_item_id" class="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3 text-sm first:pt-0 last:pb-0">
            <p class="min-w-0 flex-1 basis-60 break-words"><span class="mr-2 text-muted-foreground tabular-nums">{{ i + 1 }}</span><span class="font-medium">{{ item.name }}</span><span v-if="about(item)" class="ml-3 text-muted-foreground">{{ about(item) }}</span></p>
            <p class="tabular-nums"><span class="font-medium">{{ quantity(item.quantity_hundredths) }}</span> {{ item.unit }}<span v-if="item.due_date" class="ml-3 text-muted-foreground">交期 {{ day(item.due_date) }}</span></p>
          </li>
        </ol>
      </BaseTitleCard>
    </template>

    <ProductionPrint v-if="printing" :production="production" />
    <BaseConfirmDialog
      v-model:open="undoing.open"
      title="退回"
      :message="`「${undoing.station?.station_name}」退回成還沒做。`"
      confirm-text="退回"
      :loading="busy"
      @confirm="undo"
    />
  </div>
</template>
