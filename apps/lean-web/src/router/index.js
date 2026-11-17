import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from '@/session'

const routes = [
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/register', name: 'register', component: () => import('@/views/RegisterView.vue'), meta: { roles: ['guest'], title: '註冊' } },
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { roles: ['guest'], title: '登入' } },
  { path: '/me', name: 'me', component: () => import('@/views/MeView.vue'), meta: { roles: ['member'], title: '我的資料' } },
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
    if (loggedIn && !roles.includes('member')) return { name: 'me' }
    return true
  }
  if (roles.includes('member') && !loggedIn) return { name: 'login', query: { next: to.fullPath } }
  return true
})

router.afterEach((to) => {
  const shop = document.title.split('｜').pop()
  document.title = to.meta.title ? `${to.meta.title}｜${shop}` : shop
})

export default router
