// 寄件匣：系統往外送的 LINE、信，本機和測試環境只記進寄件匣、不真的送（後端 apps/outbox）。
// E2E 走到「客人收到通知」那一步，看寄件匣有沒有那一則：
//   import { outbox } from './outbox.js'
//   const msgs = await outbox(page, { to: 'U123', system: 'ext_line' })   // page 要用老闆或管理員登入
//   expect(msgs.map((m) => m.body)).toContain('你的訂單 A001 寄出了')
// 真的送到 LINE、信箱那一段 E2E 驗不到：上線後自己試一次。
export async function outbox(page, { to = '', system = '' } = {}) {
  const res = await page.request.get('/api/v1/outbox', { params: { to, system } })
  if (!res.ok()) throw new Error(`讀不到寄件匣（${res.status()}）：要用老闆或管理員登入，後端要是本機或測試環境（OUTBOX_ONLY）`)
  return res.json()
}
