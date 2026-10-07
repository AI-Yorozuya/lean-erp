<script setup>
// 表單一格：標籤（必填打紅星）、提示、欄位、錯誤訊息貼在欄位下面。
// 標籤用 for 綁到裡面的欄位（provide 一個 id 給 BaseInput／BaseInputNumber／BaseSelect），
// 提示和錯誤用 aria-describedby 接上：螢幕閱讀器念得出「公司名，必填」和錯在哪。
import { provide, useId, computed } from 'vue'

const props = defineProps({ label: String, required: Boolean, hint: String, error: String })
const id = useId()
const describedBy = computed(() => [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(' ') || undefined)
provide('formItem', { id, describedBy, invalid: computed(() => !!props.error) })
</script>

<template>
  <div class="space-y-1.5">
    <div v-if="label || hint">
      <label v-if="label" :for="id" class="block text-sm font-medium text-foreground">
        {{ label }}<span v-if="required" class="ml-0.5 text-destructive" aria-hidden="true">*</span>
      </label>
      <p v-if="hint" :id="`${id}-hint`" class="mt-0.5 text-xs text-muted-foreground">{{ hint }}</p>
    </div>
    <slot />
    <p v-if="error" :id="`${id}-error`" class="text-xs text-destructive" role="alert">{{ error }}</p>
  </div>
</template>
