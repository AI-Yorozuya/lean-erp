<script setup>
import { computed, provide } from 'vue'

const props = defineProps({
  labelPosition: { type: String, default: 'right' },
  labelWidth: { type: String, default: 'max-content' },
  columns: { type: Number, default: 1 }
})
provide('formLayout', props)

const side = computed(() => props.labelPosition !== 'top')
</script>

<template>
  <div :class="side && 'form-grid'" :style="side ? { '--form-label-w': labelWidth, '--form-columns': columns } : undefined">
    <slot />
  </div>
</template>

<style scoped>
.form-grid {
  display: grid;
  column-gap: 24px;
  grid-template-columns: var(--form-label-w) minmax(0, 1fr);
}
@media (width >= 640px) {
  .form-grid {
    grid-template-columns: repeat(var(--form-columns), var(--form-label-w) minmax(0, 1fr));
  }
}
</style>
