<script setup>
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { ImagePlus } from '@lucide/vue'
import { Button } from '@/components/ui/button'

const props = defineProps({
  modelValue: { type: File, default: null },
  currentUrl: { type: String, default: '' },
  accept: { type: String, default: 'image/jpeg,image/png,image/webp' },
  hint: { type: String, default: 'JPG、PNG、WebP，5MB 以內' },
  error: Boolean
})
const emit = defineEmits(['update:modelValue'])
const item = inject('formItem', null)
const input = ref(null)
const localUrl = ref('')

watch(
  () => props.modelValue,
  (file) => {
    if (localUrl.value) URL.revokeObjectURL(localUrl.value)
    localUrl.value = file ? URL.createObjectURL(file) : ''
  }
)
onBeforeUnmount(() => {
  if (localUrl.value) URL.revokeObjectURL(localUrl.value)
})

const preview = computed(() => localUrl.value || props.currentUrl)
function onChange(e) {
  emit('update:modelValue', e.target.files?.[0] ?? null)
  e.target.value = ''
}
</script>

<template>
  <div class="flex min-w-0 items-center gap-3">
    <div
      :class="[
        'flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted',
        error ? 'border-destructive' : 'border-input'
      ]"
    >
      <img v-if="preview" :src="preview" alt="預覽" class="size-full object-contain" />
      <ImagePlus v-else class="size-6 text-muted-foreground" />
    </div>
    <div class="flex min-w-0 flex-col gap-1">
      <div class="flex items-center gap-1">
        <Button type="button" variant="outline" class="h-control w-btn" @click="input?.click()">{{
          preview ? '換一張' : '選擇圖片'
        }}</Button>
        <slot name="actions" />
      </div>
      <span class="max-w-56 truncate text-xs text-muted-foreground">{{ modelValue?.name || hint }}</span>
    </div>
    <input
      :id="item?.id"
      ref="input"
      type="file"
      class="sr-only"
      :accept="accept"
      :aria-describedby="item?.describedBy.value"
      :aria-invalid="error || undefined"
      @change="onChange"
    />
  </div>
</template>
