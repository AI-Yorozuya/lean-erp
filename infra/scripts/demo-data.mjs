const BASE = `${process.env.DEMO_URL || 'http://localhost:5173'}/api/v1`
if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) throw new Error('示範資料只能灌進本機')

const PEOPLE = [['boss', 'boss1234'], ['xiaomei', 'xiaomei1234'], ['xiaochen', 'xiaochen1234']]
const WORDS = ['範例', '虛構', '假想', '測試', '示範']
const TRADES = ['金屬', '鋁門窗', '玻璃', '機械', '鐵工', '室內設計', '自動化', '五金', '展示架']
const SOURCES = ['展覽', '客戶介紹', '網站', '電話']
const TERMS = ['月結 30 天', '月結 60 天', '現金', '訂金三成，出貨付清']
const SURNAMES = ['林', '陳', '黃', '張', '李', '王', '吳', '劉', '蔡', '楊']
const ITEMS = [
  ['玻璃', 'AREA', '片', 12000, ['強化清玻', '膠合玻璃', '噴砂玻璃', '烤漆玻璃'], ['5mm', '8mm', '10mm']],
  ['鋁料', 'LENGTH', '支', 9000, ['下軌', '立柱', '收邊條', '方管'], ['鋁本色', '黑色陽極', '白色烤漆']],
  ['鐵件', 'WEIGHT', '件', 5500, ['底座', '補強板', '吊架', '固定片'], ['3t', '5t', '8t']],
  ['零件', 'COUNT', '個', 3500, ['把手', '鉸鏈', '滑輪', '門擋'], ['不鏽鋼', '黑色', '重型']],
]

async function signIn([username, password]) {
  const res = await fetch(`${BASE}/staff/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
  if (!res.ok) throw new Error(`${username} 登入失敗：${res.status} ${await res.text()}`)
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) })
    if (!r.ok) throw new Error(`${method} ${path}：${r.status} ${await r.text()}`)
    return r.status === 204 ? null : r.json()
  }
}
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })

const people = []
for (const person of PEOPLE) people.push(await signIn(person))
const [boss] = people
if ((await boss('GET', '/items?status=all&search=DEMO-101')).count) {
  console.log('示範資料已經灌過了')
  process.exit()
}

const customers = []
for (const [t, trade] of TRADES.entries()) {
  for (const [w, word] of WORDS.entries()) {
    const n = customers.length + 101
    customers.push(await boss('POST', '/customers', {
      name: `${word}${trade}有限公司`, phone: `0${(n % 7) + 2}-0000-0${n}`, source: SOURCES[n % 4], payment_terms: TERMS[(t + w) % 4], settlement_day: n % 3 ? 31 : 25, note: '',
      tax_id: `00000${n}`, invoice_title: '', invoice_email: '', address: `示範市範例路 ${n} 號`, ship_address: '',
      contacts: [{ name: `${SURNAMES[n % 10]}${n % 2 ? '小姐' : '先生'}`, title: '採購', phone: '', line_id: '', email: '' }], bank_accounts: [],
    }))
  }
}

const items = []
for (const [category, pricing, unit, base, names, specs] of ITEMS) {
  for (const name of names) {
    for (const [s, spec] of specs.entries()) {
      items.push(await boss('POST', '/items', {
        code: `DEMO-${items.length + 101}`, name: `示範${name}`, spec, category, pricing, unit,
        unit_price_cents: base * (s + 2), min_cai_hundredths: pricing === 'AREA' ? 100 : 0,
      }))
    }
  }
}

const QUOTES = 50
const stations = (await people[0]('GET', '/work-stations')).map((s) => s.id)
let orders = 0
let deliveries = 0
for (let q = 0; q < QUOTES; q++) {
  const api = people[q % people.length]
  const customer = customers[(q * 7) % customers.length]
  const ago = QUOTES - q
  const { id } = await api('POST', '/quotes', {
    customer_id: customer.id, quote_date: day(ago), valid_until: day(ago - 30), delivery: '下單後 14 天', payment_terms: customer.payment_terms, note: '', tax_included: false,
    items: Array.from({ length: (q % 4) + 1 }, (_, i) => {
      const item = items[(q * 5 + i * 13) % items.length]
      return {
        name: item.name, spec: item.spec, pricing: item.pricing, unit: item.unit, unit_price_cents: item.unit_price_cents, min_cai_hundredths: item.min_cai_hundredths, item_id: item.id,
        width_mm: item.pricing === 'AREA' ? 600 + (q % 5) * 150 : 0, height_mm: item.pricing === 'AREA' ? 1800 : 0,
        length_mm: item.pricing === 'LENGTH' ? 2400 : 0, weight_grams: item.pricing === 'WEIGHT' ? 3500 : 0,
        quantity_hundredths: ((q + i) % 9 + 1) * 100,
      }
    }),
  })
  if (q % 6 === 5) await api('POST', `/quotes/${id}/cancel`, { reason: '客戶改圖' })
  if (q % 6 !== 2 && q % 6 !== 3) continue
  const order = await api('POST', '/sales-orders/from-quote', { quote_id: id, again: false })
  const { customer_id, order_date, ship_address, payment_terms, tax_included } = order
  await api('PUT', `/sales-orders/${order.id}`, {
    customer_id, customer_po: `PO-${q + 101}`, order_date, ship_address, payment_terms, tax_included,
    work_station_ids: stations.filter((_, n) => n === stations.length - 1 || (n + q) % 3 === 0),
    items: order.items.map(({ cai_hundredths, piece_cents, amount, sales_order_item_id, shipped_hundredths, ...item }) => ({ ...item, due_date: day(q % 12 === 3 ? -14 : 3) })),
  })
  orders++
  if (q >= 40) continue
  await api('POST', `/sales-orders/${order.id}/confirm`)
  if (q % 12 === 2) {
    await api('POST', '/delivery-notes/ship-all', { sales_order_id: order.id, ship_date: day(ago - 10) })
    deliveries++
  } else if (q % 12 === 3) {
    const blank = await api('GET', `/delivery-notes/blank?sales_order_id=${order.id}`)
    const { $schema, ...note } = blank
    await api('POST', '/delivery-notes', { ...note, sales_order_id: order.id, ship_date: day(ago - 7), items: note.items.slice(0, 1) })
    deliveries++
  }
}
console.log(`灌好了：客戶 ${customers.length} 家、品項 ${items.length} 個、報價單 ${QUOTES} 張、訂單 ${orders} 張、銷貨單 ${deliveries} 張`)
