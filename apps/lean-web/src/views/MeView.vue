<script setup>
// 我的資料（系統架構・頁面 member_me）：登入的會員看自己的名字、Email、註冊時間。
// 功能 feature_member_account_view；只看得到自己的（rule_member_own）。登出在上面那一條。
import { onMounted, ref } from 'vue'
import { memberMe } from '@/api'
import { useSession } from '@/session'

const session = useSession()
const failed = ref(false)

onMounted(async () => {
  try {
    session.member.value = await memberMe()
  } catch {
    failed.value = true
  }
})

const joined = (s) => (s ? `${s.slice(0, 10).replaceAll('-', '/')} ${s.slice(11, 16)}` : '')
</script>

<template>
  <section class="mx-auto flex w-full max-w-sm flex-col gap-6">
    <h1 class="text-2xl font-semibold">我的資料</h1>
    <p v-if="failed" class="text-sm text-destructive">載入失敗，重新整理再試一次</p>
    <dl v-else-if="session.member.value" class="divide-y divide-border rounded-lg border border-border bg-card">
      <div class="flex justify-between gap-4 px-4 py-3">
        <dt class="text-muted-foreground">名字</dt>
        <dd class="font-medium">{{ session.member.value.name }}</dd>
      </div>
      <div class="flex justify-between gap-4 px-4 py-3">
        <dt class="text-muted-foreground">Email</dt>
        <dd class="min-w-0 break-all text-right">{{ session.member.value.email }}</dd>
      </div>
      <div class="flex justify-between gap-4 px-4 py-3">
        <dt class="text-muted-foreground">註冊時間</dt>
        <dd class="tabular-nums">{{ joined(session.member.value.created_at) }}</dd>
      </div>
    </dl>
  </section>
</template>
