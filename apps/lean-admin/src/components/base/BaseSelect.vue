<script setup>
import { computed, inject } from 'vue'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { LOCKED } from '@/lib/field'

// 外部限制：reka-ui 的 Select 不收 '' 和 null 當值，所以空值轉成哨兵字串，外面照常用 null。
const NONE = '__none__'
const props = defineProps({
  modelValue: [String, Number, Boolean, null],
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '請選擇' },
  disabled: Boolean,
  error: Boolean,
  ariaLabel: String,
  class: String
})
const emit = defineEmits(['update:modelValue', 'change'])
const item = inject('formItem', null)

const toKey = (v) => (v === null || v === undefined || v === '' ? NONE : String(v))
const inner = computed({
  get: () =>
    props.modelValue === null || props.modelValue === undefined || props.modelValue === '' ? undefined : toKey(props.modelValue),
  set: (k) => {
    const opt = props.options.find((o) => toKey(o.value) === k)
    const v = opt ? opt.value : null
    emit('update:modelValue', v)
    emit('change', v)
  }
})
const hasNullOption = computed(() => props.options.some((o) => toKey(o.value) === NONE))
const value = computed({
  get: () => inner.value ?? (hasNullOption.value ? NONE : undefined),
  set: (k) => (inner.value = k)
})
</script>

<template>
  <Select v-model="value" :disabled="disabled">
    <SelectTrigger
      :id="item?.id"
      :aria-describedby="item?.describedBy.value"
      :aria-label="item ? undefined : ariaLabel || placeholder"
      :aria-invalid="error || undefined"
      :class="cn('h-control w-full cursor-pointer bg-card pr-3 text-sm', LOCKED, props.class)"
    >
      <SelectValue :placeholder="placeholder" />
    </SelectTrigger>
    <SelectContent>
      <SelectItem v-for="o in options" :key="toKey(o.value)" :value="toKey(o.value)" :disabled="o.disabled">{{
        o.label
      }}</SelectItem>
    </SelectContent>
  </Select>
</template>
