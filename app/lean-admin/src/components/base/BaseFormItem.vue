<script setup>
import { provide, inject, useId, computed } from 'vue'

const props = defineProps({ label: String, required: Boolean, error: String, span: { type: Number, default: 1 } })
const id = useId()
const describedBy = computed(() => (props.error ? `${id}-error` : undefined))
provide('formItem', { id, describedBy, invalid: computed(() => !!props.error) })

const side = inject('formLayout', null) !== null
</script>

<template>
  <div class="mb-[18px]" :class="side && 'form-item'" :style="side ? { '--form-item-tracks': span * 2 } : undefined">
    <label
      v-if="label"
      :for="id"
      class="text-sm text-foreground"
      :class="[
        required && 'is-required',
        side ? 'flex h-control items-start justify-end pr-3 text-right leading-[var(--height-control)]' : 'mb-2 block w-fit leading-[22px]',
      ]"
    >
      {{ label }}
    </label>
    <div class="relative flex min-w-0 flex-1 flex-wrap items-center" :class="side && 'col-start-2 -col-end-1'">
      <slot />
      <Transition name="zoom-in-top">
        <p
          v-if="error"
          :id="`${id}-error`"
          class="absolute top-full left-0 pt-0.5 text-xs leading-none text-destructive"
          role="alert"
        >
          {{ error }}
        </p>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.form-item {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: span 2;
  column-gap: 0;
}
@media (width >= 640px) {
  .form-item {
    grid-column: span var(--form-item-tracks);
  }
}
.is-required::before {
  content: '*';
  margin-right: 4px;
  color: var(--destructive);
}
.zoom-in-top-enter-active,
.zoom-in-top-leave-active {
  transition:
    transform 0.3s cubic-bezier(0.23, 1, 0.32, 1),
    opacity 0.3s cubic-bezier(0.23, 1, 0.32, 1);
  transform-origin: center top;
}
.zoom-in-top-enter-from,
.zoom-in-top-leave-active {
  opacity: 0;
  transform: scaleY(0);
}
</style>
