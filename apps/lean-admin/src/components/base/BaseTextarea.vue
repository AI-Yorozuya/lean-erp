<script setup>
import { inject } from 'vue'
import { cn } from '@/lib/utils'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  modelValue: String,
  rows: { type: Number, default: 3 },
  placeholder: String,
  disabled: Boolean,
  error: Boolean,
  class: String
})
const emit = defineEmits(['update:modelValue'])
const item = inject('formItem', null)
</script>

<template>
  <textarea
    v-bind="$attrs"
    :id="item?.id"
    :aria-describedby="item?.describedBy.value"
    :value="modelValue"
    :rows="rows"
    :placeholder="placeholder"
    :disabled="disabled"
    :aria-invalid="error || undefined"
    :class="
      cn(
        'flex w-full resize-y rounded-md border bg-card px-3 py-2 text-base text-foreground transition-all sm:text-sm',
        'placeholder:text-muted-foreground/70 focus:border-transparent focus:ring-2 focus:ring-ring focus:outline-none',
        'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
        error ? 'border-destructive focus:ring-destructive/30' : 'border-input',
        props.class
      )
    "
    @input="emit('update:modelValue', $event.target.value)"
  />
</template>
