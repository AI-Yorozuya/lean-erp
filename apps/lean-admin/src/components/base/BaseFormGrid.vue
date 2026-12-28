<script setup>
import { provide } from 'vue'

const props = defineProps({
  labelWidth: { type: String, default: 'max-content' },
  columns: { type: Number, default: 1 }
})
provide('formLayout', props)
</script>

<template>
  <div class="form-grid" :style="{ '--form-label-w': labelWidth, '--form-columns': columns }">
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
