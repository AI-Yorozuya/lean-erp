import axios from 'axios'
import router from '@/router'

const http = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
})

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

export function getHealth() {
  return http.get('/health').then((res) => res.data)
}

export function fetchCsrf() {
  return http.get('/auth/csrf').then((res) => res.data)
}
export function login(username, password) {
  return http.post('/auth/login', { username, password }).then((res) => res.data)
}
export function logout() {
  return http.post('/auth/logout').then((res) => res.data)
}
export function me() {
  return http.get('/auth/me').then((res) => res.data)
}

export function listJobs() {
  return http.get('/progress').then((res) => res.data.items)
}

export function startDemoJob() {
  return http.post('/progress/demo').then((res) => res.data)
}

export function getJob(id) {
  return http.get(`/progress/${id}`).then((res) => res.data)
}

export function listEmployees(params) {
  return http.get('/employees', { params }).then((res) => res.data)
}
export function getEmployee(id) {
  return http.get(`/employees/${id}`).then((res) => res.data)
}
export function createEmployee(payload) {
  return http.post('/employees', payload).then((res) => res.data)
}
export function updateEmployee(id, payload) {
  return http.patch(`/employees/${id}`, payload).then((res) => res.data)
}

// 系統架構・功能 feature_member_account_query
export function listMembers(params) {
  return http.get('/members', { params }).then((res) => res.data)
}

// 系統架構・功能 feature_member_account_reset
export function resetMemberPassword(id, password) {
  return http.post(`/members/${id}/password`, { password }).then((res) => res.data)
}

export default http
