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

export function memberLogin(email, password) {
  return http.post('/member/login', { email, password }).then((res) => res.data)
}
export function memberLogout() {
  return http.post('/member/logout').then((res) => res.data)
}

// 系統架構・功能 feature_member_account
export function memberRegister(payload) {
  return http.post('/member/register', payload).then((res) => res.data)
}

// 系統架構・功能 feature_member_account_view
export function memberMe() {
  return http.get('/member/me').then((res) => res.data)
}

export default http
