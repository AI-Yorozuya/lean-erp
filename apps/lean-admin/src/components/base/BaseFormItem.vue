<script setup>
import { provide, inject, useId, computed } from 'vue'

const props = defineProps({ label: String, required: Boolean, error: String })
const id = useId()
const describedBy = computed(() => (props.error ? `${id}-error` : undefined))
provide('formItem', { id, describedBy, invalid: computed(() => !!props.error) })

const layout = inject('formLayout', null)
const position = computed(() => layout?.labelPosition ?? 'top')
const side = computed(() => position.value !== 'top')
</script>

<template>
  <div class="mb-[18px]" :class="side && 'col-span-2 grid grid-cols-subgrid gap-x-0'">
    <label
      v-if="label"
      :for="id"
      class="text-sm text-foreground"
      :class="[
        required && 'is-required',
        side ? 'flex h-control items-start pr-3 leading-[var(--height-control)]' : 'mb-2 block w-fit leading-[22px]',
        position === 'right' && 'justify-end text-right'
      ]"
    >
      {{ label }}
    </label>
    <div class="relative flex min-w-0 flex-1 flex-wrap items-center" :class="side && !label && 'col-start-2'">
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
