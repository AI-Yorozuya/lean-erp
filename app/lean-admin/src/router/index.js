import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from '@/session'

const routes = [
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { public: true } },
  { path: '/', name: 'home', component: () => import('@/views/DashboardView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/customers', name: 'customers', component: () => import('@/views/CustomerListView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/customers/new', name: 'customer-new', component: () => import('@/views/CustomerDetailView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/customers/:id(\\d+)', name: 'customer', component: () => import('@/views/CustomerDetailView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/items', name: 'items', component: () => import('@/views/ItemListView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/quotes', name: 'quotes', component: () => import('@/views/QuoteListView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/quotes/new', name: 'quote-new', component: () => import('@/views/QuoteEditView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/quotes/:id(\\d+)', name: 'quote', component: () => import('@/views/QuoteEditView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/orders', name: 'orders', component: () => import('@/views/OrderListView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/orders/new', name: 'order-new', component: () => import('@/views/OrderEditView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/orders/:id(\\d+)', name: 'order', component: () => import('@/views/OrderEditView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/deliveries', name: 'deliveries', component: () => import('@/views/DeliveryListView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/deliveries/new', name: 'delivery-new', component: () => import('@/views/DeliveryEditView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/deliveries/:id(\\d+)', name: 'delivery', component: () => import('@/views/DeliveryEditView.vue'), meta: { roles: ['BOSS', 'SALES'] } },
  { path: '/production', name: 'production-list', component: () => import('@/views/ProductionListView.vue'), meta: { roles: ['BOSS', 'SALES', 'WORKER'] } },
  { path: '/production/:id(\\d+)', name: 'production', component: () => import('@/views/ProductionDetailView.vue'), meta: { roles: ['BOSS', 'SALES', 'WORKER'] } },
  { path: '/receivables', name: 'receivables', component: () => import('@/views/ReceivableListView.vue'), meta: { roles: ['BOSS', 'ACCOUNTANT', 'SALES'] } },
  { path: '/receivables/:customerId(\\d+)', name: 'receivable', component: () => import('@/views/ReceivableDetailView.vue'), meta: { roles: ['BOSS', 'ACCOUNTANT', 'SALES'] } },
  { path: '/statements', name: 'statements', component: () => import('@/views/StatementListView.vue'), meta: { roles: ['BOSS', 'ACCOUNTANT', 'SALES'] } },
  { path: '/closings', name: 'closings', component: () => import('@/views/ClosingListView.vue'), meta: { roles: ['BOSS', 'ACCOUNTANT', 'SALES'] } },
  { path: '/receipts', name: 'receipts', component: () => import('@/views/ReceiptListView.vue'), meta: { roles: ['BOSS', 'ACCOUNTANT', 'SALES'] } },
  { path: '/receipts/new', name: 'receipt-new', component: () => import('@/views/ReceiptNewView.vue'), meta: { roles: ['BOSS', 'ACCOUNTANT'] } },
  { path: '/work-stations', name: 'work-stations', component: () => import('@/views/WorkStationListView.vue'), meta: { roles: ['BOSS'] } },
  { path: '/employees', name: 'employees', component: () => import('@/views/EmployeeListView.vue'), meta: { roles: ['BOSS'] } },
  { path: '/company', name: 'company', component: () => import('@/views/CompanyProfileView.vue'), meta: { roles: ['BOSS'] } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const HOME = { WORKER: 'production-list', ACCOUNTANT: 'receivables' }

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to) => {
  if (to.meta.public) return true
  const session = useSession()
  if (!(await session.ensure())) return { name: 'login', query: { next: to.fullPath } }
  const role = session.user.value?.role
  if (to.meta.roles && role !== 'ADMIN' && !to.meta.roles.includes(role)) return { name: HOME[role] ?? 'home' }
  return true
})

const PRELOAD_AFTER_MS = 800
let preloaded = false
router.afterEach((to) => {
  if (preloaded || to.meta.public) return
  preloaded = true
  setTimeout(() => routes.forEach((r) => r.component?.().catch(() => {})), PRELOAD_AFTER_MS)
})

let staleBuild = false
window.addEventListener('vite:preloadError', () => { staleBuild = true })
router.onError((err, to, from) => {
  if (staleBuild && from.matched.length) window.location.assign(to.fullPath)
})

export default router
