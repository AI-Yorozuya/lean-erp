<script setup>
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
  compact: Boolean,
  class: String
})
const emit = defineEmits(['update:modelValue'])
const slots = useSlots()
const item = inject('formItem', null)

const inputClasses = computed(() =>
  cn(
    'flex h-control w-full border bg-card px-3 py-2 text-base text-foreground transition-all sm:text-sm',
    'placeholder:text-muted-foreground/70 focus:border-transparent focus:ring-2 focus:ring-ring focus:outline-none',
    'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
    props.error ? 'border-destructive focus:ring-destructive/30' : 'border-input',
    props.clearable && 'pr-9',
    props.compact && 'px-1.5 text-right tabular-nums',
    slots.append ? 'rounded-l-md' : 'rounded-md'
  )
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
        v-ripple
        type="button"
        tabindex="-1"
        aria-label="清除"
        class="state-layer absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground"
        @mousedown.prevent="emit('update:modelValue', '')"
      >
        <X class="size-3.5" />
      </button>
    </div>
    <div
      v-if="slots.append"
      :class="cn('flex items-center rounded-r-md border border-l-0 border-input bg-muted px-3 text-sm text-muted-foreground', compact && 'w-[42px] justify-center px-0')"
    >
      <slot name="append" />
    </div>
  </div>
</template>
