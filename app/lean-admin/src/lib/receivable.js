import { useSession } from '@/session'

export const RECEIPT_VARIANT = { 已收: 'success', 未兌現: 'warning', 作廢: 'danger' }
export const METHODS = [
  { value: 'TRANSFER', label: '匯款' },
  { value: 'CASH', label: '現金' },
  { value: 'CHECK', label: '支票' },
]
export const SHORT_REASONS = [
  { value: 'FEE', label: '匯費' },
  { value: 'ROUNDING', label: '尾差' },
  { value: 'BAD_DEBT', label: '呆帳' },
]
const BOOKKEEPERS = ['ADMIN', 'BOSS', 'ACCOUNTANT']
const BOSSES = ['ADMIN', 'BOSS']
export const canBook = () => BOOKKEEPERS.includes(useSession().user.value?.role)
export const isBoss = () => BOSSES.includes(useSession().user.value?.role)
export const todayText = () => {
  const now = new Date()
  return `${now.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' })}｜${now.toLocaleDateString('zh-TW', { weekday: 'long' })}`
}
export const monthText = (month) => (month ? `${month.slice(0, 4)} 年 ${Number(month.slice(5, 7))} 月` : '')
