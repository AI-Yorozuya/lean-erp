import { price } from '@/lib/quote'

export const CAI_DEFAULT = 90000
export const PRICING = [
  { value: 'COUNT', label: '數量' },
  { value: 'AREA', label: '才' },
  { value: 'LENGTH', label: '長度' },
  { value: 'WEIGHT', label: '重量' },
]
export const TAX = [
  { value: false, label: '未稅，另加 5%' },
  { value: true, label: '含稅' },
]
export const taxText = (doc) => TAX.find((t) => t.value === doc.tax_included).label
const PER = { COUNT: '', AREA: '才', LENGTH: '公尺', WEIGHT: '公斤' }
export const pricingLabel = (pricing) => PRICING.find((p) => p.value === pricing)?.label ?? ''
export const perUnit = (pricing) => PER[pricing] ?? ''
export const perText = (pricing) => (PER[pricing] ? `/${PER[pricing]}` : '')
export const rateLabel = (pricing) => (PER[pricing] ? '計價' : '單價')

export function toWhole(text, max) {
  const t = String(text).trim()
  return /^\d{1,9}$/.test(t) && Number(t) > 0 && Number(t) <= max ? Number(t) : null
}
export function toScaled(text, digits, max) {
  const m = /^(\d{1,8})(?:\.(\d+))?$/.exec(String(text).trim())
  if (!m || (m[2] || '').length > digits) return null
  const n = Number(m[1]) * 10 ** digits + Number((m[2] || '').padEnd(digits, '0'))
  return n > 0 && n <= max ? n : null
}
export const fromScaled = (n, digits) => (n ? String(n / 10 ** digits) : '')

const rounded = (value, unit) => Number((value + BigInt(unit) / 2n) / BigInt(unit))
const times = (...ns) => ns.reduce((a, b) => a * BigInt(b), 1n)

export function lineOf(item, caiMm2) {
  if (item.unit_price_cents === null || item.quantity_hundredths === null) return null
  const line = { cai_hundredths: 0, piece_cents: item.unit_price_cents }
  if (item.pricing === 'AREA') {
    if (!item.width_mm || !item.height_mm) return null
    line.cai_hundredths = Math.max(rounded(times(item.width_mm, item.height_mm, 100), caiMm2), item.min_cai_hundredths || 0)
    line.piece_cents = rounded(times(line.cai_hundredths, item.unit_price_cents), 100)
  } else if (item.pricing === 'LENGTH') {
    if (!item.length_mm) return null
    line.piece_cents = rounded(times(item.length_mm, item.unit_price_cents), 1000)
  } else if (item.pricing === 'WEIGHT') {
    if (!item.weight_grams) return null
    line.piece_cents = rounded(times(item.weight_grams, item.unit_price_cents), 1000)
  }
  line.amount = rounded(times(line.piece_cents, item.quantity_hundredths), 10000)
  return line
}

export function sizeText(item) {
  if (item.pricing === 'AREA') return `${item.width_mm} × ${item.height_mm}`
  if (item.pricing === 'LENGTH') return String(item.length_mm)
  return ''
}
export function measureText(item, line) {
  if (!line) return ''
  if (item.pricing === 'AREA') return `${line.cai_hundredths / 100} 才`
  if (item.pricing === 'LENGTH') return `${item.length_mm / 1000} 公尺`
  if (item.pricing === 'WEIGHT') return `${item.weight_grams / 1000} 公斤`
  return ''
}
export function pieceText(item, line) {
  const low = item.pricing === 'AREA' && line.cai_hundredths === item.min_cai_hundredths ? '（最低才數）' : ''
  return `一${item.unit || '件'} ${measureText(item, line)}${low} × ${price(item.unit_price_cents)} = ${price(line.piece_cents)} 元`
}
