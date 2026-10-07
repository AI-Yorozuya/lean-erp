// 金額、日期一律交給 Intl，不自己拼字串。
const moneyFmt = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
export const money = (n) => (n === null || n === undefined ? '' : '$' + moneyFmt.format(n))
export const num = (n) => (n === null || n === undefined ? '' : moneyFmt.format(n))

// 2026-10-06 → 2026/10/06；帶時間的 → 2026/10/06 14:05
export const day = (s) => (s ? s.slice(0, 10).replaceAll('-', '/') : '')
export const dayTime = (s) => (s ? `${day(s)} ${s.slice(11, 16)}` : '')
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
