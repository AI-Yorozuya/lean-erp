<script setup>
// 畫面：客戶資料
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Trash2 } from '@lucide/vue'
import { createCustomer, getCustomer, updateCustomer } from '@/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BaseBackHeader, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseInput, BaseSelect, BaseTextarea } from '@/components/base'
import { SETTLEMENT, blankAccount, blankContact, blankCustomer, customerErrors, customerPayload } from '@/lib/customer'
import { toast } from '@/lib/toast'

const MAX_ROWS = 20
const route = useRoute()
const router = useRouter()
const isNew = computed(() => route.name === 'customer-new')
let nextKey = 0
const keyed = (row) => ({ ...row, key: ++nextKey })
const withoutKey = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'key'))

const customer = ref(null)
const form = ref(blankCustomer())
const saved = ref('')
const errors = ref({})
const failed = ref('')
const saving = ref(false)
const payload = computed(() =>
  customerPayload({ ...form.value, contacts: form.value.contacts.map(withoutKey), bank_accounts: form.value.bank_accounts.map(withoutKey) }),
)
const dirty = computed(() => JSON.stringify(payload.value) !== saved.value)

function fill(source) {
  form.value = {
    ...source,
    contacts: (source.contacts.length ? source.contacts : [blankContact()]).map(keyed),
    bank_accounts: source.bank_accounts.map(keyed),
  }
  saved.value = JSON.stringify(payload.value)
  errors.value = {}
}
function show(found) {
  customer.value = found
  fill(found)
}

let seq = 0
watch(
  () => route.fullPath,
  async () => {
    if (!['customer-new', 'customer'].includes(route.name)) return
    const id = route.params.id
    if (id && String(customer.value?.id) === id) return
    const mine = ++seq
    customer.value = null
    failed.value = ''
    fill(blankCustomer())
    if (!id) return
    try {
      const found = await getCustomer(id)
      if (mine === seq) show(found)
    } catch (err) {
      if (mine === seq) failed.value = err.response?.data?.detail || '載入失敗，重新整理再試一次'
    }
  },
  { immediate: true },
)

function makePrimary(i) {
  const [picked] = form.value.contacts.splice(i, 1)
  form.value.contacts.unshift(picked)
}
const rowErrors = (kind) => Object.entries(errors.value).filter(([k]) => k.startsWith(`${kind}-`)).map(([, text]) => text)

async function save() {
  errors.value = customerErrors(payload.value)
  if (Object.keys(errors.value).length) return
  saving.value = true
  try {
    const id = customer.value?.id
    show(id ? await updateCustomer(id, payload.value) : await createCustomer(payload.value))
    if (!id) await router.replace(`/customers/${customer.value.id}`)
    toast('已儲存', 'success', 2500)
  } catch (err) {
    toast(err.response?.data?.detail || '儲存失敗，稍後再試一次')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <BaseBackHeader :title="customer?.name || (isNew ? '新增客戶' : '客戶')" back-text="回列表" fallback="/customers">
      <Badge v-if="customer && !customer.active" variant="outline">停用</Badge>
      <span v-if="customer && dirty" class="text-sm text-muted-foreground">有改動還沒儲存</span>
      <Button v-if="customer || isNew" class="ml-auto h-control" :disabled="!!customer && !dirty" :loading="saving" @click="save">儲存</Button>
    </BaseBackHeader>

    <p v-if="!customer && !isNew" class="py-12 text-center text-sm text-muted-foreground">{{ failed || '載入中...' }}</p>
    <template v-else>
      <BaseTitleCard title="基本資料">
        <BaseFormGrid label-position="top" class="grid gap-x-6 sm:grid-cols-3">
          <BaseFormItem label="名稱" required :error="errors.name"><BaseInput v-model="form.name" autocomplete="off" maxlength="100" :error="!!errors.name" /></BaseFormItem>
          <BaseFormItem label="電話"><BaseInput v-model="form.phone" autocomplete="off" maxlength="50" /></BaseFormItem>
          <BaseFormItem label="來源"><BaseInput v-model="form.source" placeholder="例：展覽、客戶介紹" autocomplete="off" maxlength="50" /></BaseFormItem>
          <BaseFormItem label="付款條件"><BaseInput v-model="form.payment_terms" placeholder="例：月結 30 天" autocomplete="off" maxlength="100" /></BaseFormItem>
          <BaseFormItem label="結帳日"><BaseSelect v-model="form.settlement_day" :options="SETTLEMENT" /></BaseFormItem>
          <BaseFormItem label="備註"><BaseTextarea v-model="form.note" :rows="1" placeholder="例：早上不收貨" maxlength="500" /></BaseFormItem>
        </BaseFormGrid>
      </BaseTitleCard>

      <BaseTitleCard title="發票">
        <BaseFormGrid label-position="top" class="grid gap-x-6 sm:grid-cols-2">
          <BaseFormItem label="統編" :error="errors.tax_id"><BaseInput v-model="form.tax_id" placeholder="8 個數字" inputmode="numeric" autocomplete="off" maxlength="8" :error="!!errors.tax_id" /></BaseFormItem>
          <BaseFormItem label="發票抬頭"><BaseInput v-model="form.invoice_title" :placeholder="form.name ? `空著就用「${form.name}」` : ''" autocomplete="off" maxlength="100" /></BaseFormItem>
          <BaseFormItem label="公司地址"><BaseInput v-model="form.address" autocomplete="off" maxlength="200" /></BaseFormItem>
          <BaseFormItem label="收發票的 email" :error="errors.invoice_email"><BaseInput v-model="form.invoice_email" inputmode="email" autocomplete="off" maxlength="100" :error="!!errors.invoice_email" /></BaseFormItem>
        </BaseFormGrid>
      </BaseTitleCard>

      <BaseTitleCard title="聯絡人和送貨">
        <template #actions>
          <Button variant="outline" size="sm" :disabled="form.contacts.length >= MAX_ROWS" @click="form.contacts.push(keyed(blankContact()))"><Plus class="size-4" />加聯絡人</Button>
        </template>
        <div class="overflow-x-auto pb-1">
          <div class="min-w-[760px] space-y-2">
            <div class="contact-row text-xs font-medium text-muted-foreground"><span>姓名</span><span>職稱</span><span>電話</span><span>LINE</span><span>email</span><span /><span /></div>
            <div v-for="(contact, i) in form.contacts" :key="contact.key" class="contact-row">
              <BaseInput v-model="contact.name" :aria-label="`第 ${i + 1} 位姓名`" autocomplete="off" maxlength="50" />
              <BaseInput v-model="contact.title" :aria-label="`第 ${i + 1} 位職稱`" autocomplete="off" maxlength="50" />
              <BaseInput v-model="contact.phone" :aria-label="`第 ${i + 1} 位電話`" autocomplete="off" maxlength="50" />
              <BaseInput v-model="contact.line_id" :aria-label="`第 ${i + 1} 位 LINE`" autocomplete="off" maxlength="50" />
              <BaseInput v-model="contact.email" :aria-label="`第 ${i + 1} 位 email`" inputmode="email" autocomplete="off" maxlength="100" />
              <Badge v-if="i === 0" variant="outline" class="justify-self-center">主要</Badge>
              <Button v-else variant="link" size="xs" class="px-0" :aria-label="`把第 ${i + 1} 位改成主要`" @click="makePrimary(i)">改成主要</Button>
              <Button variant="ghost" size="icon" class="size-8" :aria-label="`拿掉第 ${i + 1} 位聯絡人`" @click="form.contacts.splice(i, 1)"><Trash2 class="size-4" /></Button>
            </div>
            <p v-if="!form.contacts.length" class="py-2 text-sm text-muted-foreground">還沒有聯絡人</p>
          </div>
        </div>
        <ul v-if="rowErrors('contact').length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in rowErrors('contact')" :key="text">{{ text }}</li></ul>
        <BaseFormGrid label-position="top" class="mt-5">
          <BaseFormItem label="送貨地址"><BaseInput v-model="form.ship_address" placeholder="空著就用公司地址" autocomplete="off" maxlength="200" /></BaseFormItem>
        </BaseFormGrid>
      </BaseTitleCard>

      <BaseTitleCard title="銀行帳號">
        <template #actions>
          <Button variant="outline" size="sm" :disabled="form.bank_accounts.length >= MAX_ROWS" @click="form.bank_accounts.push(keyed(blankAccount()))"><Plus class="size-4" />加帳號</Button>
        </template>
        <p v-if="!form.bank_accounts.length" class="text-sm text-muted-foreground">還沒有帳號。記下客戶匯款用的帳號，收款時才認得出是誰匯的。</p>
        <div v-else class="overflow-x-auto pb-1">
          <div class="min-w-[640px] space-y-2">
            <div class="account-row text-xs font-medium text-muted-foreground"><span>銀行</span><span>分行</span><span>帳號</span><span>備註</span><span /></div>
            <div v-for="(account, i) in form.bank_accounts" :key="account.key" class="account-row">
              <BaseInput v-model="account.bank" :aria-label="`第 ${i + 1} 個銀行`" autocomplete="off" maxlength="50" />
              <BaseInput v-model="account.branch" :aria-label="`第 ${i + 1} 個分行`" autocomplete="off" maxlength="50" />
              <BaseInput v-model="account.account" :aria-label="`第 ${i + 1} 個帳號`" autocomplete="off" maxlength="30" />
              <BaseInput v-model="account.note" :aria-label="`第 ${i + 1} 個備註`" autocomplete="off" maxlength="100" />
              <Button variant="ghost" size="icon" class="size-8" :aria-label="`拿掉第 ${i + 1} 個帳號`" @click="form.bank_accounts.splice(i, 1)"><Trash2 class="size-4" /></Button>
            </div>
          </div>
        </div>
        <ul v-if="rowErrors('account').length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in rowErrors('account')" :key="text">{{ text }}</li></ul>
      </BaseTitleCard>
    </template>
  </div>
</template>

<style scoped>
.contact-row,
.account-row {
  display: grid;
  gap: 8px;
  align-items: center;
}
.contact-row {
  grid-template-columns: 1fr 0.8fr 1.2fr 1fr 1.6fr 64px 32px;
}
.account-row {
  grid-template-columns: 1fr 1fr 1.6fr 1.2fr 32px;
}
</style>
