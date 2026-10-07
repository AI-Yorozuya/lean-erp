<script setup>
// 表單對話框：標題列 / 可捲的內容 / 取消＋確定。新增、修改、選東西都用它（照 top-admin BaseFormDialog）。
// 按 Enter 送出：內容包在 <form> 裡，submit 就 emit confirm。
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import BaseConfirmButton from './BaseConfirmButton.vue'
import BaseCancelButton from './BaseCancelButton.vue'

const props = defineProps({
  open: Boolean,
  title: { type: String, default: '' },
  confirmText: { type: String, default: '確定' },
  cancelText: { type: String, default: '取消' },
  confirmVariant: { type: String, default: 'default' },
  loading: Boolean,
  width: String,
  hideFooter: Boolean,
  hideConfirm: Boolean,
  bodyClass: String,
  minHeight: { type: String, default: 'auto' },
})
const emit = defineEmits(['update:open', 'confirm', 'cancel'])

function handleCancel() {
  emit('cancel')
  emit('update:open', false)
}
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent
      class="flex max-h-[85vh] flex-col gap-0 p-0 sm:max-w-3xl"
      :style="{ minHeight, ...(width ? { width, maxWidth: `min(${width}, calc(100% - 2rem))` } : {}) }"
    >
      <DialogHeader class="shrink-0 border-b border-border/60 px-8 py-5">
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription class="sr-only">{{ title }}</DialogDescription>
      </DialogHeader>

      <form
        :id="`dlg-${title}`"
        :class="['scroll-thin flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-8 py-6', bodyClass]"
        @submit.prevent="!loading && emit('confirm')"
      >
        <slot />
        <button type="submit" class="hidden" tabindex="-1" />
      </form>

      <DialogFooter v-if="!hideFooter" class="flex shrink-0 justify-end gap-xs border-t border-border/60 px-8 py-5">
        <slot name="footer">
          <BaseCancelButton :disabled="loading" @click="handleCancel">{{ cancelText }}</BaseCancelButton>
          <BaseConfirmButton v-if="!hideConfirm" :variant="confirmVariant" :loading="loading" @click="emit('confirm')">{{ confirmText }}</BaseConfirmButton>
        </slot>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
