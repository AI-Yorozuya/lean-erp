const END_OF_MONTH = 31
export const SETTLEMENT = [
  { value: END_OF_MONTH, label: '月底' },
  ...Array.from({ length: 30 }, (_, i) => ({ value: i + 1, label: `每月 ${i + 1} 日` })),
]
export const PAYMENT_FROM = [
  { value: 'SETTLEMENT', label: '結帳日起算' },
  { value: 'SHIP', label: '出貨日起算' },
]
export const blankContact = () => ({ name: '', title: '', phone: '', line_id: '', email: '' })
export const blankAccount = () => ({ bank: '', branch: '', account: '', note: '' })
export const blankCustomer = () => ({
  name: '', phone: '', source: '', payment_terms: '', settlement_day: END_OF_MONTH, payment_from: 'SETTLEMENT', payment_days: 30, note: '',
  tax_id: '', invoice_title: '', invoice_email: '', address: '', ship_address: '', contacts: [], bank_accounts: [],
})

const trimmed = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
const filled = (row) => Object.values(row).some(Boolean)
export function customerPayload(form) {
  const only = Object.fromEntries(Object.keys(blankCustomer()).map((k) => [k, form[k]]))
  return {
    ...trimmed(only),
    payment_days: Number(form.payment_days),
    contacts: form.contacts.map(trimmed).filter(filled),
    bank_accounts: form.bank_accounts.map(trimmed).filter(filled),
  }
}

const badEmail = (text) => text && !/^[^@\s]+@[^@\s]+$/.test(text)
export function customerErrors(form) {
  const payload = trimmed(form)
  const e = {}
  if (!payload.name) e.name = '名稱要填'
  if (payload.tax_id && !/^\d{8}$/.test(payload.tax_id)) e.tax_id = '統編是 8 個數字'
  if (badEmail(payload.invoice_email)) e.invoice_email = '這個 email 不對'
  if (!/^\d{1,3}$/.test(String(payload.payment_days)) || Number(payload.payment_days) > 365) e.payment_days = '付款天數是 0 到 365 的整數'
  form.contacts.map(trimmed).forEach((c, i) => {
    if (!filled(c)) return
    if (!c.name) e[`contact-${i}`] = `第 ${i + 1} 位聯絡人的姓名要填`
    else if (badEmail(c.email)) e[`contact-${i}`] = `第 ${i + 1} 位聯絡人的 email 不對`
  })
  form.bank_accounts.map(trimmed).forEach((a, i) => {
    if (filled(a) && !a.account) e[`account-${i}`] = `第 ${i + 1} 個銀行帳號要填帳號`
  })
  return e
}
