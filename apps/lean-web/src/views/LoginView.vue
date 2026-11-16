<script setup>
// 會員登入：Email、密碼。成功後回原本要去的頁（?next=），沒有就到我的資料。
// 忘記密碼不在這裡重設：請店家在後台幫你重設（rule_member_reset），不寄信。
import { ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useSession } from '@/session'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// 示範會員只在本機開發顯示（seed_demo 建的假資料），正式站不露。
const isDev = import.meta.env.DEV

const route = useRoute()
const router = useRouter()
const session = useSession()
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

async function submit() {
  error.value = ''
  busy.value = true
  try {
    await session.login(email.value.trim(), password.value)
    const next = typeof route.query.next === 'string' && route.query.next.startsWith('/') ? route.query.next : '/me'
    router.replace(next)
  } catch (e) {
    const s = e.response?.status
    error.value = s === 401 ? 'Email 或密碼不對' : s === 429 ? e.response.data.detail : '連不上，稍後再試一次'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="mx-auto flex w-full max-w-sm flex-col gap-6">
    <div class="flex items-baseline justify-between">
      <h1 class="text-2xl font-semibold">登入</h1>
      <p class="text-sm text-muted-foreground">
        還不是會員？<RouterLink to="/register" class="hit-44 font-medium text-foreground underline underline-offset-4">註冊</RouterLink>
      </p>
    </div>
    <p v-if="isDev" class="text-sm text-muted-foreground">本機示範會員：aming@example.com（阿明）、xiaohua@example.com（小花），密碼是 @ 前面那段加 1234</p>
    <form class="flex flex-col gap-4" @submit.prevent="submit">
      <div class="flex flex-col gap-2">
        <Label for="email">Email</Label>
        <Input id="email" v-model="email" type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="off" class="h-11" required />
      </div>
      <div class="flex flex-col gap-2">
        <Label for="password">密碼</Label>
        <Input id="password" v-model="password" type="password" name="password" autocomplete="current-password" class="h-11" required />
      </div>
      <p v-if="error" class="text-sm text-destructive">{{ error }}</p>
      <Button type="submit" size="lg" class="h-11 w-full" :disabled="busy">{{ busy ? '登入中…' : '登入' }}</Button>
      <p class="text-sm text-muted-foreground">忘記密碼：請聯絡店家，在後台幫你重設。</p>
    </form>
  </section>
</template>
