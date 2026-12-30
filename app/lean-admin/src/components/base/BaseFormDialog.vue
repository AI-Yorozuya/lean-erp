<script setup>
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import BaseConfirmButton from './BaseConfirmButton.vue'
import BaseCancelButton from './BaseCancelButton.vue'

defineProps({
  open: Boolean,
  title: { type: String, default: '' },
  confirmText: { type: String, default: '確定' },
  cancelText: { type: String, default: '取消' },
  confirmVariant: { type: String, default: 'default' },
  loading: Boolean,
  width: String,
  hideFooter: Boolean,
  hideConfirm: Boolean,
})
const emit = defineEmits(['update:open', 'confirm', 'cancel', 'close-auto-focus'])

function handleCancel() {
  emit('cancel')
  emit('update:open', false)
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="flex max-h-[90dvh] md:max-h-[85vh] flex-col gap-0 p-0 sm:max-w-3xl"
      @close-auto-focus="emit('close-auto-focus', $event)"
      :style="width ? { width, maxWidth: `min(${width}, calc(100% - 2rem))` } : undefined"
    >
      <DialogHeader class="shrink-0 border-b border-border/60 px-5 py-4 md:px-8 md:py-5">
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription class="sr-only">{{ title }}</DialogDescription>
      </DialogHeader>

      <form
        class="scroll-hidden flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-5 md:px-8 md:py-6"
        @submit.prevent="!loading && emit('confirm')"
      >
        <slot />
        <button type="submit" class="hidden" tabindex="-1" />
      </form>

      <DialogFooter v-if="!hideFooter" class="flex shrink-0 justify-end gap-3 border-t border-border/60 px-5 py-3 md:px-8">
        <slot name="footer">
          <BaseCancelButton :disabled="loading" @click="handleCancel">{{ cancelText }}</BaseCancelButton>
          <BaseConfirmButton v-if="!hideConfirm" :variant="confirmVariant" :loading="loading" @click="emit('confirm')">{{
            confirmText
          }}</BaseConfirmButton>
        </slot>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
