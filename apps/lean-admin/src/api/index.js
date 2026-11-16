// 最小的 API 包裝：建一個 axios instance，baseURL 設成 /api/v1。
// 搭配 vite.config.js 的 proxy，/api 會被轉到後端 :8000。
//
// 教學重點：登入是 session（cookie），不是 token——
//   1) 開站先 GET /auth/csrf 拿 csrftoken cookie；
//   2) 之後每個 POST 帶 X-CSRFToken header（axios 認得 xsrf 那兩個設定就會自己帶）；
//   3) 後端回 401 ＝ 沒登入，統一在這裡轉去 /login，頁面不用各自處理。
import axios from 'axios'
import router from '@/router'

const http = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
})

// 網址上的篩選條件空著就不送（列表的狀態都放在網址，空的 customer= 後端會當成不是數字）
http.interceptors.request.use((config) => {
  if (config.params) config.params = Object.fromEntries(Object.entries(config.params).filter(([, v]) => v !== '' && v != null))
  return config
})

http.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && router.currentRoute.value.name !== 'login') {
      router.push({ name: 'login', query: { next: router.currentRoute.value.fullPath } })
    }
    return Promise.reject(err)
  },
)

// 對應後端 GET /api/v1/health → { status: "ok" }
export function getHealth() {
  return http.get('/health').then((res) => res.data)
}

// ── 登入（accounts）─────────────────────────────────────────
export function fetchCsrf() {
  return http.get('/auth/csrf').then((res) => res.data)
}
export function login(username, password) {
  return http.post('/auth/login', { username, password }).then((res) => res.data)
}
export function logout() {
  return http.post('/auth/logout').then((res) => res.data)
}
// GET /api/v1/auth/me → { username, display_name, role }；role＝boss／sales／admin（系統架構・角色），沒登入回 401
export function me() {
  return http.get('/auth/me').then((res) => res.data)
}

// ── 背景任務（progress）─────────────────────────────────────
// GET /api/v1/progress → 背景任務清單（最新在前、最多 50 筆；一般人只看得到自己按的）。有 RUNNING 就每 2 秒輪詢。
export function listJobs() {
  return http.get('/progress').then((res) => res.data.items)
}

// POST /api/v1/progress/demo → 派一個示範任務，回 job 資料
export function startDemoJob() {
  return http.post('/progress/demo').then((res) => res.data)
}

// GET /api/v1/progress/{id} → 查單一任務目前進度
export function getJob(id) {
  return http.get(`/progress/${id}`).then((res) => res.data)
}

// ── 員工（staff，只有老闆）──────────────────────────────────
// GET /api/v1/employees?q=&status=active|inactive|all&page=&page_size= → { items, count }
export function listEmployees(params) {
  return http.get('/employees', { params }).then((res) => res.data)
}
export function getEmployee(id) {
  return http.get(`/employees/${id}`).then((res) => res.data)
}
// POST { name, role, username, password }：同時開登入帳號
export function createEmployee(payload) {
  return http.post('/employees', payload).then((res) => res.data)
}
// PATCH { name?, role?, active? }：沒有刪除，走了就離職、不刪（active=false，帳號一起停用）
export function updateEmployee(id, payload) {
  return http.patch(`/employees/${id}`, payload).then((res) => res.data)
}

// 系統架構・功能 feature_member_account_query
// ── 會員帳號（members，只有老闆）：會員在前台註冊的帳號 ─────────────
// GET /api/v1/members?q=&page=&page_size= → { items: [{ id, name, email, created_at }], count }
export function listMembers(params) {
  return http.get('/members', { params }).then((res) => res.data)
}

// 系統架構・功能 feature_member_account_reset
// POST /api/v1/members/{id}/password { password }：會員忘記密碼，老闆設一個新的告訴他；會員原本的登入跟著失效
export function resetMemberPassword(id, password) {
  return http.post(`/members/${id}/password`, { password }).then((res) => res.data)
}

export default http
