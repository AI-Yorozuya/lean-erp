<script setup>
// 手機的殼（寬度 < 768，AppShell 切過來用；.agents/skills/intent-driven-design/畫面心法.md Layout 第 6 條、手機與前台.md 第二節）。
//   上面固定一條、中間內容自己捲、下方導覽列最多 5 格（☰ 算一格），其他收進 ☰ 打開的抽屜。
//   拇指搆得到的是螢幕下緣，所以常用的放下面；登入的人、登出、重新整理收在 ☰。
// 選單的正本還是 AppShell 的 nav（產生器從那裡讀側欄的角色），這裡只是換個樣子顯示同一份。
import { computed, provide, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Menu, RotateCw, LogOut, ChevronRight } from '@lucide/vue'
import BaseBottomSheet from '@/components/base/BaseBottomSheet.vue'
import HealthBadge from '@/components/HealthBadge.vue'
import brandIcon from '@/assets/brand/app-icon.svg'

const props = defineProps({
  nav: { type: Array, required: true }, // AppShell 過濾好角色的 visibleNav
  status: { type: String, default: 'checking' },
  user: { type: Object, default: null },
})
defineEmits(['logout'])

const route = useRoute()

// 群組攤平成一格一頁；子項沒有自己的圖示，用群組的
const pages = computed(() =>
  props.nav.flatMap((i) => (i.children ? i.children.map((c) => ({ to: c.to, label: c.label, icon: i.icon })) : [{ to: i.to, label: i.label, icon: i.icon }])),
)
const tabs = computed(() => pages.value.slice(0, 4)) // ☰ 一格＋最多 4 格
const isActive = (to) => (to === '/' ? route.path === '/' : route.path === to || route.path.startsWith(to + '/'))
const title = computed(() => pages.value.find((p) => isActive(p.to))?.label ?? '')

const menuOpen = ref(false)
const reload = () => window.location.reload()

// 會捲的是 main：BaseFab 往下捲就藏要知道是哪一個，捲動位置記憶（AppShell）也要用
const mainRef = ref(null)
provide('scrollEl', mainRef)
defineExpose({ main: mainRef })
</script>

<template>
  <div class="mobile-shell flex h-dvh w-screen flex-col overflow-hidden bg-background">
    <header class="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4" style="height: calc(56px + var(--safe-top)); padding-top: var(--safe-top)">
      <RouterLink to="/" aria-label="首頁" class="inline-flex size-11 -ml-2 items-center justify-center">
        <img :src="brandIcon" alt="" class="size-7" />
      </RouterLink>
      <h1 class="min-w-0 flex-1 truncate text-base font-semibold">{{ title }}</h1>
      <HealthBadge :status="status" />
    </header>

    <main ref="mainRef" class="mobile-main min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
      <slot />
    </main>

    <nav class="bottom-nav flex shrink-0 border-t border-border bg-card" aria-label="主選單">
      <button type="button" class="tab" :class="menuOpen && 'tab-on'" @click="menuOpen = true">
        <Menu class="size-5" /><span>選單</span>
      </button>
      <RouterLink v-for="t in tabs" :key="t.to" :to="t.to" class="tab" :class="isActive(t.to) && 'tab-on'">
        <component :is="t.icon" class="size-5" /><span>{{ t.label }}</span>
      </RouterLink>
    </nav>

    <BaseBottomSheet v-model:open="menuOpen" title="選單">
      <div class="border-b border-border py-3">
        <div class="text-sm font-medium">{{ user?.display_name ?? '訪客' }}</div>
        <div class="text-xs text-muted-foreground">{{ user?.username }}</div>
      </div>
      <RouterLink v-for="p in pages" :key="p.to" :to="p.to" class="flex h-12 items-center gap-3 border-b border-border text-sm" @click="menuOpen = false">
        <component :is="p.icon" class="size-5 text-muted-foreground" />
        <span class="flex-1" :class="isActive(p.to) && 'font-semibold'">{{ p.label }}</span>
        <ChevronRight class="size-4 text-muted-foreground" />
      </RouterLink>
      <button type="button" class="flex h-12 w-full items-center gap-3 border-b border-border text-sm" @click="reload">
        <RotateCw class="size-5 text-muted-foreground" /> 重新整理
      </button>
      <button type="button" class="flex h-12 w-full items-center gap-3 text-sm" @click="menuOpen = false; $emit('logout')">
        <LogOut class="size-5 text-muted-foreground" /> 登出
      </button>
    </BaseBottomSheet>
  </div>
</template>

<style scoped>
/* 下方導覽列：每格高 48、圖示 20、字 12；底部和左右都墊安全區，最左、最右那一格不落進圓角、瀏海；hover 只給有滑鼠的裝置 */
.bottom-nav {
  padding-bottom: env(safe-area-inset-bottom);
  padding-left: env(safe-area-inset-left);
  padding-right: env(safe-area-inset-right);
}
.tab {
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
@media (hover: hover) and (pointer: fine) {
  .tab:hover {
    color: var(--foreground);
  }
}

/* 加到主畫面（PWA）：導覽列變成浮動膠囊，左右至少留 24（避開裝置圓角）、離底 12＋安全區；
   不設 overflow:hidden（會切掉紅點）。內容區底部讓出它的高度（--bottom-reserve） */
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
/* 有抽屜打開：背景不能捲；PWA 的浮動膠囊先藏起來（iOS 上它自己一層，會蓋住抽屜） */
:global(html.sheet-open) .mobile-main {
  overflow: hidden;
}
@media (display-mode: standalone) {
  :global(html.sheet-open) .bottom-nav {
    display: none;
  }
}
</style>
