<script setup>
// 畫面：品項列表、品項編輯對話框
import { computed, onMounted, ref } from 'vue'
import { Ban, Copy, Pencil, Plus, RotateCcw } from '@lucide/vue'
import { listItems, listItemCategories, createItem, updateItem, deactivateItem, activateItem } from '@/api'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseFormDialog, BaseConfirmDialog,
  BaseFormGrid, BaseFormItem, BaseInput, BaseSearchInput, BaseSelect,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { PRICING, fromScaled, perText, perUnit, pricingLabel, rateLabel, toScaled } from '@/lib/pricing'
import { fromCents, price, toCents } from '@/lib/quote'
import { toast } from '@/lib/toast'

const STATUS = [
  { value: 'active', label: '使用中' },
  { value: 'inactive', label: '停用' },
  { value: 'all', label: '全部' },
]
const { query, list, total, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'active', category: '', search: '' },
  fetcher: listItems,
})

const columns = [
  { key: 'name', label: '品名', minWidth: '160px', fixed: 'left' },
  { key: 'code', label: '料號', width: '120px' },
  { key: 'spec', label: '規格', minWidth: '150px' },
  { key: 'unit_price_cents', label: '計價', width: '154px', align: 'right' },
  { key: 'category', label: '分類', width: '100px' },
  { key: 'unit', label: '單位', width: '70px' },
  { key: 'active', label: '狀態', width: '80px' },
  { key: 'actions', label: '操作', width: '150px', align: 'center', fixed: 'right' },
]

const categories = ref([])
const categoryOptions = computed(() => [{ value: '', label: '全部分類' }, ...categories.value.map((c) => ({ value: c, label: c }))])
async function loadCategories() {
  try {
    categories.value = await listItemCategories()
  } catch {
    toast('分類載入失敗，重新整理再試一次')
  }
}
onMounted(loadCategories)

const FIELDS = ['name', 'code', 'spec', 'category', 'unit']
const dialog = ref({ open: false, loading: false, id: null, title: '', form: {}, errors: {} })
function openDialog(row = null, copying = false) {
  dialog.value = {
    open: true,
    loading: false,
    id: copying ? null : row?.id ?? null,
    title: row ? `${copying ? '複製' : '編輯'} ${row.name}` : '新增品項',
    form: {
      ...Object.fromEntries(FIELDS.map((k) => [k, row ? row[k] : k === 'unit' ? '個' : ''])),
      pricing: row?.pricing ?? 'COUNT',
      min_cai: fromScaled(row?.min_cai_hundredths, 2),
      unit_price: row?.unit_price_cents ? fromCents(row.unit_price_cents) : '',
    },
    errors: {},
  }
  if (copying) dialog.value.form.code = ''
}
async function save() {
  const { id, form } = dialog.value
  const payload = {
    ...Object.fromEntries(FIELDS.map((k) => [k, form[k].trim()])),
    pricing: form.pricing,
    min_cai_hundredths: form.pricing === 'AREA' && form.min_cai.trim() ? toScaled(form.min_cai, 2, 1_000_000) : 0,
    unit_price_cents: form.unit_price.trim() ? toCents(form.unit_price) : 0,
  }
  const e = {}
  if (!payload.name) e.name = '品名要填'
  if (payload.min_cai_hundredths === null) e.min_cai = '最低才數要是大於 0 的數字，最多兩位小數'
  if (payload.unit_price_cents === null) e.unit_price = `${rateLabel(form.pricing)}要是數字，最多兩位小數`
  dialog.value.errors = e
  if (Object.keys(e).length) return
  dialog.value.loading = true
  try {
    if (id) await updateItem(id, payload)
    else await createItem(payload)
    dialog.value.open = false
    toast('已儲存', 'success', 2500)
    refresh()
    loadCategories()
  } catch (err) {
    const message = err.response?.data?.detail || '儲存失敗，稍後再試一次'
    if (err.response?.data?.code === 'CODE_TAKEN') dialog.value.errors = { code: message }
    else toast(message)
  } finally {
    dialog.value.loading = false
  }
}

const confirm = ref({ open: false, loading: false, row: null })
async function setActive() {
  const row = confirm.value.row
  confirm.value.loading = true
  try {
    await (row.active ? deactivateItem(row.id) : activateItem(row.id))
    confirm.value.open = false
    toast(row.active ? `${row.name} 停用了` : `${row.name} 可以用了`, 'success', 2500)
    refresh()
  } catch (err) {
    toast(err.response?.data?.detail || '改不成功，稍後再試一次')
  } finally {
    confirm.value.loading = false
  }
}
</script>

<template>
  <div>
    <BasePageTitle title="品項列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
        <div class="contents min-w-0 items-center gap-2 sm:flex">
          <BaseSelect v-model="query.status" :options="STATUS" aria-label="品項狀態" class="w-28 shrink-0" @change="onSearch" />
          <BaseSelect v-if="categories.length" v-model="query.category" :options="categoryOptions" aria-label="品項分類" class="w-32 shrink-0" @change="onSearch" />
          <BaseSearchInput v-model="query.search" placeholder="品名、料號、規格、分類" class="order-last w-full min-w-0 sm:order-none sm:w-80" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0" @click="openDialog()"><Plus class="size-4" />新增品項</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search || query.category || query.status !== 'active' ? '找不到符合的品項' : '還沒有品項'"
        :row-class-name="({ row }) => (row.active ? '' : 'is-muted')"
        auto-height
      >
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #unit_price_cents="{ row }">
          <span v-if="row.unit_price_cents" class="tabular-nums">{{ price(row.unit_price_cents) }}<span class="text-muted-foreground">{{ perText(row.pricing) }}</span></span>
          <span v-else class="text-muted-foreground">{{ row.pricing === 'COUNT' ? '-' : `照${pricingLabel(row.pricing)}算` }}</span>
        </template>
        <template #active="{ value }">{{ value ? '使用中' : '停用' }}</template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-3">
            <Button variant="ghost" size="icon" class="hit-44 size-8" title="編輯" aria-label="編輯" @click="openDialog(row)">
              <Pencil class="size-4" />
            </Button>
            <Button variant="ghost" size="icon" class="hit-44 size-8" title="複製" aria-label="複製" @click="openDialog(row, true)">
              <Copy class="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              class="hit-44 size-8"
              :class="{ 'text-destructive': row.active }"
              :title="row.active ? '停用' : '啟用'"
              :aria-label="row.active ? '停用' : '啟用'"
              @click="confirm = { open: true, loading: false, row }"
            >
              <component :is="row.active ? Ban : RotateCcw" class="size-4" />
            </Button>
          </div>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseFormDialog v-model:open="dialog.open" :title="dialog.title" :loading="dialog.loading" confirm-text="儲存" width="820px" @confirm="save">
      <div class="grid gap-x-12 sm:grid-cols-2">
        <BaseFormGrid label-width="68px" class="content-start">
          <BaseFormItem label="品名" required :error="dialog.errors.name">
            <BaseInput v-model="dialog.form.name" name="item-name" autocomplete="off" maxlength="100" :error="!!dialog.errors.name" />
          </BaseFormItem>
          <BaseFormItem label="料號" :error="dialog.errors.code">
            <BaseInput v-model="dialog.form.code" name="item-code" placeholder="可以空著" autocomplete="off" maxlength="50" :error="!!dialog.errors.code" />
          </BaseFormItem>
          <BaseFormItem label="規格"><BaseInput v-model="dialog.form.spec" name="spec" placeholder="例：5mm、鋁本色" autocomplete="off" maxlength="200" /></BaseFormItem>
          <BaseFormItem label="分類">
            <BaseInput v-model="dialog.form.category" name="category" list="item-categories" placeholder="例：玻璃、鋁料，可以空著" autocomplete="off" maxlength="50" />
            <datalist id="item-categories"><option v-for="c in categories" :key="c" :value="c" /></datalist>
          </BaseFormItem>
        </BaseFormGrid>
        <BaseFormGrid label-width="68px" class="relative content-start sm:before:absolute sm:before:inset-y-0 sm:before:-left-6 sm:before:border-l sm:before:border-border">
          <BaseFormItem label="計價方式"><BaseSelect v-model="dialog.form.pricing" :options="PRICING" /></BaseFormItem>
          <BaseFormItem v-if="dialog.form.pricing === 'AREA'" label="最低才數" :error="dialog.errors.min_cai">
            <BaseInput v-model="dialog.form.min_cai" name="min-cai" inputmode="decimal" placeholder="例：1，可以空著" autocomplete="off" :error="!!dialog.errors.min_cai" />
          </BaseFormItem>
          <BaseFormItem :label="rateLabel(dialog.form.pricing)" :error="dialog.errors.unit_price">
            <BaseInput v-model="dialog.form.unit_price" name="unit-price" inputmode="decimal" placeholder="未稅，可以空著" autocomplete="off" :error="!!dialog.errors.unit_price">
              <template v-if="perUnit(dialog.form.pricing)" #append>{{ perUnit(dialog.form.pricing) }}</template>
            </BaseInput>
          </BaseFormItem>
          <BaseFormItem label="單位"><BaseInput v-model="dialog.form.unit" name="unit" placeholder="例：個、組、片" autocomplete="off" maxlength="10" /></BaseFormItem>
        </BaseFormGrid>
      </div>
    </BaseFormDialog>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      :title="confirm.row?.active ? '停用品項' : '啟用品項'"
      :message="confirm.row?.active ? `${confirm.row?.name} 停用後，報價單上就選不到了；已經用到的不受影響。` : `${confirm.row?.name} 啟用後，報價單上又選得到。`"
      :confirm-text="confirm.row?.active ? '停用' : '啟用'"
      :variant="confirm.row?.active ? 'danger' : 'default'"
      :loading="confirm.loading"
      @confirm="setActive"
    />
  </div>
</template>

<style scoped>
:deep(.is-muted .table-body-cell) {
  color: var(--muted-foreground);
}
</style>
