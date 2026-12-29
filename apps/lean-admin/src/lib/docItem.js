import { fromScaled, rateLabel, toScaled, toWhole } from '@/lib/pricing'
import { fromCents, toCents } from '@/lib/quote'

export const blankItem = () => ({ name: '', spec: '', pricing: 'COUNT', width: '', height: '', length: '', weight: '', min_cai_hundredths: 0, quantity: '1', unit: '個', unit_price: '', item_id: 0 })

export const itemForm = (i) => ({
  name: i.name,
  spec: i.spec,
  pricing: i.pricing,
  width: fromScaled(i.width_mm, 0),
  height: fromScaled(i.height_mm, 0),
  length: fromScaled(i.length_mm, 0),
  weight: fromScaled(i.weight_grams, 3),
  min_cai_hundredths: i.min_cai_hundredths,
  quantity: fromScaled(i.quantity_hundredths, 2),
  unit: i.unit,
  unit_price: fromCents(i.unit_price_cents),
  item_id: i.item_id,
})

export const isZero = (text) => /^0+(\.0{1,2})?$/.test(String(text).trim())

export const itemPayload = (i) => ({
  name: i.name.trim(),
  spec: i.spec.trim(),
  pricing: i.pricing,
  width_mm: i.pricing === 'AREA' ? toWhole(i.width, 20_000) : 0,
  height_mm: i.pricing === 'AREA' ? toWhole(i.height, 20_000) : 0,
  length_mm: i.pricing === 'LENGTH' ? toWhole(i.length, 100_000) : 0,
  weight_grams: i.pricing === 'WEIGHT' ? toScaled(i.weight, 3, 100_000_000) : 0,
  min_cai_hundredths: i.pricing === 'AREA' ? i.min_cai_hundredths : 0,
  quantity_hundredths: i.droppable && isZero(i.quantity) ? 0 : toScaled(i.quantity, 2, 100_000_000),
  unit: i.unit.trim(),
  unit_price_cents: toCents(i.unit_price),
  item_id: i.item_id,
})

export function itemErrors(p) {
  const e = {}
  if (!p.name) e.name = '品名要填'
  if (p.width_mm === null) e.width = '寬要填 1 到 20000 的整數'
  if (p.height_mm === null) e.height = '高要填 1 到 20000 的整數'
  if (p.length_mm === null) e.length = '長要填 1 到 100000 的整數'
  if (p.weight_grams === null) e.weight = '重量要大於 0，最多三位小數'
  if (p.quantity_hundredths === null) e.quantity = '數量要大於 0，最多兩位小數'
  if (p.unit_price_cents === null) e.unit_price = `${rateLabel(p.pricing)}要是數字，最多兩位小數`
  return e
}
export const hasItemErrors = (payloads) => payloads.some((p) => Object.keys(itemErrors(p)).length > 0)
