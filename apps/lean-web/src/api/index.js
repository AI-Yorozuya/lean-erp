// 前台的 API：axios 打 /api/v1（同一個網址，vite 或 Caddy 轉給後端）。
// 登入是 session（cookie），跟後台同一種：開站先 GET /auth/csrf 拿 csrftoken，之後每個 POST 帶 X-CSRFToken（axios 自己帶）。
// 會員的端點在 /member/…：會員登入了才打得到（註冊、登入兩支例外）；後台的端點會員打不到。
import axios from 'axios'

const http = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
})

export function fetchCsrf() {
  return http.get('/auth/csrf').then((res) => res.data)
}

// ── 會員的登入（不用登入就能打的兩支之一）────────────────────────
// POST /api/v1/member/login { email, password } → 這位會員的資料；不對回 401「Email 或密碼不對」
export function memberLogin(email, password) {
  return http.post('/member/login', { email, password }).then((res) => res.data)
}
// POST /api/v1/member/logout
export function memberLogout() {
  return http.post('/member/logout').then((res) => res.data)
}

// 系統架構・功能 feature_member_account
// POST /api/v1/member/register { name, email, password } → 這位會員的資料；註冊好就登入了
export function memberRegister(payload) {
  return http.post('/member/register', payload).then((res) => res.data)
}

// 系統架構・功能 feature_member_account_view
// GET /api/v1/member/me → { name, email, created_at }；只回登入的這位，沒登入回 401
export function memberMe() {
  return http.get('/member/me').then((res) => res.data)
}

export default http
