<script setup>
// 註冊（系統架構・頁面 member_register）：訪客填名字、Email、密碼，按「註冊」就成了會員、直接登入，帶去我的資料。
// 功能 feature_member_account；一個 Email 只能註冊一次（rule_member_register）。不寄驗證信。
import { ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { fetchCsrf, memberRegister } from '@/api'
import { useSession } from '@/session'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const router = useRouter()
const session = useSession()
const form = ref({ name: '', email: '', password: '' })
const errors = ref({})
const busy = ref(false)

async function submit() {
  const f = form.value
  const e = {}
  if (!f.name.trim()) e.name = '名字要填'
  if (!f.email.trim()) e.email = 'Email 要填'
  if (f.password.length < 8) e.password = '密碼至少 8 個字'
  errors.value = e
  if (Object.keys(e).length) return
  busy.value = true
  try {
    await fetchCsrf()
    // 註冊好就登入了：回來的就是這位會員，記進登入狀態
    session.member.value = await memberRegister({ name: f.name.trim(), email: f.email.trim(), password: f.password })
    router.replace({ name: 'me' })
  } catch (err) {
    const msg = err.response?.data?.detail || '連不上，稍後再試一次'
    errors.value = /Email/.test(msg) ? { email: msg } : /密碼/.test(msg) ? { password: msg } : { form: msg }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="mx-auto flex w-full max-w-sm flex-col gap-6">
    <div class="flex items-baseline justify-between">
      <h1 class="text-2xl font-semibold">註冊</h1>
      <p class="text-sm text-muted-foreground">
        已經是會員？<RouterLink to="/login" class="hit-44 font-medium text-foreground underline underline-offset-4">登入</RouterLink>
      </p>
    </div>
    <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <div class="flex flex-col gap-2">
        <Label for="name">名字</Label>
        <Input id="name" v-model="form.name" name="name" autocomplete="name" class="h-11" :aria-invalid="!!errors.name" />
        <p v-if="errors.name" class="text-sm text-destructive">{{ errors.name }}</p>
      </div>
      <div class="flex flex-col gap-2">
        <Label for="email">Email</Label>
        <Input id="email" v-model="form.email" type="email" name="email" autocomplete="email" inputmode="email" autocapitalize="off" class="h-11" :aria-invalid="!!errors.email" />
        <p v-if="errors.email" class="text-sm text-destructive">{{ errors.email }}</p>
      </div>
      <div class="flex flex-col gap-2">
        <Label for="password">密碼</Label>
        <Input id="password" v-model="form.password" type="password" name="new-password" autocomplete="new-password" class="h-11" :aria-invalid="!!errors.password" />
        <p v-if="errors.password" class="text-sm text-destructive">{{ errors.password }}</p>
        <p v-else class="text-sm text-muted-foreground">至少 8 個字，不能全是數字</p>
      </div>
      <p v-if="errors.form" class="text-sm text-destructive">{{ errors.form }}</p>
      <Button type="submit" size="lg" class="h-11 w-full" :disabled="busy">{{ busy ? '註冊中…' : '註冊' }}</Button>
    </form>
  </section>
</template>
