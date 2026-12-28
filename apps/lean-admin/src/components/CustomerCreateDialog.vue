<script setup>
// 畫面：當場新增客戶對話框
import { ref, watch } from 'vue'
import { createCustomer } from '@/api'
import { BaseFormDialog, BaseFormGrid, BaseFormItem, BaseInput } from '@/components/base'
import { blankCustomer, customerErrors, customerPayload } from '@/lib/customer'
import { errorText } from '@/lib/errors'
import { toast, toastDone } from '@/lib/toast'

const props = defineProps({ open: Boolean, name: { type: String, default: '' } })
const emit = defineEmits(['update:open', 'created'])

const form = ref(blankCustomer())
const errors = ref({})
const loading = ref(false)
watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    form.value = { ...blankCustomer(), name: props.name }
    errors.value = {}
  },
)

async function save() {
  const payload = customerPayload(form.value)
  errors.value = customerErrors(form.value)
  if (Object.keys(errors.value).length) return
  loading.value = true
  try {
    const created = await createCustomer(payload)
    toastDone('已儲存')
    emit('created', created)
    emit('update:open', false)
  } catch (err) {
    toast(errorText(err, '儲存失敗，稍後再試一次'))
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <BaseFormDialog :open="open" title="新增客戶" :loading="loading" confirm-text="儲存" width="460px" @update:open="emit('update:open', $event)" @confirm="save">
    <p class="mb-4 text-sm text-muted-foreground">先填這兩樣就能報價，其他資料之後到「客戶」補。</p>
    <BaseFormGrid>
      <BaseFormItem label="名稱" required :error="errors.name">
        <BaseInput v-model="form.name" name="customer-name" autocomplete="off" maxlength="100" :error="!!errors.name" />
      </BaseFormItem>
      <BaseFormItem label="電話"><BaseInput v-model="form.phone" name="phone" autocomplete="off" maxlength="50" /></BaseFormItem>
    </BaseFormGrid>
  </BaseFormDialog>
</template>
