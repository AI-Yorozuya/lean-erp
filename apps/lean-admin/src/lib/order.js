import { itemForm, itemPayload } from '@/lib/docItem'

export const ORDER_VARIANT = { DRAFT: 'warning', CONFIRMED: 'info', CANCELLED: 'danger' }

export const orderItemForm = (i) => ({ ...itemForm(i), due_date: i.due_date })
export const orderItemPayload = (i) => ({ ...itemPayload(i), due_date: i.due_date || '' })
