<script setup>
// 對話框的確定鈕。送出中：字換成「送出中…」並鎖住，不轉圈也不留原本的字
// （.agents/skills/engineering-craft/畫面心法.md 回饋與狀態第 1 條）。寬度固定（w-btn），換字時版面不跳。
import { Button } from '@/components/ui/button'

defineProps({
  disabled: Boolean,
  loading: Boolean,
  loadingText: { type: String, default: '送出中…' },
  variant: { type: String, default: 'default' }, // 'default' | 'danger'
})
defineEmits(['click'])
</script>

<template>
  <Button
    class="h-control w-btn"
    :variant="variant === 'danger' ? 'destructive' : 'default'"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    @click="$emit('click')"
  >
    <template v-if="loading">{{ loadingText }}</template>
    <slot v-else>確定</slot>
  </Button>
</template>
