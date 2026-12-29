<script setup>
// 畫面：公司資料
import { ref } from 'vue'
import { getCompanyProfile, saveCompanyProfile } from '@/api'
import { Button } from '@/components/ui/button'
import { BasePageTitle, BasePageCard, BasePageLoading, BaseFormGrid, BaseFormItem, BaseInput, BaseSelect, BaseTextarea, BaseImageUpload } from '@/components/base'
import { useDirty } from '@/composables/useDirty'
import { errorText } from '@/lib/errors'
import { pageReady } from '@/lib/pageReady'
import { toast, toastDone } from '@/lib/toast'

const CAI = [
  { value: 90000, label: '30 × 30 公分' },
  { value: 91809, label: '30.3 × 30.3 公分' },
]
const STAMP_TYPES = ['image/png', 'image/jpeg']
const STAMP_MAX_BYTES = 500 * 1024

const form = ref(null)
const errors = ref({})
const failed = ref('')
const saving = ref(false)
const { dirty, markSaved } = useDirty(form)

function show(profile) {
  form.value = { name: profile.name, tax_id: profile.tax_id, phone: profile.phone, address: profile.address, terms: profile.terms, cai_mm2: profile.cai_mm2, stamp: profile.stamp }
  markSaved()
}
async function load() {
  try {
    show(await getCompanyProfile())
  } catch (err) {
    failed.value = errorText(err, '載入失敗，重新整理再試一次')
  }
}
const loaded = load()

function pickStamp(file) {
  if (!file) return
  errors.value.stamp = ''
  if (!STAMP_TYPES.includes(file.type)) errors.value.stamp = '公司章要是 PNG 或 JPG 圖檔'
  else if (file.size > STAMP_MAX_BYTES) errors.value.stamp = '公司章的圖檔太大，最大 500 KB'
  if (errors.value.stamp) return
  const reader = new FileReader()
  reader.onload = () => { form.value.stamp = reader.result }
  reader.onerror = () => { errors.value.stamp = '這個圖檔讀不出來，換一張再試' }
  reader.readAsDataURL(file)
}
function removeStamp() {
  form.value.stamp = ''
  errors.value.stamp = ''
}

async function save() {
  const f = form.value
  const payload = { name: f.name.trim(), tax_id: f.tax_id.trim(), phone: f.phone.trim(), address: f.address.trim(), terms: f.terms.trim(), cai_mm2: f.cai_mm2, stamp: f.stamp }
  const e = {}
  if (!payload.name) e.name = '公司名稱要填'
  if (payload.tax_id && !/^\d{8}$/.test(payload.tax_id)) e.tax_id = '統編是 8 個數字'
  errors.value = e
  if (Object.keys(e).length) return
  saving.value = true
  try {
    show(await saveCompanyProfile(payload))
    toastDone('已儲存')
  } catch (err) {
    toast(errorText(err, '儲存失敗，稍後再試一次'))
  } finally {
    saving.value = false
  }
}

await pageReady(loaded)
</script>

<template>
  <div>
    <BasePageTitle title="公司資料" />

    <BasePageLoading v-if="!form" :failed="failed" class="border-0 p-0 shadow-none" />
    <BasePageCard v-else class="max-w-2xl">
      <form novalidate @submit.prevent="save">
        <BaseFormGrid>
          <BaseFormItem label="公司名稱" required :error="errors.name">
            <BaseInput v-model="form.name" name="company-name" autocomplete="off" maxlength="100" :error="!!errors.name" />
          </BaseFormItem>
          <BaseFormItem label="統編" :error="errors.tax_id">
            <BaseInput v-model="form.tax_id" name="tax-id" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="8 個數字" :error="!!errors.tax_id" />
          </BaseFormItem>
          <BaseFormItem label="電話">
            <BaseInput v-model="form.phone" name="phone" autocomplete="off" maxlength="50" />
          </BaseFormItem>
          <BaseFormItem label="地址">
            <BaseInput v-model="form.address" name="address" autocomplete="off" maxlength="200" />
          </BaseFormItem>
          <BaseFormItem label="每才尺寸"><BaseSelect v-model="form.cai_mm2" :options="CAI" /></BaseFormItem>
          <BaseFormItem label="固定說明">
            <BaseTextarea v-model="form.terms" name="terms" :rows="4" maxlength="500" placeholder="印在報價單最下面，例：匯款帳號" />
          </BaseFormItem>
          <BaseFormItem label="公司章" :error="errors.stamp">
            <BaseImageUpload
              :current-url="form.stamp"
              accept="image/png,image/jpeg"
              hint="PNG、JPG，500 KB 內"
              :error="!!errors.stamp"
              @update:model-value="pickStamp"
            >
              <template #actions>
                <Button v-if="form.stamp" type="button" variant="outline" class="h-control w-btn text-destructive" @click="removeStamp">刪除</Button>
              </template>
            </BaseImageUpload>
          </BaseFormItem>
        </BaseFormGrid>
        <div class="flex justify-end">
          <Button type="submit" class="w-btn" :disabled="!dirty" :loading="saving">儲存</Button>
        </div>
      </form>
    </BasePageCard>
  </div>
</template>
