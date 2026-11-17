<script setup>
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useSession } from '@/session'

const nav = [
  { to: '/register', label: '註冊', roles: ['guest'] },
  { to: '/login', label: '登入', roles: ['guest'] },
  { to: '/me', label: '我的資料', roles: ['member'] },
]

const session = useSession()
const router = useRouter()
session.ensure()
const visible = computed(() => nav.filter((n) => n.roles.includes(session.member.value ? 'member' : 'guest')))

async function logout() {
  await session.logout()
  router.push('/')
}
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur">
      <div class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
        <RouterLink to="/" class="hit-44 text-base font-semibold tracking-wide">〔店名〕</RouterLink>
        <nav class="flex items-center gap-5 text-sm" aria-label="主選單">
          <RouterLink
            v-for="n in visible"
            :key="n.to"
            :to="n.to"
            class="hit-44 text-muted-foreground hover:text-foreground"
            active-class="!text-foreground font-medium"
          >
            {{ n.label }}
          </RouterLink>
          <button v-if="session.member.value" type="button" class="hit-44 cursor-pointer text-muted-foreground hover:text-foreground" @click="logout">登出</button>
        </nav>
      </div>
    </header>
    <main class="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
      <slot />
    </main>
  </div>
</template>
