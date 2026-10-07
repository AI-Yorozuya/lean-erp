<script setup>
// 確認對話框：作廢、改成不在職這種要多問一次的動作（照 top-admin BaseConfirmDialog）。
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { TriangleAlert } from '@lucide/vue'
import BaseConfirmButton from './BaseConfirmButton.vue'
import BaseCancelButton from './BaseCancelButton.vue'

defineProps({
  open: Boolean,
  title: { type: String, default: '確認' },
  message: { type: String, default: '確定要執行此操作嗎？' },
  confirmText: { type: String, default: '確定' },
  cancelText: { type: String, default: '取消' },
  variant: { type: String, default: 'default' }, // 'default' | 'danger'
  loading: Boolean,
})
const emit = defineEmits(['update:open', 'confirm', 'cancel'])

function handleCancel() {
  emit('cancel')
  emit('update:open', false)
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <TriangleAlert v-if="variant === 'danger'" class="size-5 text-destructive" />
          {{ title }}
        </DialogTitle>
        <DialogDescription class="sr-only">{{ message }}</DialogDescription>
      </DialogHeader>
      <div class="py-4 text-sm text-muted-foreground">
        <slot>{{ message }}</slot>
      </div>
      <DialogFooter class="flex justify-end gap-xs">
        <BaseCancelButton :disabled="loading" @click="handleCancel">{{ cancelText }}</BaseCancelButton>
        <BaseConfirmButton :variant="variant" :loading="loading" @click="emit('confirm')">{{ confirmText }}</BaseConfirmButton>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
