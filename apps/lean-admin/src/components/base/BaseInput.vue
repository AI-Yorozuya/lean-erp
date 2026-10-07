<script setup>
// 輸入框：可清除（clearable）、後面可接單位（#append）。照 top-admin BaseInput。
import { computed, useSlots, inject } from 'vue'
import { X } from '@lucide/vue'
import { cn } from '@/lib/utils'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  modelValue: [String, Number],
  type: { type: String, default: 'text' },
  placeholder: String,
  disabled: Boolean,
  error: Boolean,
  clearable: Boolean,
  class: String,
})
const emit = defineEmits(['update:modelValue'])
const slots = useSlots()
const item = inject('formItem', null) // 在 BaseFormItem 裡：標籤綁到這格

const inputClasses = computed(() =>
  cn(
    'flex h-control w-full border bg-card px-3 py-2 text-base text-foreground transition-all sm:text-sm',
    'placeholder:text-muted-foreground/70 focus:border-transparent focus:ring-2 focus:ring-ring focus:outline-none',
    'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
    props.error ? 'border-destructive focus:ring-destructive/30' : 'border-input',
    props.clearable && 'pr-9',
    slots.append ? 'rounded-l-md' : 'rounded-md',
  ),
)
const showClear = computed(() => props.clearable && !props.disabled && props.modelValue !== '' && props.modelValue != null)
</script>

<template>
  <div :class="cn('relative flex w-full items-stretch', props.class)">
    <div class="relative flex-1">
      <input
        v-bind="$attrs"
        :id="item?.id"
        :aria-describedby="item?.describedBy.value"
        :type="type"
        :value="modelValue"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-invalid="error || undefined"
        :class="inputClasses"
        @input="emit('update:modelValue', $event.target.value)"
      />
      <button
        v-if="showClear"
        type="button"
        tabindex="-1"
        aria-label="清除"
        class="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        @mousedown.prevent="emit('update:modelValue', '')"
      >
        <X class="size-3.5" />
      </button>
    </div>
    <div v-if="slots.append" class="flex items-center rounded-r-md border border-l-0 border-input bg-muted px-3 text-sm text-muted-foreground">
      <slot name="append" />
    </div>
  </div>
</template>
