<script setup>
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { Menu, RotateCw, LogOut, ChevronRight } from '@lucide/vue'
import BaseBottomSheet from '@/components/base/BaseBottomSheet.vue'

const props = defineProps({
  pages: { type: Array, required: true },
  isActive: { type: Function, required: true },
  user: { type: Object, default: null },
})
const emit = defineEmits(['logout'])

const tabs = computed(() => props.pages.filter((page) => !page.menuOnly).slice(0, 4))
const menuOpen = ref(false)
function logout() {
  menuOpen.value = false
  emit('logout')
}
const reload = () => window.location.reload()
</script>

<template>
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
}
/* 外部限制：iOS 把 PWA 的浮動導覽列放在自己一層，不理 z-index，不藏起來會蓋住抽屜。 */
@media (display-mode: standalone) {
  :global(html.sheet-open) .bottom-nav {
    display: none;
  }
}
</style>
