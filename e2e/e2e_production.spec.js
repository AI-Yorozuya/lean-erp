import { test, expect, addItem } from './base.js'

const login = async (page, username) => {
  await page.goto('/login')
  await page.getByLabel('帳號').fill(username)
  await page.getByLabel('密碼').fill(`${username}1234`)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).not.toHaveURL(/login/)
}

test('流程｜生產', async ({ page, browser }) => {
  const main = page.getByRole('main')
  const row = (text) => page.getByRole('row').filter({ hasText: text })
  const steps = (within = page) => within.getByRole('list', { name: '站別', exact: true }).getByRole('listitem')
  let orderNumber = ''
  let productionUrl = ''

  const station = (name) => main.getByRole('group', { name: '生產站別' }).getByLabel(name, { exact: true })
  const newOrder = async () => {
    await page.getByRole('link', { name: '訂單', exact: true }).click()
    await page.getByRole('button', { name: '新增訂單' }).click()
    await page.getByLabel('客戶', { exact: true }).click()
    await page.getByRole('dialog', { name: '選擇客戶' }).getByRole('button', { name: '假想設備行' }).click()
    await addItem(page, { 品名: '支架', 數量: '100', 單價: '120' })
    await addItem(page, { 品名: '底板', 數量: '2', 單價: '500' })
    await expect(station('雷射')).toBeVisible()
  }
  const confirmOrder = async () => {
    await page.getByRole('button', { name: '儲存' }).click()
    await page.getByRole('button', { name: '確認', exact: true }).click()
    await page.getByRole('dialog', { name: '確認訂單' }).getByRole('button', { name: '確認' }).click()
    await expect(main.getByText('未出貨', { exact: true })).toBeVisible()
    orderNumber = (await page.getByRole('heading', { name: /訂單 SO/ }).textContent()).replace('訂單', '').trim()
  }

  await test.step('老闆登入，到「站別」新增「攻牙」，往前移一格，再停用「烤漆」 → 攻牙在包裝前面，烤漆是停用', async () => {
    await login(page, 'boss')
    await page.getByRole('button', { name: '生產', exact: true }).click()
    await page.getByRole('link', { name: '站別' }).click()
    await page.getByRole('button', { name: '新增站別' }).click()
    const dlg = page.getByRole('dialog', { name: '新增站別' })
    await dlg.getByLabel('名稱').fill('攻牙')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(row('攻牙')).toContainText('6')
    await row('攻牙').getByRole('button', { name: '往前移' }).click()
    await expect(row('攻牙')).toContainText('5')
    await expect(row('包裝')).toContainText('6')
    await row('烤漆').getByRole('button', { name: '停用' }).click()
    await page.getByRole('dialog', { name: '停用站別' }).getByRole('button', { name: '停用' }).click()
    await expect(row('烤漆')).toContainText('停用')
  })

  await test.step('開一張訂單，支架 100 個、底板 2 個，不勾站別就確認 → 「生產」頁籤說還沒選站別，沒有「開始生產」', async () => {
    await newOrder()
    await expect(station('烤漆')).toHaveCount(0)
    await confirmOrder()
    await page.getByRole('tab', { name: '生產' }).click()
    await expect(main.getByText('還沒選站別')).toBeVisible()
    await expect(page.getByRole('button', { name: '開始生產' })).toHaveCount(0)
  })

  await test.step('按「選站別」回到訂單明細，勾雷射和包裝，整張訂單只勾一排 → 沒儲存不能開始；儲存後按「開始生產」 → 訂單是生產中', async () => {
    await page.getByRole('button', { name: '選站別' }).click()
    await station('雷射').check()
    await station('包裝').check()
    await page.getByRole('tab', { name: '生產' }).click()
    await expect(main.getByText('還沒選站別')).toBeVisible()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(steps()).toHaveText(['雷射', '包裝'])
    await page.getByRole('button', { name: '開始生產' }).click()
    await expect(main.getByText('生產中', { exact: true })).toBeVisible()
    await expect(page.getByRole('list', { name: '生產品項' }).getByRole('listitem')).toHaveCount(2)
  })

  await test.step('按「列印」 → 生產單上有單號、品名、站別和 QR 碼，沒有單價和金額', async () => {
    await page.evaluate('window.print = () => {}')
    await page.getByRole('button', { name: '列印' }).click()
    const paper = page.getByLabel('生產單列印')
    for (const text of ['生產單', orderNumber, '假想設備行', '支架', '底板', '雷射 → 包裝']) await expect(paper).toContainText(text)
    await expect(paper.locator('svg path')).toHaveAttribute('d', /^M/)
    for (const text of ['單價', '金額', '12,000', '$']) await expect(paper).not.toContainText(text)
    await page.keyboard.press('Escape')
    await expect(paper).toHaveCount(0)
  })

  await test.step('還沒做完就按「部分出貨」、「全部出貨」 → 都會提醒還有站沒做完，但不擋', async () => {
    await page.getByRole('button', { name: '部分出貨' }).click()
    const ask = page.getByRole('dialog', { name: '部分出貨' })
    await expect(ask).toContainText('還有站沒做完')
    await ask.getByRole('button', { name: '取消' }).click()
    await page.getByRole('button', { name: '全部出貨' }).click()
    const all = page.getByRole('dialog', { name: '全部出貨' })
    await expect(all).toContainText('還有站沒做完')
    await all.getByRole('button', { name: '取消' }).click()
  })

  await test.step('師傅用手機登入 → 直接到生產進度，選單沒有訂單和客戶，畫面沒有金額，不用左右滑', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-TW' })
    const m = await phone.newPage()
    await login(m, 'aming')
    await expect(m.getByRole('heading', { name: '生產進度' })).toBeVisible()
    await expect(m.getByRole('link', { name: '訂單' })).toHaveCount(0)
    await expect(m.getByRole('link', { name: '客戶' })).toHaveCount(0)
    await m.getByRole('listitem').filter({ hasText: orderNumber }).click()
    await expect(m.getByRole('heading', { name: `生產 ${orderNumber}` })).toBeVisible()
    productionUrl = m.url()
    await expect(m.getByRole('main')).not.toContainText('$')
    expect(await m.locator('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

    const laser = steps(m).filter({ hasText: '雷射' })
    await laser.getByRole('button', { name: '完成' }).click()
    await expect(laser.getByRole('button', { name: '完成' })).toHaveCount(0)
    await expect(laser).toContainText('阿明')
    await m.goto('/orders')
    await expect(m.getByRole('heading', { name: '生產進度' })).toBeVisible()
    await phone.close()
  })

  await test.step('老闆打開同一頁 → 看得到雷射是阿明做完的；按「退回」 → 變回還沒做；再把兩站都按完成 → 可出貨', async () => {
    await page.goto(productionUrl)
    const laser = steps().filter({ hasText: '雷射' })
    await expect(laser).toContainText('阿明')
    await laser.getByRole('button', { name: '退回' }).click()
    await page.getByRole('dialog', { name: '退回' }).getByRole('button', { name: '退回' }).click()
    await expect(laser).not.toContainText('阿明')
    await laser.getByRole('button', { name: '完成' }).click()
    await steps().filter({ hasText: '包裝' }).getByRole('button', { name: '完成' }).click()
    await expect(main.getByText('可出貨', { exact: true })).toBeVisible()
  })

  await test.step('回到「生產進度」 → 這張是可出貨，雷射那格是完成；訂單列表也看得到可出貨', async () => {
    await page.getByRole('button', { name: '生產', exact: true }).click()
    await page.getByRole('link', { name: '生產進度' }).click()
    await expect(page.getByRole('heading', { name: '生產進度' })).toBeVisible()
    await expect(row(orderNumber)).toContainText('可出貨')
    await expect(row(orderNumber).getByRole('button', { name: '雷射 完成' })).toBeVisible()
    await page.getByRole('button', { name: '銷售', exact: true }).click()
    await page.getByRole('link', { name: '訂單', exact: true }).click()
    await expect(page.getByRole('heading', { name: '訂單列表' })).toBeVisible()
    await expect(row(orderNumber)).toContainText('可出貨')
  })

  await test.step('同一個客戶再開一張訂單 → 自動勾好上一張的雷射和包裝；確認 → 站別還在，生產進度上看得到要經過哪幾站，但還不能按', async () => {
    await newOrder()
    await expect(station('雷射')).toBeChecked()
    await expect(station('包裝')).toBeChecked()
    await expect(station('折彎')).not.toBeChecked()
    await confirmOrder()
    await expect(station('雷射')).toBeChecked()
    await page.getByRole('button', { name: '生產', exact: true }).click()
    await page.getByRole('link', { name: '生產進度' }).click()
    await expect(row(orderNumber)).toContainText('未開始')
    await expect(row(orderNumber).getByRole('button', { name: `${orderNumber} 雷射 未開始` })).toBeDisabled()
  })

  await test.step('點進去按「改站別」回到訂單，在「生產」頁籤按「開始生產」 → 生產中', async () => {
    await row(orderNumber).getByText(orderNumber).click()
    await page.getByRole('button', { name: '改站別' }).click()
    await page.getByRole('tab', { name: '生產' }).click()
    await page.getByRole('button', { name: '開始生產' }).click()
    await expect(main.getByText('生產中', { exact: true })).toBeVisible()
  })

  await test.step('到「生產進度」 → 上面寫雷射還有 1 張；按這張的雷射格子再按「完成」 → 這張的雷射做完，雷射剩 0 張；再按一次可以退回', async () => {
    const laser = page.getByRole('list', { name: '每一站還沒做完的訂單' }).getByRole('button', { name: '雷射' })
    const cell = row(orderNumber).getByRole('button', { name: `${orderNumber} 雷射` })
    await page.getByRole('button', { name: '生產', exact: true }).click()
    await page.getByRole('link', { name: '生產進度' }).click()
    await expect(page.getByRole('heading', { name: '生產進度' })).toBeVisible()
    const today = page.getByRole('region', { name: '今日進度' })
    await expect(today).toContainText('完成率 50 %')
    await expect(today.getByText('今日完成').locator('..')).toContainText('1')
    await expect(today.getByText('生產中').locator('..')).toContainText('1')
    await expect(laser).toHaveAccessibleName('雷射 剩 1 張')
    await expect(cell).toHaveAccessibleName(`${orderNumber} 雷射 未完成`)
    await cell.click()
    await page.getByRole('dialog', { name: '站別完成' }).getByRole('button', { name: '完成' }).click()
    await expect(row(orderNumber).getByRole('button', { name: '雷射 完成' })).toBeVisible()
    await expect(laser).toHaveAccessibleName('雷射 剩 0 張')
    await cell.click()
    await page.getByRole('dialog', { name: '站別退回' }).getByRole('button', { name: '退回' }).click()
    await expect(cell).toHaveAccessibleName(`${orderNumber} 雷射 未完成`)
  })

  await test.step('按上面的「包裝」 → 只剩還沒包裝的這一張；再按一次 → 兩張都回來', async () => {
    const pack = page.getByRole('list', { name: '每一站還沒做完的訂單' }).getByRole('button', { name: '包裝' })
    await pack.click()
    await expect(row(/SO\d{6}-/)).toHaveCount(1)
    await expect(row(orderNumber)).toHaveCount(1)
    await pack.click()
    await expect(row(/SO\d{6}-/)).toHaveCount(2)
  })
})
