// 預約的 API 呼叫。對應後端 apps/booking/apis.py 的 /admin/* 端點。
//
// 教學重點：
// - 空格是後端算的（班表 → 扣公休/已約/過去），前端不自己排時間。
// - 狀態轉移一律送後端，非法轉移或撞班回 422，前端把 detail 顯示給人看即可
//   （鐵則住在後端：{同顧問同時段不可雙約}）。
import http from './index'

// ── 預約表 ────────────────────────────
export function listBookings({ page = 1, pageSize = 20, search = '', status = '', resource = '', dateFrom = '', dateTo = '' } = {}) {
  const params = { page, page_size: pageSize }
  if (search) params.search = search
  if (status && status !== 'all') params.status = status
  if (resource) params.resource = resource
  if (dateFrom) params.date_from = dateFrom
  if (dateTo) params.date_to = dateTo
  return http.get('/booking/admin/bookings', { params }).then((res) => res.data) // → { items, count, status_counts }
}

// 一週的行事曆（Y 軸時間 × X 軸日期）。傳任一天，回那一週；格子狀態由後端算
// （booked/open/closed/off）——「哪一格能約」不放前端。
export function getWeekGrid({ date = '', resource = '' } = {}) {
  const params = {}
  if (date) params.date = date
  if (resource) params.resource = resource
  return http.get('/booking/admin/week', { params }).then((res) => res.data)
}

// 單日版（Y 軸顧問 × X 軸時間）——目前 UI 用週視圖，這支留著給「只看今天」的場景。
export function getDayGrid({ date = '', resource = '' } = {}) {
  const params = {}
  if (date) params.date = date
  if (resource) params.resource = resource
  return http.get('/booking/admin/day', { params }).then((res) => res.data)
}

// action ∈ confirm | arrive | no_show | cancel | restore
// restore（已取消 → 已預約）後端會重驗不重疊——格子被別人約走會回 422。
export function transitionBooking(id, action) {
  return http.post(`/booking/admin/bookings/${id}/${action}`).then((res) => res.data)
}

// ── 班表與公休 ────────────────────────
export function listRules() {
  return http.get('/booking/admin/rules').then((res) => res.data)
}

export function toggleRule(id) {
  return http.post(`/booking/admin/rules/${id}/toggle`).then((res) => res.data)
}

export function listClosedDates() {
  return http.get('/booking/admin/closed-dates').then((res) => res.data)
}

export function createClosedDate({ date, resource = '', reason = '' }) {
  return http.post('/booking/admin/closed-dates', { date, resource, reason }).then((res) => res.data)
}

export function deleteClosedDate(id) {
  return http.delete(`/booking/admin/closed-dates/${id}`).then((res) => res.data)
}

// 客人那半的公開端點（後台只用它撈「有哪些顧問」當篩選選單）。
export function getSlots({ resource = '' } = {}) {
  const params = {}
  if (resource) params.resource = resource
  return http.get('/booking/slots', { params }).then((res) => res.data)
}
