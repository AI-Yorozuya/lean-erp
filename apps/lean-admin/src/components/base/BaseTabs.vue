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
  <div class="scroll-hidden flex overflow-x-auto overflow-y-hidden rounded-t-[5px] bg-[var(--tab-track)] shadow-[inset_0_-1px_0_var(--tab-edge)]" role="tablist">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.key"
      class="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 border-r px-card text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      :class="modelValue === tab.key ? 'border-[var(--tab-edge)] bg-card font-semibold text-[var(--tab-on)] not-first:border-l' : 'border-transparent text-muted-foreground hover:text-foreground'"
      @click="pick(tab.key, $event)"
    >
      {{ tab.label }}
      <span
        v-if="tab.count > 0"
        class="inline-flex h-5 min-w-[26px] items-center justify-center rounded-full px-1.5 text-xs leading-none font-medium tabular-nums"
        :class="modelValue === tab.key ? 'bg-[var(--tab-track)]' : 'bg-card'"
      >
        {{ tab.count > 999 ? '999+' : tab.count }}
      </span>
    </button>
  </div>
</template>
