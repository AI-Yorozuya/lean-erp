export async function outbox(page, { to = '', system = '' } = {}) {
  const res = await page.request.get('/api/v1/outbox', { params: { to, system } })
  if (!res.ok()) throw new Error(`讀不到寄件匣（${res.status()}）：要用老闆或管理員登入，後端要是本機或測試環境（OUTBOX_ONLY）`)
  return res.json()
}
