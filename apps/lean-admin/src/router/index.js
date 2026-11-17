import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from '@/session'

const routes = [
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
  { path: '/', name: 'home', component: () => import('@/views/DashboardView.vue') },
  { path: '/tasks', name: 'tasks', component: () => import('@/views/BackgroundTaskView.vue') },
  { path: '/employees', name: 'employees', component: () => import('@/views/EmployeeListView.vue'), meta: { roles: ['boss'] } },
  { path: '/members', name: 'members', component: () => import('@/views/MemberListView.vue'), meta: { roles: ['boss'] } },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to) => {
  if (to.meta.public) return true
  const session = useSession()
  if (!(await session.ensure())) return { name: 'login', query: { next: to.fullPath } }
  const role = session.user.value?.role
  if (to.meta.roles && role !== 'admin' && !to.meta.roles.includes(role)) return { name: 'home' }
  return true
})

export default router
