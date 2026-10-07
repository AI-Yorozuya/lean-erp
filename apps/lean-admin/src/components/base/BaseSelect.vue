<script setup>
// 下拉選單：options=[{ value, label }]（照 top-admin BaseSelect 的介面，底下用 shadcn 的 Select）。
// reka-ui 不收 '' 和 null 當值，這裡用一個哨兵字串幫你轉，外面照常用 null。
import { computed, inject } from 'vue'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { cn } from '@/lib/utils'

const NONE = '__none__'
const props = defineProps({
  modelValue: [String, Number, Boolean, null],
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '請選擇' },
  disabled: Boolean,
  error: Boolean,
  ariaLabel: String,
  class: String,
})
const emit = defineEmits(['update:modelValue', 'change'])
const item = inject('formItem', null) // 在 BaseFormItem 裡：標籤綁到這格

const toKey = (v) => (v === null || v === undefined || v === '' ? NONE : String(v))
const inner = computed({
  get: () => (props.modelValue === null || props.modelValue === undefined || props.modelValue === '' ? undefined : toKey(props.modelValue)),
  set: (k) => {
    const opt = props.options.find((o) => toKey(o.value) === k)
    const v = opt ? opt.value : null
    emit('update:modelValue', v)
    emit('change', v)
  },
})
const hasNullOption = computed(() => props.options.some((o) => toKey(o.value) === NONE))
// 有「全部」這種 null 選項時，modelValue 是 null 也要顯示它
const value = computed({
  get: () => inner.value ?? (hasNullOption.value ? NONE : undefined),
  set: (k) => (inner.value = k),
})
</script>

<template>
  <Select v-model="value" :disabled="disabled">
    <SelectTrigger
      :id="item?.id"
      :aria-describedby="item?.describedBy.value"
      :aria-label="item ? undefined : ariaLabel || placeholder"
      :aria-invalid="error || undefined"
      :class="cn('h-control w-full cursor-pointer bg-card pr-3 text-base sm:text-sm', props.class)"
    >
      <SelectValue :placeholder="placeholder" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="o in options" :key="toKey(o.value)" :value="toKey(o.value)" :disabled="o.disabled">{{ o.label }}</SelectItem>
    </SelectContent>
  </Select>
</template>
