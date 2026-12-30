import { itemForm, itemPayload } from '@/lib/docItem'

export const ORDER_VARIANT = { DRAFT: 'warning', WAITING: 'info', PARTIAL: 'warning', DONE: 'success', CANCELLED: 'danger' }
export const PRODUCTION_VARIANT = { NONE: 'neutral', MAKING: 'info', READY: 'success' }
export const PRODUCTION_LABEL = { MAKING: '生產中', READY: '可出貨' }
export const NOTE_VARIANT = { SHIPPED: 'success', CANCELLED: 'danger' }

export const orderItemForm = (i, droppable) => ({ ...itemForm(i), due_date: i.due_date, droppable, quantity: String(i.quantity_hundredths / 100) })
export const orderItemPayload = (i) => ({ ...itemPayload(i), due_date: i.due_date || '' })
