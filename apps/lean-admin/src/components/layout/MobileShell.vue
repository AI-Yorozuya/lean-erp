<script setup>
import { computed, provide, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Menu, RotateCw, LogOut, ChevronRight } from '@lucide/vue'
import BaseBottomSheet from '@/components/base/BaseBottomSheet.vue'
import HealthBadge from '@/components/HealthBadge.vue'
import brandIcon from '@/assets/brand/app-icon.svg'

const props = defineProps({
  nav: { type: Array, required: true },
  status: { type: String, default: 'checking' },
  user: { type: Object, default: null }
})
const emit = defineEmits(['logout'])

const route = useRoute()

const pages = computed(() =>
  props.nav.flatMap((i) =>
    i.children
      ? i.children.map((c) => ({ to: c.to, label: c.label, icon: i.icon }))
      : [{ to: i.to, label: i.label, icon: i.icon }]
  )
)
const tabs = computed(() => pages.value.slice(0, 4))
const isActive = (to) => (to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(to + '/'))
const title = computed(() => pages.value.find((p) => isActive(p.to))?.label ?? '')

const menuOpen = ref(false)
function logout() {
  menuOpen.value = false
  emit('logout')
}
const reload = () => window.location.reload()

const mainRef = ref(null)
provide('scrollEl', mainRef)
defineExpose({ main: mainRef })
</script>

<template>
  <div class="mobile-shell flex h-dvh w-screen flex-col overflow-hidden bg-background">
    <header
      class="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4"
      style="height: calc(56px + var(--safe-top)); padding-top: var(--safe-top)"
    >
      <RouterLink v-ripple to="/" aria-label="首頁" class="state-layer relative inline-flex size-11 -ml-2 items-center justify-center">
        <img :src="brandIcon" alt="" class="size-7" />
      </RouterLink>
      <h1 class="min-w-0 flex-1 truncate text-base font-semibold">{{ title }}</h1>
      <HealthBadge :status="status" />
    </header>

    <main ref="mainRef" class="mobile-main min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
      <slot />
    </main>

    <nav class="bottom-nav flex shrink-0 border-t border-border bg-card" aria-label="主選單">
      <button v-ripple type="button" class="tab state-layer" :class="menuOpen && 'tab-on'" @click="menuOpen = true">
        <Menu class="size-5" /><span>選單</span>
      </button>
      <RouterLink v-for="t in tabs" :key="t.to" v-ripple :to="t.to" class="tab state-layer" :class="isActive(t.to) && 'tab-on'">
        <component :is="t.icon" class="size-5" /><span>{{ t.label }}</span>
      </RouterLink>
    </nav>

    <BaseBottomSheet v-model:open="menuOpen" title="選單">
      <div class="border-b border-border py-3">
        <div class="text-sm font-medium">{{ user?.display_name ?? '訪客' }}</div>
        <div class="text-xs text-muted-foreground">{{ user?.username }}</div>
      </div>
      <RouterLink
        v-for="p in pages"
        :key="p.to"
        v-ripple
        :to="p.to"
        class="state-layer relative flex h-12 items-center gap-3 border-b border-border text-sm"
        @click="menuOpen = false"
      >
        <component :is="p.icon" class="size-5 text-muted-foreground" />
        <span class="flex-1" :class="isActive(p.to) && 'font-semibold'">{{ p.label }}</span>
        <ChevronRight class="size-4 text-muted-foreground" />
      </RouterLink>
      <button v-ripple type="button" class="state-layer relative flex h-12 w-full items-center gap-3 border-b border-border text-sm" @click="reload">
        <RotateCw class="size-5 text-muted-foreground" /> 重新整理
      </button>
      <button v-ripple type="button" class="state-layer relative flex h-12 w-full items-center gap-3 text-sm" @click="logout">
        <LogOut class="size-5 text-muted-foreground" /> 登出
      </button>
    </BaseBottomSheet>
  </div>
</template>

<style scoped>
.bottom-nav {
  padding-bottom: env(safe-area-inset-bottom);
  padding-left: env(safe-area-inset-left);
  padding-right: env(safe-area-inset-right);
}
.tab {
  position: relative;
  display: flex;
  flex: 1;
  height: 48px;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 12px;
  color: var(--muted-foreground);
  -webkit-tap-highlight-color: transparent;
}
.tab span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab:active {
  transform: scale(0.97);
}
.tab-on {
  color: var(--nav-active-foreground);
  font-weight: 600;
}

@media (display-mode: standalone) {
  .bottom-nav {
    position: fixed;
    left: max(24px, env(safe-area-inset-left));
    right: max(24px, env(safe-area-inset-right));
    bottom: calc(env(safe-area-inset-bottom) + 12px);
    height: 56px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 24px;
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
  }
  .tab {
    height: 56px;
  }
  .mobile-main {
    padding-bottom: var(--bottom-reserve);
  }
}
:global(html.sheet-open) .mobile-main {
  overflow: hidden;
}
/* 外部限制：iOS 把 PWA 的浮動導覽列放在自己一層，不理 z-index，不藏起來會蓋住抽屜。 */
@media (display-mode: standalone) {
  :global(html.sheet-open) .bottom-nav {
    display: none;
  }
}
</style>
