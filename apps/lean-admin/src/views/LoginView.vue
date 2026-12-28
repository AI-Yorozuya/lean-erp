<script setup>
// 畫面：員工登入
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { User, Lock, Eye, EyeOff } from '@lucide/vue'
import { errorText } from '@/lib/errors'
import { useSession } from '@/session'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { BaseCheckbox } from '@/components/base'
import brandWordmark from '@/assets/brand/wordmark-reverse.svg'

const REMEMBER_KEY = 'leanLoginUsername'
const isDev = import.meta.env.DEV

const route = useRoute()
const router = useRouter()
const session = useSession()

const remembered = localStorage.getItem(REMEMBER_KEY) || ''
const username = ref(remembered)
const password = ref('')
const rememberMe = ref(!!remembered)
const showPassword = ref(false)
const showForgot = ref(false)
const error = ref('')
const busy = ref(false)

async function submit() {
  error.value = ''
  busy.value = true
  try {
    await session.login(username.value, password.value)
    if (rememberMe.value) localStorage.setItem(REMEMBER_KEY, username.value)
    else localStorage.removeItem(REMEMBER_KEY)
    router.replace(typeof route.query.next === 'string' ? route.query.next : '/')
  } catch (e) {
    error.value = errorText(e, '連不上後端，稍後再試')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex h-dvh w-screen flex-col overflow-y-auto bg-primary md:flex-row md:overflow-hidden">
    <div class="mt-auto flex shrink-0 items-center justify-center px-4 pt-8 pb-8 md:mt-0 md:basis-1/2 md:p-0">
      <img :src="brandWordmark" alt="Uncapped Labs" class="h-6 w-auto md:h-9" />
    </div>

    <div class="mb-auto flex shrink-0 items-center justify-center px-5 pb-8 md:mb-0 md:basis-1/2 md:bg-background md:pb-0">
      <form
        class="w-full max-w-[380px] rounded-3xl bg-card px-6 pt-7 pb-8 shadow-[0_8px_28px_rgba(0,0,0,0.12)] md:px-8 md:pt-8 md:pb-10"
        @submit.prevent="submit"
      >
        <h1 class="mb-4 text-center text-[17px] font-bold tracking-[2px] text-foreground">管理後台</h1>
        <div class="mb-6 border-t border-border" />

        <div class="flex flex-col gap-4">
          <div class="relative">
            <User class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              v-model="username"
              name="username"
              class="h-10 pl-10"
              placeholder="帳號"
              aria-label="帳號"
              autocomplete="username"
              autocapitalize="off"
              required
              autofocus
            />
          </div>

          <div class="relative">
            <Lock class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              v-model="password"
              name="password"
              class="h-10 pr-10 pl-10"
              :type="showPassword ? 'text' : 'password'"
              placeholder="密碼"
              aria-label="密碼"
              autocomplete="current-password"
              required
            />
            <button
              v-ripple
              type="button"
              class="state-layer absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded-full p-1.5 text-muted-foreground"
              :title="showPassword ? '隱藏密碼' : '顯示密碼'"
              @click="showPassword = !showPassword"
            >
              <EyeOff v-if="showPassword" class="size-4" />
              <Eye v-else class="size-4" />
            </button>
          </div>

          <div class="flex items-center justify-between text-sm text-muted-foreground">
            <BaseCheckbox v-model="rememberMe" label="記住我" />
            <button type="button" class="cursor-pointer hover:text-foreground hover:underline" @click="showForgot = true">忘記密碼？</button>
          </div>

          <p v-if="error" class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{{ error }}</p>

          <Button type="submit" shape="pill" class="mt-2 h-10 w-full md:h-9" :loading="busy">登入</Button>

          <p v-if="isDev" class="text-center text-xs text-muted-foreground">示範帳號 boss，密碼 boss1234</p>
        </div>
      </form>
    </div>

    <Dialog v-model:open="showForgot">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>忘記密碼</DialogTitle>
          <DialogDescription>後台不提供自己重設密碼，請聯絡管理員協助。</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button @click="showForgot = false">我知道了</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
