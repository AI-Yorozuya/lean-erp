import axios from 'axios'
import router from '@/router'

const http = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
})

http.interceptors.request.use((config) => {
  if (config.params) config.params = Object.fromEntries(Object.entries(config.params).filter(([, v]) => v !== '' && v != null))
  return config
})

const NO_REFRESH = ['/staff/auth/login', '/staff/auth/refresh', '/staff/auth/logout']
const canRefresh = (config) => config && !config.retried && !NO_REFRESH.includes(config.url)

let refreshing = null
function refreshOnce() {
  refreshing ??= http.post('/staff/auth/refresh').finally(() => { refreshing = null })
  return refreshing
}

http.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status !== 401) throw err
    if (canRefresh(err.config)) {
      const refreshed = await refreshOnce().then(() => true, () => false)
      if (refreshed) return http.request({ ...err.config, retried: true })
    }
    if (router.currentRoute.value.name !== 'login') {
      router.push({ name: 'login', query: { next: router.currentRoute.value.fullPath } })
    }
    throw err
  },
)

export function getHealth() {
  return http.get('/health/ready').then((res) => res.data)
}

export function login(username, password) {
  return http.post('/staff/auth/login', { username, password }).then((res) => res.data)
}
export function logout() {
  return http.post('/staff/auth/logout').then((res) => res.data)
}
export function me() {
  return http.get('/staff/auth/me').then((res) => res.data)
}

export function listStaff(params) {
  return http.get('/staff', { params }).then((res) => res.data)
}
export function createStaff(payload) {
  return http.post('/staff', payload).then((res) => res.data)
}
export function updateStaff(id, payload) {
  return http.put(`/staff/${id}`, payload).then((res) => res.data)
}
export function deactivateStaff(id) {
  return http.post(`/staff/${id}/deactivate`).then((res) => res.data)
}
export function activateStaff(id) {
  return http.post(`/staff/${id}/activate`).then((res) => res.data)
}

export default http
