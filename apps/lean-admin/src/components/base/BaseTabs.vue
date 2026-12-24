<script setup>
defineProps({
  tabs: { type: Array, required: true },
  modelValue: { type: [String, Number], required: true }
})
const emit = defineEmits(['update:modelValue', 'change'])
function pick(key) {
  emit('update:modelValue', key)
  emit('change', key)
}
</script>

<template>
  <div class="flex border-b border-border" role="tablist">
    <button
      v-for="(tab, i) in tabs"
      :key="tab.key"
      v-ripple
      type="button"
      role="tab"
      :aria-selected="modelValue === tab.key"
      class="state-layer relative -mb-px inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 pt-3.5 pb-3 text-[15px] whitespace-nowrap"
      :class="[
        i === 0 ? 'pr-5 pl-[var(--spacing-card)]' : 'px-5',
        modelValue === tab.key
          ? 'border-[var(--nav-active-bar)] font-semibold text-[var(--nav-active-foreground)]'
          : 'border-transparent text-muted-foreground'
      ]"
      @click="pick(tab.key)"
    >
      {{ tab.label }}
      <span
        v-if="tab.count > 0"
        class="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums"
        :class="
          modelValue === tab.key
            ? 'bg-[var(--nav-active-bar)] text-[var(--nav-active-bar-foreground)]'
            : 'bg-destructive/10 text-destructive'
        "
      >
        {{ tab.count > 999 ? '999+' : tab.count }}
      </span>
    </button>
  </div>
</template>
