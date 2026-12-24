<script setup>
import { computed, provide } from 'vue'

const props = defineProps({
  labelPosition: { type: String, default: 'right' },
  labelWidth: { type: String, default: 'auto' }
})
provide('formLayout', props)

const side = computed(() => props.labelPosition !== 'top')
</script>

<template>
  <div
    :class="side && 'grid grid-cols-[var(--form-label-w)_minmax(0,1fr)]'"
    :style="side ? { '--form-label-w': labelWidth === 'auto' ? 'max-content' : labelWidth } : undefined"
  >
    <slot />
  </div>
</template>
