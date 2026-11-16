// 前台路由。
//
// 怎麼加一頁：src/views/ 加一個 .vue（檔頭寫「系統架構・頁面 <id>」），下面 routes 加一筆，要上選單就到 components/layout/WebShell.vue 的 nav 加一筆。
// meta.roles：誰進得去，照系統架構那一頁的 roles（產生器會比）：
//   guest（訪客，還沒登入的人）：誰都進得去，不用登入（註冊、登入、看商品這種）；只寫 guest 的頁，登入的會員進來就帶去我的資料。
//   member（會員）：要登入的會員；沒登入帶去登入頁，登入後回原頁。
//   沒寫：誰都進得去（首頁）。真正擋的是後端，這裡只是不讓人走進一頁空白。
import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from '@/session'

const routes = [
  // 首頁一開始是空的；系統長出來後放商品、公告
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/register', name: 'register', component: () => import('@/views/RegisterView.vue'), meta: { roles: ['guest'], title: '註冊' } },
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { roles: ['guest'], title: '登入' } },
  { path: '/me', name: 'me', component: () => import('@/views/MeView.vue'), meta: { roles: ['member'], title: '我的資料' } },
  // 新頁面路由加在這（照系統架構的頁面，做那條功能時逐頁長出來）
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: (to, from, saved) => saved || { top: 0 },
})

router.beforeEach(async (to) => {
  const roles = to.meta.roles
  if (!roles) return true
  const session = useSession()
  const loggedIn = await session.ensure()
  if (roles.includes('guest')) {
    // 只給訪客的頁（註冊、登入）：已經是登入的會員，就不用再來
    if (loggedIn && !roles.includes('member')) return { name: 'me' }
    return true
  }
  if (roles.includes('member') && !loggedIn) return { name: 'login', query: { next: to.fullPath } }
  return true
})

// 分頁標題：「我的資料｜店名」
router.afterEach((to) => {
  const shop = document.title.split('｜').pop()
  document.title = to.meta.title ? `${to.meta.title}｜${shop}` : shop
})

export default router
