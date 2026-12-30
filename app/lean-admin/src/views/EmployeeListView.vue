<script setup>
// 畫面：員工列表、員工編輯對話框
import { ref } from 'vue'
import { Plus, Pencil, UserX, RotateCcw } from '@lucide/vue'
import { listStaff, createStaff, updateStaff, deactivateStaff, activateStaff } from '@/api'
import { useSession } from '@/session'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseFormDialog, BaseConfirmDialog,
  BaseFormGrid, BaseFormItem, BaseIconButton, BaseInput, BaseSearchInput, BaseSelect,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { useRowConfirm } from '@/composables/useRowConfirm'
import { errorCode, errorText } from '@/lib/errors'
import { toast, toastDone } from '@/lib/toast'

const ROLES = [
  { value: 'BOSS', label: '老闆' },
  { value: 'SALES', label: '業務' },
  { value: 'WORKER', label: '師傅' },
  { value: 'ACCOUNTANT', label: '會計' },
]
const STATUS = [
  { value: 'active', label: '在職' },
  { value: 'inactive', label: '離職' },
  { value: 'all', label: '全部' },
]
const session = useSession()

const { ready, query, list, total, loading, failed, refresh, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { status: 'active', search: '' },
  fetcher: listStaff,
})

const columns = [
  { key: 'display_name', label: '姓名', width: '180px', fixed: 'left', card: 'title' },
  { key: 'username', label: '帳號', width: '180px', card: 'meta' },
  { key: 'role_label', label: '角色', width: '140px', card: 'meta' },
  { key: 'active', label: '狀態', width: '120px', card: 'side' },
  { key: 'actions', label: '操作', width: '110px', align: 'center', fixed: 'right' },
]

const dialog = ref({ open: false, loading: false, form: {}, errors: {} })
function openDialog(row = null) {
  dialog.value = {
    open: true,
    loading: false,
    errors: {},
    form: row ? { id: row.id, display_name: row.display_name, role: row.role, username: row.username } : { display_name: '', role: 'SALES', username: '', password: '' },
  }
}
async function save() {
  const f = dialog.value.form
  const displayName = f.display_name.trim()
  const username = (f.username || '').trim()
  const e = {}
  if (!displayName) e.display_name = '姓名要填'
  if (!f.id) {
    if (!username) e.username = '帳號要填'
    if ((f.password || '').length < 8) e.password = '密碼至少 8 個字'
  }
  dialog.value.errors = e
  if (Object.keys(e).length) return
  dialog.value.loading = true
  try {
    if (f.id) await updateStaff(f.id, { display_name: displayName, role: f.role })
    else await createStaff({ display_name: displayName, role: f.role, username, password: f.password })
    dialog.value.open = false
    toastDone('已儲存')
    refresh()
  } catch (err) {
    const msg = errorText(err, '儲存失敗，稍後再試一次')
    if (errorCode(err) === 'USERNAME_TAKEN') dialog.value.errors = { username: msg }
    else toast(msg)
  } finally {
    dialog.value.loading = false
  }
}

const { confirm, ask, submit: submitConfirm } = useRowConfirm({
  action: (row) => (row.active ? deactivateStaff(row.id) : activateStaff(row.id)),
  done: (row) => (row.active ? `${row.display_name} 離職了，登不進來了` : `${row.display_name} 復職了`),
  failed: '改不成功，稍後再試一次',
  after: refresh,
})
const isSelf = (row) => row.username === session.user.value?.username

await ready
</script>

<template>
  <div>
    <BasePageTitle title="員工列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-3">
        <div class="contents min-w-0 items-center gap-2 sm:flex">
          <BaseSelect v-model="query.status" :options="STATUS" clear-to="active" aria-label="在職狀態" class="w-auto flex-auto sm:w-28 sm:flex-none" @change="onSearch" />
          <BaseSearchInput v-model="query.search" placeholder="姓名或帳號" class="order-last w-full min-w-0 sm:order-none sm:w-80" @search="onSearch" />
        </div>
        <Button class="h-control shrink-0 max-sm:grow" @click="openDialog()"><Plus class="size-4" />新增員工</Button>
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.search ? '找不到符合的員工' : '沒有員工'"
        :row-muted="(row) => !row.active"
        auto-height
      >
        <template #display_name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #username="{ value }"><span class="font-mono text-muted-foreground">{{ value }}</span></template>
        <template #active="{ value }">{{ value ? '在職' : '離職' }}</template>
        <template #actions="{ row }">
          <div class="flex items-center justify-center gap-3">
            <BaseIconButton :icon="Pencil" label="編輯" @click="openDialog(row)" />
            <BaseIconButton v-if="row.active" :icon="UserX" label="離職" :title="isSelf(row) ? '不能把自己離職' : ''" danger :disabled="isSelf(row)" @click="ask(row)" />
            <BaseIconButton v-else :icon="RotateCcw" label="復職" @click="ask(row)" />
          </div>
        </template>
      </BaseTable>

      <BasePagination :page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseFormDialog
      v-model:open="dialog.open"
      :title="dialog.form.id ? `編輯 ${dialog.form.display_name}` : '新增員工'"
      :loading="dialog.loading"
      confirm-text="儲存"
      width="500px"
      @confirm="save"
    >
      <BaseFormGrid>
        <BaseFormItem label="姓名" required :error="dialog.errors.display_name">
          <BaseInput v-model="dialog.form.display_name" name="name" autocomplete="off" :error="!!dialog.errors.display_name" />
        </BaseFormItem>
        <BaseFormItem label="角色" required>
          <BaseSelect v-model="dialog.form.role" :options="ROLES" aria-label="角色" />
        </BaseFormItem>
        <BaseFormItem label="帳號" :required="!dialog.form.id" :error="dialog.errors.username">
          <BaseInput v-model="dialog.form.username" name="username" placeholder="登入用，英數字" autocomplete="off" autocapitalize="off" :disabled="!!dialog.form.id" :error="!!dialog.errors.username" />
        </BaseFormItem>
        <BaseFormItem v-if="!dialog.form.id" label="初始密碼" required :error="dialog.errors.password">
          <BaseInput v-model="dialog.form.password" type="password" name="new-password" placeholder="至少 8 個字" autocomplete="new-password" :error="!!dialog.errors.password" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>

    <BaseConfirmDialog
      v-model:open="confirm.open"
      :title="confirm.row?.active ? '離職' : '復職'"
      :message="confirm.row?.active ? `${confirm.row?.display_name} 離職後就登不進來了，名單裡還留著。` : `${confirm.row?.display_name} 復職後可以再登入。`"
      :confirm-text="confirm.row?.active ? '離職' : '復職'"
      :variant="confirm.row?.active ? 'danger' : 'default'"
      :loading="confirm.loading"
      @confirm="submitConfirm"
    />
  </div>
</template>
