<script setup>
// 會員帳號列表＋會員帳號重設密碼對話框（系統架構・頁面 member_account_list、member_password_dialog）。
// 會員帳號是會員在前台註冊的（跟員工分開，rule_member_account）；列表、重設密碼只有老闆（rule_member_roles）。
// 「重設密碼」（功能 feature_member_account_reset）：會員忘記密碼，老闆設一個新的告訴他（rule_member_reset）；不寄信。
//   存好之後會員原本的登入失效，要用新密碼重登（rule_member_reset_logout）。看不到、也不顯示會員原本的密碼。
import { ref } from 'vue'
import { KeyRound } from '@lucide/vue'
import { listMembers, resetMemberPassword } from '@/api'
import { Button } from '@/components/ui/button'
import {
  BasePageTitle, BasePageCard, BaseTable, BasePagination, BaseFormDialog,
  BaseFormGrid, BaseFormItem, BaseInput, BaseSearchInput,
} from '@/components/base'
import { useListQuery } from '@/composables/useListQuery'
import { dayTime } from '@/lib/format'
import { toast } from '@/lib/toast'

const { query, list, total, loading, failed, onSearch, onPageChange, pageSize } = useListQuery({
  defaults: { q: '' },
  fetcher: listMembers,
})

const columns = [
  { key: 'name', label: '名字', width: '180px', fixed: 'left' },
  { key: 'email', label: 'Email', width: '260px' },
  { key: 'created_at', label: '註冊時間', width: '170px' },
  { key: 'actions', label: '操作', width: '90px', align: 'center', fixed: 'right' },
]

// ── 會員帳號重設密碼對話框 ──
const dialog = ref({ open: false, loading: false, row: null, password: '', error: '' })
function openDialog(row) {
  dialog.value = { open: true, loading: false, row, password: '', error: '' }
}
async function save() {
  const d = dialog.value
  if ((d.password || '').length < 8) {
    d.error = '密碼至少 8 個字'
    return
  }
  d.loading = true
  try {
    await resetMemberPassword(d.row.id, d.password)
    d.open = false
    toast(`${d.row.name} 的密碼重設好了，把新密碼告訴他`, 'success', 3000)
  } catch (err) {
    d.error = err.response?.data?.detail || '重設不成功，稍後再試一次'
  } finally {
    d.loading = false
  }
}
</script>

<template>
  <div>
    <BasePageTitle title="會員帳號列表" />

    <BasePageCard class="pb-[13px]">
      <div class="mb-4 flex items-center gap-2">
        <BaseSearchInput v-model="query.q" placeholder="名字或 Email" class="w-72" @search="onSearch" />
      </div>

      <BaseTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :empty-text="failed ? '載入失敗，重新整理再試一次' : query.q ? '找不到符合的會員帳號' : '還沒有會員帳號'"
        auto-height
      >
        <template #name="{ value }"><span class="font-medium">{{ value }}</span></template>
        <template #email="{ value }"><span class="text-muted-foreground">{{ value }}</span></template>
        <template #created_at="{ value }"><span class="tabular-nums">{{ dayTime(value) }}</span></template>
        <template #actions="{ row }">
          <Button variant="ghost" size="icon" class="hit-44 size-8" title="重設密碼" aria-label="重設密碼" @click="openDialog(row)">
            <KeyRound class="size-4" />
          </Button>
        </template>
      </BaseTable>

      <BasePagination v-model:page="query.page" :page-size="pageSize" :total="total" @update:page="onPageChange" />
    </BasePageCard>

    <BaseFormDialog
      v-model:open="dialog.open"
      title="重設密碼"
      :loading="dialog.loading"
      confirm-text="儲存"
      width="460px"
      @confirm="save"
    >
      <p class="mb-4 text-sm text-muted-foreground">
        幫 {{ dialog.row?.name }}（{{ dialog.row?.email }}）設一個新密碼，再告訴他。存好之後他原本的登入會失效，要用新密碼重新登入。
      </p>
      <BaseFormGrid>
        <BaseFormItem label="新密碼" required hint="至少 8 個字" :error="dialog.error">
          <BaseInput v-model="dialog.password" type="password" name="new-password" autocomplete="new-password" :error="!!dialog.error" />
        </BaseFormItem>
      </BaseFormGrid>
    </BaseFormDialog>
  </div>
</template>
