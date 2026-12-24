<script setup>
import { computed, ref, watch } from 'vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from '@lucide/vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  disabled: Boolean
})
const emit = defineEmits(['update:modelValue'])

const today = new Date()
const open = ref(false)

function parse(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{1,2})$/)
  return m ? { year: Number(m[1]), month: Number(m[2]) } : null
}
const fmt = (y, m) => `${y}-${String(m).padStart(2, '0')}`

const selected = computed(() => parse(props.modelValue))
const viewYear = ref(selected.value?.year ?? today.getFullYear())

watch(
  () => props.modelValue,
  (v) => {
    const p = parse(v)
    if (p) viewYear.value = p.year
  }
)

const label = computed(() => {
  const s = selected.value
  return s ? `${s.year} 年 ${s.month} 月` : '選月份'
})
const isCurrentMonth = (y, m) => y === today.getFullYear() && m === today.getMonth() + 1

function pick(m) {
  emit('update:modelValue', fmt(viewYear.value, m))
  open.value = false
}
function pickThisMonth() {
  viewYear.value = today.getFullYear()
  emit('update:modelValue', fmt(today.getFullYear(), today.getMonth() + 1))
  open.value = false
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        v-ripple
        type="button"
        :disabled="disabled"
        class="state-layer relative inline-flex h-9 cursor-pointer items-center gap-2 px-3 text-sm focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        <CalendarIcon class="text-muted-foreground size-4 shrink-0" />
        <span class="whitespace-nowrap tabular-nums">{{ label }}</span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :side-offset="6"
        align="start"
        class="bg-popover text-popover-foreground z-50 w-[260px] rounded-md border p-3 shadow-md outline-none"
      >
        <div class="mb-2 flex items-center justify-between">
          <button
            v-ripple
            type="button"
            class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
            title="前一年"
            @click="viewYear -= 1"
          >
            <ChevronLeft class="size-4" />
          </button>
          <span class="text-sm font-semibold tabular-nums">{{ viewYear }} 年</span>
          <button
            v-ripple
            type="button"
            class="state-layer relative text-muted-foreground flex size-7 cursor-pointer items-center justify-center rounded-full"
            title="後一年"
            @click="viewYear += 1"
          >
            <ChevronRight class="size-4" />
          </button>
        </div>

        <div class="grid grid-cols-3 gap-1">
          <button
            v-for="m in 12"
            :key="m"
            v-ripple
            type="button"
            :class="[
              'state-layer relative flex h-9 cursor-pointer items-center justify-center rounded text-xs',
              selected && selected.year === viewYear && selected.month === m
                ? 'bg-primary text-primary-foreground font-semibold'
                : isCurrentMonth(viewYear, m) && 'bg-muted font-semibold'
            ]"
            @click="pick(m)"
          >
            {{ m }} 月
          </button>
        </div>

        <div class="mt-2 border-t pt-2">
          <button
            v-ripple
            type="button"
            class="state-layer relative text-muted-foreground w-full cursor-pointer rounded py-1 text-xs"
            @click="pickThisMonth"
          >
            本月
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
