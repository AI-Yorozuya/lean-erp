<script setup>
// 畫面：客戶資料
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Trash2 } from '@lucide/vue'
import { createCustomer, getCustomer, updateCustomer } from '@/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { BaseBackHeader, BasePageLoading, BaseTitleCard, BaseFormGrid, BaseFormItem, BaseIconButton, BaseInput, BaseSelect, BaseTable, BaseTabs, BaseTextarea } from '@/components/base'
import RelatedDocs from '@/components/RelatedDocs.vue'
import { useDirty } from '@/composables/useDirty'
import { PAYMENT_FROM, SETTLEMENT, blankAccount, blankContact, blankCustomer, customerErrors, customerPayload } from '@/lib/customer'
import { errorText } from '@/lib/errors'
import { showFirstError } from '@/lib/scroll'
import { pageReady } from '@/lib/pageReady'
import { toast, toastDone } from '@/lib/toast'

const MAX_ROWS = 20
const CONTACT_COLUMNS = [
  { key: 'name', label: '姓名', width: '150px', half: true },
  { key: 'title', label: '職稱', width: '130px', half: true },
  { key: 'phone', label: '電話', width: '170px' },
  { key: 'line_id', label: 'LINE', width: '160px' },
  { key: 'email', label: 'Email', minWidth: '200px', grow: true },
  { key: 'primary', label: '主要聯絡人', width: '100px', align: 'center', card: 'title' },
  { key: 'actions', label: '操作', width: '56px', align: 'center' },
]
const ACCOUNT_COLUMNS = [
  { key: 'bank', label: '銀行', width: '190px', half: true },
  { key: 'branch', label: '分行', width: '190px', half: true },
  { key: 'account', label: '帳號', width: '230px' },
  { key: 'note', label: '備註', minWidth: '200px', grow: true },
  { key: 'actions', label: '操作', width: '56px', align: 'center' },
]
const route = useRoute()
const router = useRouter()
const isNew = ref(false)
let nextKey = 0
const keyed = (row) => ({ ...row, key: ++nextKey })
const withoutKey = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'key'))

const page = ref(null)
const customer = ref(null)
const form = ref(blankCustomer())
const errors = ref({})
const failed = ref('')
const saving = ref(false)
const content = computed(() => ({ ...form.value, contacts: form.value.contacts.map(withoutKey), bank_accounts: form.value.bank_accounts.map(withoutKey) }))
const payload = computed(() => customerPayload(content.value))
const { dirty, markSaved } = useDirty(payload)

function fill(source) {
  form.value = {
    ...source,
    contacts: (source.contacts.length ? source.contacts : [blankContact()]).map(keyed),
    bank_accounts: source.bank_accounts.map(keyed),
  }
  markSaved()
  errors.value = {}
}
function show(found) {
  customer.value = found
  fill(found)
}

const DOC_TABS = [{ key: 'quotes', label: '報價紀錄' }, { key: 'orders', label: '訂單紀錄' }, { key: 'deliveries', label: '銷貨紀錄' }]
const tabs = computed(() => [{ key: 'detail', label: '客戶資料' }, ...(customer.value ? DOC_TABS : [])])
const tab = computed({
  get: () => (customer.value && DOC_TABS.some((t) => t.key === route.query.tab) ? route.query.tab : 'detail'),
  set: (key) => router.replace({ query: key === 'detail' ? {} : { tab: key } }),
})
const contactRows = computed(() => form.value.contacts.map((row) => ({ id: row.key })))
const accountRows = computed(() => form.value.bank_accounts.map((row) => ({ id: row.key })))

let seq = 0
async function load() {
  if (!['customer-new', 'customer'].includes(route.name)) return
  const id = route.params.id
  if (id && String(customer.value?.id) === id) return
  const mine = ++seq
  isNew.value = !id
  customer.value = null
  failed.value = ''
  fill(blankCustomer())
  if (!id) return
  try {
    const found = await getCustomer(id)
    if (mine === seq) show(found)
  } catch (err) {
    if (mine === seq) failed.value = errorText(err, '載入失敗，重新整理再試一次')
  }
}
const loaded = load()
watch(() => route.fullPath, load)

function makePrimary(i) {
  const [picked] = form.value.contacts.splice(i, 1)
  form.value.contacts.unshift(picked)
}
const rowErrors = (kind) => Object.entries(errors.value).filter(([k]) => k.startsWith(`${kind}-`)).map(([, text]) => text)

async function save() {
  errors.value = customerErrors(content.value)
  if (Object.keys(errors.value).length) {
    tab.value = 'detail'
    showFirstError(page.value)
    return
  }
  saving.value = true
  try {
    const id = customer.value?.id
    show(id ? await updateCustomer(id, payload.value) : await createCustomer(payload.value))
    if (!id) await router.replace(`/customers/${customer.value.id}`)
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
  <div ref="page" class="space-y-4">
    <BaseBackHeader :title="customer?.name || (isNew ? '新增客戶' : '客戶')" fallback="/customers">
      <Badge v-if="customer && !customer.active" variant="neutral">停用</Badge>
      <span v-if="customer && dirty" class="text-sm max-md:hidden text-muted-foreground">有改動還沒儲存</span>
      <template v-if="customer || isNew" #actions><Button size="sm" :disabled="!!customer && !dirty" :loading="saving" @click="save">儲存</Button></template>
    </BaseBackHeader>

    <BasePageLoading v-if="!customer && !isNew" :failed="failed" />
    <div v-else class="card-surface">
      <BaseTabs v-model="tab" :tabs="tabs" aria-label="客戶頁籤" />
      <RelatedDocs v-if="tab !== 'detail'" :key="`${tab}-${customer.id}`" :kind="tab" :filter="{ customer_id: customer.id }" :unsaved="dirty" class="p-card pb-[13px]" />
      <div v-else class="card-stack">
        <BaseTitleCard title="基本資料">
          <BaseFormGrid :columns="3" label-width="72px">
            <BaseFormItem label="名稱" required :error="errors.name"><BaseInput v-model="form.name" autocomplete="off" maxlength="100" :error="!!errors.name" /></BaseFormItem>
            <BaseFormItem label="電話"><BaseInput v-model="form.phone" autocomplete="off" maxlength="50" /></BaseFormItem>
            <BaseFormItem label="來源"><BaseInput v-model="form.source" placeholder="例：展覽、客戶介紹" autocomplete="off" maxlength="50" /></BaseFormItem>
            <BaseFormItem label="公司地址"><BaseInput v-model="form.address" autocomplete="off" maxlength="200" /></BaseFormItem>
            <BaseFormItem label="送貨地址"><BaseInput v-model="form.ship_address" placeholder="空著就用公司地址" autocomplete="off" maxlength="200" /></BaseFormItem>
            <BaseFormItem label="付款條件"><BaseInput v-model="form.payment_terms" placeholder="例：月結 30 天" autocomplete="off" maxlength="100" /></BaseFormItem>
            <BaseFormItem label="結帳日"><BaseSelect v-model="form.settlement_day" :options="SETTLEMENT" /></BaseFormItem>
            <BaseFormItem label="付款期限"><BaseSelect v-model="form.payment_from" :options="PAYMENT_FROM" /></BaseFormItem>
            <BaseFormItem label="付款天數" :error="errors.payment_days"><BaseInput v-model="form.payment_days" inputmode="numeric" autocomplete="off" maxlength="3" :error="!!errors.payment_days" /></BaseFormItem>
            <BaseFormItem label="備註" :span="3"><BaseTextarea v-model="form.note" :rows="1" class="h-control py-1.5" placeholder="例：早上不收貨" maxlength="500" /></BaseFormItem>
          </BaseFormGrid>
        </BaseTitleCard>

        <BaseTitleCard title="發票">
          <BaseFormGrid :columns="3" label-width="72px">
            <BaseFormItem label="統編" :error="errors.tax_id"><BaseInput v-model="form.tax_id" placeholder="8 個數字" inputmode="numeric" autocomplete="off" maxlength="8" :error="!!errors.tax_id" /></BaseFormItem>
            <BaseFormItem label="發票抬頭"><BaseInput v-model="form.invoice_title" :placeholder="form.name ? `空著就用「${form.name}」` : ''" autocomplete="off" maxlength="100" /></BaseFormItem>
            <BaseFormItem label="發票信箱" :error="errors.invoice_email"><BaseInput v-model="form.invoice_email" inputmode="email" autocomplete="off" maxlength="100" :error="!!errors.invoice_email" /></BaseFormItem>
          </BaseFormGrid>
        </BaseTitleCard>

        <BaseTitleCard title="聯絡人">
          <div class="mb-3 flex justify-end">
            <Button variant="outline" size="sm" class="w-btn-add" :disabled="form.contacts.length >= MAX_ROWS" @click="form.contacts.push(keyed(blankContact()))"><Plus class="size-4" />新增聯絡人</Button>
          </div>
          <BaseTable grid max-height="490px" :columns="CONTACT_COLUMNS" :data="contactRows" empty-text="還沒有聯絡人">
            <template #name="{ index }"><BaseInput v-model="form.contacts[index].name" :aria-label="`第 ${index + 1} 位姓名`" autocomplete="off" maxlength="50" /></template>
            <template #title="{ index }"><BaseInput v-model="form.contacts[index].title" :aria-label="`第 ${index + 1} 位職稱`" autocomplete="off" maxlength="50" /></template>
            <template #phone="{ index }"><BaseInput v-model="form.contacts[index].phone" :aria-label="`第 ${index + 1} 位電話`" autocomplete="off" maxlength="50" /></template>
            <template #line_id="{ index }"><BaseInput v-model="form.contacts[index].line_id" :aria-label="`第 ${index + 1} 位 LINE`" autocomplete="off" maxlength="50" /></template>
            <template #email="{ index }"><BaseInput v-model="form.contacts[index].email" :aria-label="`第 ${index + 1} 位 email`" inputmode="email" autocomplete="off" maxlength="100" /></template>
            <template #primary="{ index }">
              <Badge v-if="index === 0" variant="outline">主要</Badge>
              <Button v-else variant="link" size="xs" class="px-0" :aria-label="`把第 ${index + 1} 位改成主要`" @click="makePrimary(index)">改成主要</Button>
            </template>
            <template #actions="{ index }">
              <BaseIconButton :icon="Trash2" :label="`移除第 ${index + 1} 位聯絡人`" title="刪除" danger compact @click="form.contacts.splice(index, 1)" />
            </template>
          </BaseTable>
          <ul v-if="rowErrors('contact').length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in rowErrors('contact')" :key="text">{{ text }}</li></ul>
        </BaseTitleCard>

        <BaseTitleCard title="銀行帳號">
          <div class="mb-3 flex items-center justify-between gap-3">
            <p class="text-sm text-muted-foreground">客戶匯款用的帳號，收款時用來認是誰匯的</p>
            <Button variant="outline" size="sm" class="w-btn-add" :disabled="form.bank_accounts.length >= MAX_ROWS" @click="form.bank_accounts.push(keyed(blankAccount()))"><Plus class="size-4" />新增帳號</Button>
          </div>
          <BaseTable grid max-height="490px" :columns="ACCOUNT_COLUMNS" :data="accountRows" empty-text="還沒有銀行帳號">
            <template #bank="{ index }"><BaseInput v-model="form.bank_accounts[index].bank" :aria-label="`第 ${index + 1} 個銀行`" autocomplete="off" maxlength="50" /></template>
            <template #branch="{ index }"><BaseInput v-model="form.bank_accounts[index].branch" :aria-label="`第 ${index + 1} 個分行`" autocomplete="off" maxlength="50" /></template>
            <template #account="{ index }"><BaseInput v-model="form.bank_accounts[index].account" :aria-label="`第 ${index + 1} 個帳號`" autocomplete="off" maxlength="30" /></template>
            <template #note="{ index }"><BaseInput v-model="form.bank_accounts[index].note" :aria-label="`第 ${index + 1} 個備註`" autocomplete="off" maxlength="100" /></template>
            <template #actions="{ index }">
              <BaseIconButton :icon="Trash2" :label="`移除第 ${index + 1} 個帳號`" title="刪除" danger compact @click="form.bank_accounts.splice(index, 1)" />
            </template>
          </BaseTable>
          <ul v-if="rowErrors('account').length" class="mt-2 text-xs text-destructive" role="alert"><li v-for="text in rowErrors('account')" :key="text">{{ text }}</li></ul>
        </BaseTitleCard>
      </div>
    </div>
  </div>
</template>
