const moneyFmt = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
export const money = (n) => (n === null || n === undefined ? '' : '$' + moneyFmt.format(n))
export const num = (n) => (n === null || n === undefined ? '' : moneyFmt.format(n))
export const quantity = (hundredths) => (hundredths / 100).toLocaleString('zh-TW')

export const day = (s) => (s ? s.slice(0, 10).replaceAll('-', '/') : '')
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const localTime = (s) =>
  new Date(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
