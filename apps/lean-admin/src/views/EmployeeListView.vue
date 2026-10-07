<script setup>
// 員工列表（系統架構・頁面 employee_list）＋員工對話框（employee_detail）。
// 照 top-admin hr/EmployeeView：列表上新增、修改都開對話框，存好留在列表（規則 rule_ui_patterns）。
// 規則 rule_staff_login：各自登入；離職改成不在職、不刪（沒有刪除鈕）。
import { ref } from 'vue'
import { Plus, Pencil, UserX, RotateCcw } from '@lucide/vue'
import { listEmployees, createEmployee, updateEmployee } from '@/api'
import { useSession } from '@/session'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseFormDialog, BaseConfirmDialog,
  BaseFormGrid, BaseFormItem, BaseInput, BaseSearchInput, BaseSelect,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { toast } from '@/lib/toast'

const ROLES = [
  { value: 'boss', label: '老闆' },
  { value: 'sales', label: '業務' },
  { value: 'accountant', label: '會計' },
]
const STATUS = [
  { value: 'active', label: '在職' },
  { value: 'inactive', label: '不在職' },
  { value: 'all', label: '全部' },
]
const session = useSession()

const { query, list, total, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'active', q: '' },
  fetcher: listEmployees,
})

const columns = [
  { key: 'name', label: '名字', width: '180px', fixed: 'left' },
  { key: 'username', label: '帳號', width: '180px' },
  { key: 'role_label', label: '角色', width: '140px' },
  { key: 'active', label: '在職', width: '120px' },
  { key: 'actions', label: '操作', width: '110px', align: 'center', fixed: 'right' },
]

// ── 新增／修改對話框 ──
const dialog = ref({ open: false, loading: false, form: {}, errors: {} })
function openDialog(row = null) {
  dialog.value = {
    open: true,
    loading: false,
    errors: {},
    form: row ? { id: row.id, name: row.name, role: row.role, username: row.username } : { name: '', role: 'sales', username: '', password: '' },
  }
}
async function save() {
  const f = dialog.value.form
  const name = f.name.trim()
  const username = (f.username || '').trim()
  const e = {}
  if (!name) e.name = '名字要填'
  if (!f.id) {
    if (!username) e.username = '帳號要填'
    if ((f.password || '').length < 8) e.password = '密碼至少 8 個字'
  }
  dialog.value.errors = e
  if (Object.keys(e).length) return
  dialog.value.loading = true
  try {
    if (f.id) await updateEmployee(f.id, { name, role: f.role })
    else await createEmployee({ name, role: f.role, username, password: f.password })
    dialog.value.open = false
    toast('已儲存', 'success', 2500)
    refresh()
  } catch (err) {
    const msg = err.response?.data?.detail || '儲存失敗，稍後再試一次'
    if (/帳號/.test(msg)) dialog.value.errors = { username: msg }
    else toast(msg)
  } finally {
    dialog.value.loading = false
  }
}

// ── 改成不在職／復職（多問一次）──
const confirm = ref({ open: false, loading: false, row: null })
async function setActive() {
  const row = confirm.value.row
  confirm.value.loading = true
  try {
    await updateEmployee(row.id, { active: !row.active })
    confirm.value.open = false
    toast(row.active ? `${row.name} 改成不在職，登不進來了` : `${row.name} 復職了`, 'success', 3000)
    refresh()
  } catch (err) {
    toast(err.response?.data?.detail || '改不成功，稍後再試一次')
  } finally {
    confirm.value.loading = false
  }
}
const isSelf = (row) => row.username === session.user.value?.username
</script>

<template>
  <div>
    <BasePageTitle title="員工列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2">
          <BaseSelect v-model="query.status" :options="STATUS" aria-label="在職狀態" class="w-28 shrink-0" @change="onSearch" />
          <BaseSearchInput v-model="query.q" placeholder="名字或帳號" class="w-72" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0" @click="openDialog()"><Plus class="size-4" />新增員工</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.q ? '找不到符合的員工' : '沒有員工'"
        :row-class-name="({ row }) => (row.active ? '' : 'is-muted')"
        auto-height
      >
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #username="{ value }"><span class="font-mono text-muted-foreground">{{ value }}</span></template>
        <template #active="{ value }">
          <span :class="value ? 'font-medium' : 'text-muted-foreground'">{{ value ? '在職' : '不在職' }}</span>
        </template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-1">
            <Button variant="ghost" size="icon" class="size-8" title="編輯" aria-label="編輯" @click="openDialog(row)">
              <Pencil class="size-4" />
            </Button>
            <Button
              v-if="row.active"
              variant="ghost"
              size="icon"
              class="size-8 text-destructive hover:text-destructive"
              :disabled="isSelf(row)"
              :title="isSelf(row) ? '不能把自己改成不在職' : '改成不在職'"
              aria-label="改成不在職"
              @click="confirm = { open: true, loading: false, row }"
            >
              <UserX class="size-4" />
            </Button>
            <Button v-else variant="ghost" size="icon" class="size-8" title="復職" aria-label="復職" @click="confirm = { open: true, loading: false, row }">
              <RotateCcw class="size-4" />
            </Button>
          </div>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseFormDialog
      v-model:open="dialog.open"
      :title="dialog.form.id ? `編輯 ${dialog.form.name}` : '新增員工'"
      :loading="dialog.loading"
      width="500px"
      @confirm="save"
    >
      <BaseFormGrid>
        <BaseFormItem label="名字" required :error="dialog.errors.name">
          <BaseInput v-model="dialog.form.name" name="name" autocomplete="off" :error="!!dialog.errors.name" />
        </BaseFormItem>
        <BaseFormItem label="角色" required>
          <BaseSelect v-model="dialog.form.role" :options="ROLES" aria-label="角色" />
        </BaseFormItem>
        <BaseFormItem label="帳號" :required="!dialog.form.id" :hint="dialog.form.id ? '帳號開了就不改' : '登入用，英數字'" :error="dialog.errors.username">
          <BaseInput v-model="dialog.form.username" name="username" autocomplete="off" autocapitalize="off" :disabled="!!dialog.form.id" :error="!!dialog.errors.username" />
        </BaseFormItem>
        <BaseFormItem v-if="!dialog.form.id" label="初始密碼" required hint="至少 8 個字" :error="dialog.errors.password">
          <BaseInput v-model="dialog.form.password" type="password" name="new-password" autocomplete="new-password" :error="!!dialog.errors.password" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      :title="confirm.row?.active ? '改成不在職' : '復職'"
      :message="confirm.row?.active ? `${confirm.row?.name} 改成不在職後就登不進來了，名單裡還留著。` : `${confirm.row?.name} 復職後可以再登入。`"
      :confirm-text="confirm.row?.active ? '改成不在職' : '復職'"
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
