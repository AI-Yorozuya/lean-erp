// 後台路由。
//
// 教學重點（怎麼加一頁）：
//   1) 在 src/views/ 新增一個 .vue（例如 CustomersView.vue）。
//   2) 在下面 routes 陣列加一筆 { path: '/customers', component: () => import('@/views/CustomersView.vue') }。
//      用 () => import(...) 是 lazy load：進到該頁才下載，首頁更快。
//   3) 要上側欄就到 components/layout/AppShell.vue 的 nav 加一筆。
import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from '@/session'

const routes = [
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/tasks', name: 'tasks', component: () => import('@/views/BackgroundTaskView.vue') },
  // 新頁面路由加在這（照 intents/ 的頁面清單逐頁長出來）
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

// 登入守衛：除了標 public 的頁，其他頁沒登入就轉去 /login，登入後回原頁。
router.beforeEach(async (to) => {
  if (to.meta.public) return true
  const session = useSession()
  if (!(await session.ensure())) return { name: 'login', query: { next: to.fullPath } }
  return true
})

export default router
