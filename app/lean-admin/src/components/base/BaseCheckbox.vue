<script setup>
import { Check } from '@lucide/vue'

defineProps({ modelValue: Boolean, label: String, disabled: Boolean })
const emit = defineEmits(['update:modelValue', 'change'])
function toggle(e) {
  emit('update:modelValue', e.target.checked)
  emit('change', e.target.checked)
}
</script>

<template>
  <label class="inline-flex cursor-pointer items-center gap-2 text-sm" :class="{ 'cursor-not-allowed opacity-50': disabled }">
    <span class="relative inline-flex size-4 shrink-0">
      <input
        type="checkbox"
        class="peer absolute inset-0 cursor-pointer opacity-0"
        :checked="modelValue"
        :disabled="disabled"
        @change="toggle"
      />
      <span
        class="flex size-4 items-center justify-center rounded-sm border border-input bg-card peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
      >
        <Check v-if="modelValue" class="size-3 text-primary-foreground" />
      </span>
    </span>
    <span v-if="label || $slots.default"
      ><slot>{{ label }}</slot></span
    >
  </label>
</template>
