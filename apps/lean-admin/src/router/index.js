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
  // 首頁＝儀表板，一開始是空的；系統長出來後放每天要看的數字（也可以照角色帶到各自的頁）
  { path: '/', name: 'home', component: () => import('@/views/DashboardView.vue') },
  { path: '/tasks', name: 'tasks', component: () => import('@/views/BackgroundTaskView.vue') },
  // meta.roles：哪些角色進得去；管理員哪頁都進得去。
  // 人事：員工只有老闆（列表＋對話框，照 top-admin）
  { path: '/employees', name: 'employees', component: () => import('@/views/EmployeeListView.vue'), meta: { roles: ['boss'] } },
  // 會員：前台註冊的客人。名單、重設密碼只有老闆
  { path: '/members', name: 'members', component: () => import('@/views/MemberListView.vue'), meta: { roles: ['boss'] } },
  // 新頁面路由加在這（照系統架構的頁面，做那條功能時逐頁長出來）
]

const router = createRouter({
  // 後台掛在 /admin（vite.config.js 的 base）：網址前面自動加 /admin，路由表照樣寫 /employees
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

// 登入守衛：除了標 public 的頁，其他頁沒登入就轉去 /login，登入後回原頁。
router.beforeEach(async (to) => {
  if (to.meta.public) return true
  const session = useSession()
  if (!(await session.ensure())) return { name: 'login', query: { next: to.fullPath } }
  // 角色限定的頁（meta.roles）：不是這個角色就回首頁。真正擋的是後端，這裡只是不讓人走進一頁空白。
  // 管理員（superuser）哪頁都進得去。
  const role = session.user.value?.role
  if (to.meta.roles && role !== 'admin' && !to.meta.roles.includes(role)) return { name: 'home' }
  return true
})

export default router
