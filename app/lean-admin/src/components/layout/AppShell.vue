<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { LayoutDashboard, ChevronDown, ChevronsLeft, ChevronsRight, User, Users, Factory, Handshake, Building2, ClipboardList, FileText, ListChecks, ListOrdered, LogOut, Package, Store, Truck, Wallet, HandCoins, Receipt, ScrollText, Lock } from '@lucide/vue'
import { useSession } from '@/session'
import ConnectionStatus from '@/components/ConnectionStatus.vue'
import { BaseConfirmDialog } from '@/components/base'
import MobileHeader from '@/components/layout/MobileHeader.vue'
import MobileNav from '@/components/layout/MobileNav.vue'
import { useConnection } from '@/composables/useConnection'
import { useDevice } from '@/composables/useDevice'
import { useUnsaved } from '@/composables/useUnsaved'
import { errorText } from '@/lib/errors'
import { toast } from '@/lib/toast'
import Toaster from '@/components/Toaster.vue'
import brandIcon from '@/assets/brand/app-icon.svg'
import brandWordmark from '@/assets/brand/wordmark.svg'

const nav = [
  { to: '/', label: '儀表板', icon: LayoutDashboard, roles: ['BOSS', 'SALES'] },
  { label: '銷售', icon: Handshake, roles: ['BOSS', 'SALES'], children: [{ to: '/quotes', label: '報價單', icon: FileText }, { to: '/orders', label: '訂單', icon: ClipboardList }, { to: '/deliveries', label: '銷貨單', icon: Truck, menuOnly: true }, { to: '/customers', label: '客戶', icon: Store }, { to: '/items', label: '品項', icon: Package }] },
  { label: '生產', icon: Factory, roles: ['BOSS', 'SALES', 'WORKER'], children: [{ to: '/production', label: '生產進度', icon: ListChecks }, { to: '/work-stations', label: '站別', icon: ListOrdered, roles: ['BOSS'] }] },
  { label: '帳款管理', icon: Wallet, roles: ['BOSS', 'ACCOUNTANT', 'SALES'], children: [{ to: '/receivables', label: '應收帳款', icon: HandCoins }, { to: '/statements', label: '對帳單', icon: ScrollText }, { to: '/receipts', label: '收款單', icon: Receipt }, { to: '/closings', label: '關帳', icon: Lock }] },
  { label: '人事', icon: Users, roles: ['BOSS'], children: [{ to: '/employees', label: '員工', icon: Users }] },
  { to: '/company', label: '公司資料', icon: Building2, roles: ['BOSS'] },
]

const route = useRoute()
const router = useRouter()

const { isMobile, isDesktop } = useDevice()
const mainRef = ref(null)
// 外部限制：vue-router 的 savedPosition 只記視窗的捲動位置，這裡捲的是 <main>，所以自己記。https://router.vuejs.org/guide/advanced/scroll-behavior.html
const scrollMemory = new Map()
const pageOf = (to) => to.matched[0]?.components.default
function restoreScroll() {
  if (mainRef.value) mainRef.value.scrollTop = scrollMemory.get(route.fullPath) ?? 0
}
const { asking, isUnsaved, confirmLeave, discard, reply } = useUnsaved()
const stopGuards = [
  router.beforeEach((to, from) => to.path === from.path || confirmLeave()),
  router.beforeEach((to, from) => {
    if (mainRef.value) scrollMemory.set(from.fullPath, mainRef.value.scrollTop)
  }),
  router.afterEach((to, from) => {
    if (pageOf(to) === pageOf(from)) nextTick(restoreScroll)
  }),
]

const isItemActive = (to) => route.path === to || route.path.startsWith(to + '/')
const isGroupActive = (item) => item.children.some((c) => isItemActive(c.to))

const openGroups = ref(new Set(nav.filter((i) => i.children).map((i) => i.label)))
const isGroupOpen = (item) => openGroups.value.has(item.label)
function toggleGroup(item) {
  if (!expanded.value) {
    setExpanded(true)
    openGroups.value.add(item.label)
    return
  }
  if (openGroups.value.has(item.label)) openGroups.value.delete(item.label)
  else openGroups.value.add(item.label)
}

watch(
  () => route.path,
  () => {
    for (const item of nav) {
      if (item.children && isGroupActive(item)) openGroups.value.add(item.label)
    }
  },
  { immediate: true },
)

const STORAGE_KEY = 'leanSidebarExpanded'
const expanded = ref(false)
watch(
  isDesktop,
  (wide) => {
    expanded.value = wide && localStorage.getItem(STORAGE_KEY) !== 'false'
  },
  { immediate: true },
)
function setExpanded(on) {
  expanded.value = on
  localStorage.setItem(STORAGE_KEY, String(on))
}

const session = useSession()
const userMenuOpen = ref(false)
const canSee = (roles) => !roles || session.user.value?.role === 'ADMIN' || roles.includes(session.user.value?.role)
const visibleNav = computed(() =>
  nav.filter((i) => canSee(i.roles)).map((i) => (i.children ? { ...i, children: i.children.filter((c) => canSee(c.roles)) } : i)),
)
const pages = computed(() => visibleNav.value.flatMap((i) => i.children ?? i))
const title = computed(() => pages.value.find((p) => isItemActive(p.to))?.label ?? '')
async function doLogout() {
  userMenuOpen.value = false
  if (!(await confirmLeave())) return
  try {
    await session.logout()
  } catch (err) {
    toast(errorText(err, '登出失敗，稍後再試一次'))
    return
  }
  discard()
  router.push({ name: 'login' })
}
const userMenuRef = ref(null)
function onClickOutside(e) {
  if (userMenuRef.value && !userMenuRef.value.contains(e.target)) userMenuOpen.value = false
}

function onBeforeUnload(e) {
  if (isUnsaved()) e.preventDefault()
}

const { check } = useConnection()
onMounted(() => {
  document.addEventListener('click', onClickOutside)
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('offline', check)
  window.addEventListener('online', check)
  check()
})
onBeforeUnmount(() => {
  stopGuards.forEach((stop) => stop())
  document.removeEventListener('click', onClickOutside)
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.removeEventListener('offline', check)
  window.removeEventListener('online', check)
})
</script>

<template>
  <div class="flex h-dvh w-screen overflow-hidden">
    <aside
      v-if="!isMobile"
      class="flex h-full flex-col overflow-hidden border-r border-border bg-card transition-[width] duration-200"
      :class="expanded ? 'w-44' : 'w-16'"
    >
      <RouterLink
        v-ripple
        to="/"
        title="Uncapped Labs"
        aria-label="Uncapped Labs 首頁"
        class="state-layer relative flex h-14 shrink-0 cursor-pointer items-center overflow-hidden border-b border-border text-left"
        :class="expanded ? 'justify-start px-5' : 'justify-center'"
      >
        <img v-if="expanded" :src="brandWordmark" alt="Uncapped Labs" class="h-3.5 w-auto" />
        <img v-else :src="brandIcon" alt="Uncapped Labs" class="size-7 shrink-0" />
      </RouterLink>

      <nav class="flex flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto p-2">
        <template v-for="item in visibleNav" :key="item.label">
          <RouterLink
            v-if="item.to"
            v-ripple
            :to="item.to"
            :title="item.label"
            :class="[
              'state-layer relative flex w-full items-center rounded-md text-sm',
              expanded ? 'gap-3 px-3 py-2' : 'justify-center px-0 py-2.5',
              isItemActive(item.to) ? 'nav-on font-semibold' : 'text-muted-foreground',
            ]"
          >
            <component :is="item.icon" class="size-[18px] shrink-0" />
            <span v-show="expanded" class="whitespace-nowrap">{{ item.label }}</span>
          </RouterLink>

          <template v-else>
            <button
              v-ripple
              type="button"
              :title="item.label"
              :class="[
                'state-layer relative flex w-full items-center rounded-md text-sm',
                expanded ? 'gap-3 px-3 py-2' : 'justify-center px-0 py-2.5',
                isGroupActive(item)
                  ? ['font-semibold text-foreground', !expanded && 'nav-on']
                  : 'text-muted-foreground',
              ]"
              @click="toggleGroup(item)"
            >
              <component :is="item.icon" class="size-[18px] shrink-0" />
              <template v-if="expanded">
                <span class="flex-1 whitespace-nowrap text-left">{{ item.label }}</span>
                <ChevronDown class="size-4 transition-transform duration-200" :class="isGroupOpen(item) ? 'rotate-180' : ''" />
              </template>
            </button>

            <div v-show="expanded && isGroupOpen(item)" class="mt-0.5 flex flex-col gap-0.5">
              <RouterLink
                v-for="child in item.children"
                :key="child.to"
                v-ripple
                :to="child.to"
                :class="[
                  'state-layer relative flex w-full items-center rounded-md py-2 pl-11 pr-3 text-left text-sm',
                  isItemActive(child.to) ? 'nav-on nav-on-child font-semibold' : 'text-muted-foreground',
                ]"
              >
                <span class="whitespace-nowrap">{{ child.label }}</span>
              </RouterLink>
            </div>
          </template>
        </template>
      </nav>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col overflow-hidden">
      <MobileHeader v-if="isMobile" :title="title" />
      <header v-else class="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-6">
        <button
          v-ripple
          type="button"
          :title="expanded ? '收合側邊欄' : '展開側邊欄'"
          :aria-label="expanded ? '收合側邊欄' : '展開側邊欄'"
          :aria-expanded="expanded"
          class="state-layer press-scale relative -ml-2 inline-flex size-9 items-center justify-center rounded-full text-muted-foreground"
          @click="setExpanded(!expanded)"
        >
          <ChevronsLeft v-if="expanded" class="size-5" />
          <ChevronsRight v-else class="size-5" />
        </button>

        <div class="flex items-center gap-4">
          <ConnectionStatus />
          <div ref="userMenuRef" class="relative">
            <button
              v-ripple
              type="button"
              :title="session.user.value?.display_name ?? '訪客'"
              :aria-label="'使用者選單：' + (session.user.value?.display_name ?? '訪客')"
              :aria-expanded="userMenuOpen"
              class="state-layer press-scale relative inline-flex size-9 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm"
              :class="userMenuOpen ? 'ring-2 ring-ring ring-offset-2' : ''"
              @click="userMenuOpen = !userMenuOpen"
            >
              <User class="size-4" />
            </button>
            <transition
              enter-active-class="transition duration-100 ease-out"
              enter-from-class="-translate-y-1 scale-95 opacity-0"
              enter-to-class="translate-y-0 scale-100 opacity-100"
              leave-active-class="transition duration-75 ease-in"
              leave-to-class="-translate-y-1 scale-95 opacity-0"
            >
              <div v-if="userMenuOpen" class="absolute top-full right-0 z-50 mt-2 min-w-44 origin-top-right rounded-md border border-border bg-card py-1 shadow-lg">
                <div class="border-b border-border px-4 py-2 text-sm font-medium text-foreground">{{ session.user.value?.display_name ?? '訪客' }}</div>
                <div class="px-4 pb-1 pt-1 text-xs text-muted-foreground">{{ session.user.value?.username }}</div>
                <button v-ripple type="button" class="state-layer relative flex w-full items-center gap-2 px-4 py-2 text-sm text-foreground" @click="doLogout">
                  <LogOut class="size-4" /> 登出
                </button>
              </div>
            </transition>
          </div>
        </div>
      </header>

      <main ref="mainRef" class="page-main min-w-0 flex-1 scroll-pt-16 overflow-auto bg-background px-[var(--page-x)] pt-[var(--page-top)] pb-6">
        <RouterView v-slot="{ Component }">
          <Suspense @resolve="restoreScroll"><component :is="Component" class="page-in" /></Suspense>
        </RouterView>
      </main>
      <div id="page-actions" class="page-actions [&>*]:h-10 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:px-2" />
      <MobileNav v-if="isMobile" :pages="pages" :is-active="isItemActive" :user="session.user.value" @logout="doLogout" />
    </div>

    <BaseConfirmDialog
      :open="asking"
      title="還沒儲存"
      message="這一頁有改動還沒儲存，離開後不會保留。"
      confirm-text="不儲存，離開"
      cancel-text="繼續編輯"
      variant="danger"
      @update:open="reply(false)"
      @confirm="reply(true)"
    />
    <Toaster />
  </div>
</template>

<style scoped>
:global(html.sheet-open) .page-main {
  overflow: hidden;
}
.page-actions {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  padding: 8px var(--page-x);
  background: var(--card);
  border-top: 1px solid var(--border);
}
.page-actions:empty {
  display: none;
}
@media (display-mode: standalone) and (width < 768px) {
  .page-main:has(+ .page-actions:empty),
  .page-actions {
    padding-bottom: var(--bottom-reserve);
  }
}
.nav-on {
  position: relative;
  background: var(--nav-active);
  color: var(--nav-active-foreground);
}
.nav-on::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  height: 18px;
  width: 3px;
  border-radius: 9999px;
  background: var(--nav-active-bar);
  transform: translateY(-50%);
}
.nav-on-child::before {
  left: 2rem;
  height: 14px;
}
</style>
