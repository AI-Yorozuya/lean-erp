import axios from 'axios'
import router from '@/router'
import { useConnection } from '@/composables/useConnection'

const HEALTH = '/health/ready'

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
    if (err.config?.url !== HEALTH && err.code !== 'ERR_CANCELED' && !(err.response?.status < 500)) useConnection().check()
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
  return http.get(HEALTH, { timeout: 5000 }).then((res) => res.data)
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

export function listCustomers(params) {
  return http.get('/customers', { params }).then((res) => res.data)
}
export function getCustomer(id) {
  return http.get(`/customers/${id}`).then((res) => res.data)
}
export function deactivateCustomer(id) {
  return http.post(`/customers/${id}/deactivate`).then((res) => res.data)
}
export function activateCustomer(id) {
  return http.post(`/customers/${id}/activate`).then((res) => res.data)
}
export function createCustomer(payload) {
  return http.post('/customers', payload).then((res) => res.data)
}
export function updateCustomer(id, payload) {
  return http.put(`/customers/${id}`, payload).then((res) => res.data)
}

export function listItems(params) {
  return http.get('/items', { params }).then((res) => res.data)
}
export function listItemCategories() {
  return http.get('/items/categories').then((r) => r.data)
}
export function createItem(payload) {
  return http.post('/items', payload).then((res) => res.data)
}
export function updateItem(id, payload) {
  return http.put(`/items/${id}`, payload).then((res) => res.data)
}
export function deactivateItem(id) {
  return http.post(`/items/${id}/deactivate`).then((res) => res.data)
}
export function activateItem(id) {
  return http.post(`/items/${id}/activate`).then((res) => res.data)
}

export function listLastPrices(params) {
  return http.get('/quotes/last-prices', { params }).then((res) => res.data)
}
export function getQuoteSettings() {
  return http.get('/quotes/settings').then((r) => r.data)
}
export function listQuotes(params) {
  return http.get('/quotes', { params }).then((res) => res.data)
}
export function getQuote(id) {
  return http.get(`/quotes/${id}`).then((res) => res.data)
}
export function createQuote(payload) {
  return http.post('/quotes', payload).then((res) => res.data)
}
export function updateQuote(id, payload) {
  return http.put(`/quotes/${id}`, payload).then((res) => res.data)
}
export function deleteQuote(id) {
  return http.delete(`/quotes/${id}`)
}
export function cancelQuote(id, reason) {
  return http.post(`/quotes/${id}/cancel`, { reason }).then((res) => res.data)
}
export function printQuote(id) {
  return http.post(`/quotes/${id}/print`).then((res) => res.data)
}
export function compareQuote(id, [a, b]) {
  return http.get(`/quotes/${id}/compare`, { params: { a, b } }).then((res) => res.data)
}
export function listQuoteHistory(id) {
  return http.get(`/quotes/${id}/history`).then((res) => res.data)
}

export function listSalesOrders(params) {
  return http.get('/sales-orders', { params }).then((res) => res.data)
}
export function getSalesOrder(id) {
  return http.get(`/sales-orders/${id}`).then((res) => res.data)
}
export function createSalesOrder(payload) {
  return http.post('/sales-orders', payload).then((res) => res.data)
}
export function createSalesOrderFromQuote(quote_id, again) {
  return http.post('/sales-orders/from-quote', { quote_id, again }).then((res) => res.data)
}
export function updateSalesOrder(id, payload) {
  return http.put(`/sales-orders/${id}`, payload).then((res) => res.data)
}
export function deleteSalesOrder(id) {
  return http.delete(`/sales-orders/${id}`)
}
export function confirmSalesOrder(id) {
  return http.post(`/sales-orders/${id}/confirm`).then((res) => res.data)
}
export function adjustSalesOrder(id, body) {
  return http.post(`/sales-orders/${id}/adjust`, body).then((res) => res.data)
}
export function cancelSalesOrder(id, reason) {
  return http.post(`/sales-orders/${id}/cancel`, { reason }).then((res) => res.data)
}
export function compareSalesOrder(id, [a, b]) {
  return http.get(`/sales-orders/${id}/compare`, { params: { a, b } }).then((res) => res.data)
}
export function listSalesOrderHistory(id) {
  return http.get(`/sales-orders/${id}/history`).then((res) => res.data)
}

export function listReceivables(params) {
  return http.get('/receivables', { params }).then((res) => res.data)
}
export function getReceivable(customerId) {
  return http.get(`/receivables/${customerId}`).then((res) => res.data)
}
export function getStatement(customerId, month) {
  return http.get(`/receivables/${customerId}/statement`, { params: { month } }).then((res) => res.data)
}
export function listStatements(month) {
  return http.get('/statements', { params: { month } }).then((res) => res.data.results)
}
export function getClosings() {
  return http.get('/closings').then((res) => res.data)
}
export function closeMonth(month) {
  return http.post('/closings', { month }).then((res) => res.data)
}
export function reopenMonth(month, reason) {
  return http.post('/closings/reopen', { month, reason }).then((res) => res.data)
}
export function listReceipts(params) {
  return http.get('/receipts', { params }).then((res) => res.data)
}
export function getReceipt(id) {
  return http.get(`/receipts/${id}`).then((res) => res.data)
}
export function createReceipt(payload) {
  return http.post('/receipts', payload).then((res) => res.data)
}
export function cashReceipt(id, cashed_date) {
  return http.post(`/receipts/${id}/cash`, { cashed_date }).then((res) => res.data)
}
export function cancelReceipt(id, reason) {
  return http.post(`/receipts/${id}/cancel`, { reason }).then((res) => res.data)
}

export function listDeliveryNotes(params) {
  return http.get('/delivery-notes', { params }).then((res) => res.data)
}
export function getBlankDeliveryNote(sales_order_id) {
  return http.get('/delivery-notes/blank', { params: { sales_order_id } }).then((res) => res.data)
}
export function getDeliveryNote(id) {
  return http.get(`/delivery-notes/${id}`).then((res) => res.data)
}
export function createDeliveryNote(payload) {
  return http.post('/delivery-notes', payload).then((res) => res.data)
}
export function shipAll(sales_order_id, ship_date) {
  return http.post('/delivery-notes/ship-all', { sales_order_id, ship_date }).then((res) => res.data)
}
export function updateDeliveryNote(id, payload) {
  return http.put(`/delivery-notes/${id}`, payload).then((res) => res.data)
}
export function cancelDeliveryNote(id, reason) {
  return http.post(`/delivery-notes/${id}/cancel`, { reason }).then((res) => res.data)
}
export function getDeliveryPaper(id) {
  return http.get(`/delivery-notes/${id}/paper`).then((res) => res.data)
}
export function compareDeliveryNote(id, [a, b]) {
  return http.get(`/delivery-notes/${id}/compare`, { params: { a, b } }).then((res) => res.data)
}
export function listDeliveryNoteHistory(id) {
  return http.get(`/delivery-notes/${id}/history`).then((res) => res.data)
}

export function listWorkStations(status) {
  return http.get('/work-stations', { params: { status } }).then((res) => res.data)
}
export function createWorkStation(name) {
  return http.post('/work-stations', { name }).then((res) => res.data)
}
export function renameWorkStation(id, name) {
  return http.put(`/work-stations/${id}`, { name }).then((res) => res.data)
}
export function sortWorkStations(ids) {
  return http.put('/work-stations/order', { ids }).then((res) => res.data)
}
export function deactivateWorkStation(id) {
  return http.post(`/work-stations/${id}/deactivate`).then((res) => res.data)
}
export function activateWorkStation(id) {
  return http.post(`/work-stations/${id}/activate`).then((res) => res.data)
}
export function listProduction(params) {
  return http.get('/production-orders', { params }).then((res) => res.data)
}
export function getProduction(orderId) {
  return http.get(`/production-orders/${orderId}`).then((res) => res.data)
}
export function listLastStations(customer_id) {
  return http.get('/work-stations/last', { params: { customer_id } }).then((res) => res.data)
}
export function startProduction(orderId) {
  return http.post(`/production-orders/${orderId}/start`).then((res) => res.data)
}
export function finishStation(orderId, stationId) {
  return http.post(`/production-orders/${orderId}/stations/${stationId}/finish`).then((res) => res.data)
}
export function undoStation(orderId, stationId) {
  return http.post(`/production-orders/${orderId}/stations/${stationId}/undo`).then((res) => res.data)
}

export function getCompanyProfile() {
  return http.get('/company-profile').then((res) => res.data)
}
export function saveCompanyProfile(payload) {
  return http.put('/company-profile', payload).then((res) => res.data)
}

export default http
