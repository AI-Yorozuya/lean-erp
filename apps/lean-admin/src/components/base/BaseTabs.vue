<script setup>
defineProps({
  tabs: { type: Array, required: true },
  modelValue: { type: [String, Number], required: true }
})
const emit = defineEmits(['update:modelValue', 'change'])
function pick(key, event) {
  event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  emit('update:modelValue', key)
  emit('change', key)
}
</script>

<template>
  <div class="flex overflow-x-auto overflow-y-hidden rounded-t-lg bg-[var(--tab-strip)]" role="tablist">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      v-ripple
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.key"
      class="state-layer relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-t-md px-5 py-2.5 text-base whitespace-nowrap"
      :class="modelValue === tab.key ? 'bg-card font-semibold text-foreground' : 'text-[var(--tab-text)]'"
      @click="pick(tab.key, $event)"
    >
      {{ tab.label }}
      <span
        v-if="tab.count > 0"
        class="relative -top-[7px] -ml-1 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[var(--tab-count)] px-1 text-[10px] leading-none font-semibold text-[var(--tab-count-foreground)] tabular-nums"
      >
        {{ tab.count > 999 ? '999+' : tab.count }}
      </span>
    </button>
  </div>
</template>
