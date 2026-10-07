<script setup>
// 數字輸入：[−] 數字 [+]，min/max 夾住（照 top-admin BaseInputNumber）。空著是 null（例：還沒定價）。
import { computed, inject } from 'vue'
import { Minus, Plus } from '@lucide/vue'
import { cn } from '@/lib/utils'

const props = defineProps({
  modelValue: { type: Number, default: null },
  min: { type: Number, default: -Infinity },
  max: { type: Number, default: Infinity },
  step: { type: Number, default: 1 },
  placeholder: String,
  disabled: Boolean,
  error: Boolean,
  size: { type: String, default: 'default' }, // 'sm' | 'default'
  class: String,
})
const emit = defineEmits(['update:modelValue', 'change'])
const item = inject('formItem', null) // 在 BaseFormItem 裡：標籤綁到這格

const clamp = (v) => Math.min(props.max, Math.max(props.min, v))
const canDecrease = computed(() => !props.disabled && (props.modelValue ?? 0) - props.step >= props.min)
const canIncrease = computed(() => !props.disabled && (props.modelValue ?? 0) + props.step <= props.max)
function set(v) {
  emit('update:modelValue', v)
  emit('change', v)
}
function onInput(e) {
  const raw = e.target.value.replace(/[^\d-]/g, '')
  if (raw === '' || raw === '-') return set(null)
  const n = clamp(Number(raw))
  e.target.value = n
  set(n)
}
const btn = 'flex shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent'
</script>

<template>
  <div
    :class="cn(
      'flex items-stretch overflow-hidden rounded-md border bg-card focus-within:ring-2 focus-within:ring-ring',
      size === 'sm' ? 'h-control-sm' : 'h-control',
      error ? 'border-destructive' : 'border-input',
      disabled && 'bg-muted',
      props.class,
    )"
  >
    <button type="button" tabindex="-1" aria-label="減少" :class="[btn, size === 'sm' ? 'w-7' : 'w-9', 'border-r border-input']" :disabled="!canDecrease" @click="set(clamp((modelValue ?? 0) - step))">
      <Minus class="size-3.5" />
    </button>
    <input
      :id="item?.id"
      :aria-describedby="item?.describedBy.value"
      type="text"
      inputmode="numeric"
      :value="modelValue ?? ''"
      :placeholder="placeholder"
      :disabled="disabled"
      class="w-full min-w-0 bg-transparent px-2 text-center text-base tabular-nums outline-none disabled:cursor-not-allowed sm:text-sm"
      @input="onInput"
    />
    <button type="button" tabindex="-1" aria-label="增加" :class="[btn, size === 'sm' ? 'w-7' : 'w-9', 'border-l border-input']" :disabled="!canIncrease" @click="set(clamp((modelValue ?? 0) + step))">
      <Plus class="size-3.5" />
    </button>
  </div>
</template>
