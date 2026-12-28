export const STATUS_VARIANT = { DRAFT: 'outline', SENT: 'secondary', WON: 'default', LOST: 'secondary', CANCELLED: 'destructive' }

export function toCents(text) {
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(text).trim())
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : null
}
export function fromCents(cents) {
  const text = (cents / 100).toFixed(2)
  return text.endsWith('.00') ? text.slice(0, -3) : text
}
export const price = (cents) => (cents / 100).toLocaleString('zh-TW', { minimumFractionDigits: cents % 100 ? 2 : 0 })

export function totalsOf(lines, taxIncluded) {
  const subtotal = lines.reduce((sum, line) => sum + (line?.amount ?? 0), 0)
  const tax = taxIncluded ? 0 : Math.floor((subtotal * 5 + 50) / 100)
  return { subtotal, tax, total: subtotal + tax }
}
