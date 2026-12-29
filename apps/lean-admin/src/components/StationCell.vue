<script setup>
import { computed } from 'vue'
import { localTime } from '@/lib/format'

const props = defineProps({ station: { type: Object, required: true }, number: { type: String, required: true }, named: Boolean, planned: Boolean })
const done = computed(() => !props.planned && props.station.finished)
const text = computed(() => (props.planned ? '未開始' : done.value ? '完成' : '未完成'))
const time = computed(() => (done.value ? localTime(props.station.finish_time).slice(5) : ''))
</script>

<template>
  <button
    v-ripple
    type="button"
    :disabled="planned"
    class="state-layer relative inline-flex h-10 items-center justify-center gap-2 border text-xs tabular-nums focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    :class="[
      named ? 'min-w-24 px-3 text-sm' : 'w-full',
      planned ? 'border-dashed border-input text-muted-foreground' : done ? 'border-transparent bg-[var(--tag-success)] text-success' : 'border-input bg-card text-foreground',
    ]"
    :aria-label="`${number} ${station.station_name} ${text}`"
    :title="planned ? '還沒開始生產' : done ? `${station.staff_name} 完成，按一下可以退回` : '按一下完成'"
  >
    <span v-if="named">{{ station.station_name }}</span>
    <span v-if="time && !named">{{ time }}</span>
  </button>
</template>
