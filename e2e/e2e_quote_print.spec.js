import { test, expect, addItem } from './base.js'

const BOSS = { username: 'boss', password: 'boss1234' }
const SALES = { username: 'xiaomei', password: 'xiaomei1234' }
const STAMP = {
  name: 'stamp.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

async function login(page, { username, password }) {
  await page.goto('/login')
  await page.getByLabel('帳號').fill(username)
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

test('流程｜列印報價單', async ({ page, browser }) => {
  const boss = await (await browser.newContext()).newPage()
  const paper = page.getByRole('article', { name: '報價單列印' })
  const stamp = paper.getByRole('img', { name: '公司章' })
  const openTab = (name) => page.getByRole('tab', { name }).click()
  const detail = page.getByRole('dialog', { name: '編輯內容明細' })
  const openDetail = (text) => page.getByRole('row').filter({ hasText: text }).first().getByRole('button', { name: '查看' }).click()
  const closeDetail = () => detail.getByRole('button', { name: '關閉' }).first().click()
  const printed = () => page.evaluate(() => globalThis.printed)

  async function print() {
    const before = await printed()
    await page.emulateMedia({ media: 'screen' })
    await page.getByRole('button', { name: '列印' }).click()
    await expect.poll(printed).toBe(before + 1)
    await page.emulateMedia({ media: 'print' })
    await expect(paper).toBeVisible()
  }

  await test.step('老闆在「公司資料」放公司章，按「儲存」 → 看到「已儲存」', async () => {
    await login(boss, BOSS)
    await boss.getByRole('link', { name: '公司資料' }).click()
    await boss.getByLabel('公司章').setInputFiles(STAMP)
    await boss.getByRole('button', { name: '儲存' }).click()
    await expect(boss.getByText('已儲存')).toBeVisible()
  })

  await test.step('業務開一張報價單：範例機械有限公司，支架 3 個、單價 12.5，還沒儲存 → 沒有「列印」；儲存後才有', async () => {
    await page.addInitScript(() => {
      globalThis.printed = 0
      globalThis.print = () => { globalThis.printed += 1 }
    })
    await login(page, SALES)
    await page.goto('/quotes/new')
    await page.getByLabel('客戶', { exact: false }).click()
    await page.getByRole('button', { name: '範例機械有限公司' }).click()
    await addItem(page, { 品名: '支架', 數量: '3', 單價: '12.5' })
    await expect(page.getByRole('button', { name: '列印' })).toHaveCount(0)
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('button', { name: '列印' })).toBeVisible()
  })

  await test.step('按「列印」 → 紙上有公司抬頭、客戶、品項、總計 $40、「客戶簽回」和公司章，沒有後台的選單', async () => {
    await print()
    for (const text of ['示範精密有限公司', '範例機械有限公司', '支架', '12.50', '$40', '客戶簽回', '匯款帳號：示範銀行 000-0000-0000']) {
      await expect(paper.getByText(text, { exact: true })).toBeVisible()
    }
    await expect(stamp).toBeVisible()
    await expect(page.getByRole('link', { name: '報價單' })).toBeHidden()
  })

  await test.step('回到畫面 → 異動紀錄沒有「列印」；印過的沒有「刪除」，還是可以作廢', async () => {
    await page.emulateMedia({ media: 'screen' })
    await openTab('異動紀錄')
    await expect(page.getByRole('row').filter({ hasText: '新增報價單' })).toHaveCount(1)
    await expect(page.getByRole('row').filter({ hasText: '列印' })).toHaveCount(0)
    await openTab('報價明細')
    await expect(page.getByRole('button', { name: '刪除' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '作廢' })).toBeVisible()
  })

  await test.step('把單價改成 1,000，不按儲存直接按「列印」 → 紙上是新的單價，總計 $3,150；改動也存好了', async () => {
    await page.getByLabel('第 1 項單價').fill('1000')
    await print()
    await expect(paper.getByText('1,000', { exact: true })).toBeVisible()
    await expect(paper.getByText('$3,150', { exact: true })).toBeVisible()
    await page.emulateMedia({ media: 'screen' })
    await expect(page.getByText('有改動還沒儲存')).toHaveCount(0)
    await openTab('異動紀錄')
    await openDetail('$3,150')
    await expect(detail.getByRole('row').filter({ hasText: '支架' }).getByRole('cell')).toHaveText(['支架', '修改', '單價 12.5 → 1000'])
    await closeDetail()
    await openTab('報價明細')
  })

  await test.step('備註填「不含安裝」「運費另計」兩行，按「列印」 → 紙上有備註；異動紀錄也有', async () => {
    await page.getByLabel('備註').fill('不含安裝\n運費另計')
    await print()
    await expect(paper.getByText('不含安裝 運費另計')).toBeVisible()
    await page.emulateMedia({ media: 'screen' })
    await openTab('異動紀錄')
    await openDetail('備註')
    await expect(detail.getByRole('row').filter({ hasText: '備註' }).getByRole('cell')).toHaveText(['基本資料', '修改', '備註 空白 → 不含安裝 運費另計'])
    await closeDetail()
  })

  await test.step('按「轉訂單」，回到報價單再按「列印」 → 狀態是成交，還是可以印', async () => {
    await page.getByRole('button', { name: '轉訂單' }).click()
    await expect(page.getByRole('heading', { name: /訂單 TSO/ })).toBeVisible()
    await page.getByRole('main').getByRole('link', { name: /Q\d{6}-/ }).click()
    await expect(page.getByText('成交', { exact: true })).toBeVisible()
    await print()
    await expect(stamp).toBeVisible()
  })

  await test.step('老闆改公司名稱、刪除公司章，也改客戶名稱 → 這張再印一次，還是成交當時的名稱和章', async () => {
    await boss.getByLabel('公司名稱').fill('改過名的公司')
    await boss.getByRole('button', { name: '刪除' }).click()
    await boss.getByRole('button', { name: '儲存' }).click()
    await expect(boss.getByRole('button', { name: '儲存' })).toBeDisabled()
    await boss.getByRole('link', { name: '客戶' }).click()
    await expect(boss.getByRole('heading', { name: '客戶列表' })).toBeVisible()
    await boss.getByRole('row').filter({ hasText: '範例機械有限公司' }).getByRole('button', { name: '編輯' }).click()
    await boss.getByLabel('名稱').fill('改過名的客戶')
    await boss.getByRole('button', { name: '儲存' }).click()
    await expect(boss.getByRole('heading', { name: '改過名的客戶' })).toBeVisible()
    await page.reload()
    await print()
    await expect(paper.getByText('示範精密有限公司', { exact: true })).toBeVisible()
    await expect(paper.getByText('範例機械有限公司', { exact: true })).toBeVisible()
    await expect(stamp).toBeVisible()
  })

  await test.step('刪掉訂單草稿，回到報價單作廢這張 → 沒有「列印」', async () => {
    await page.emulateMedia({ media: 'screen' })
    await page.getByRole('main').getByRole('link', { name: /TSO/ }).click()
    await page.getByRole('button', { name: '刪除', exact: true }).click()
    await page.getByRole('dialog', { name: '刪除草稿' }).getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('還沒有訂單')).toBeVisible()
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
    await page.getByRole('row').filter({ hasText: /Q\d{6}-/ }).click()
    await page.getByRole('button', { name: '作廢' }).click()
    const dlg = page.getByRole('dialog', { name: '作廢報價單' })
    await dlg.getByLabel('作廢原因').fill('客戶改圖')
    await dlg.getByRole('button', { name: '作廢' }).click()
    await openTab('異動紀錄')
    await expect(page.getByText('原因：客戶改圖')).toBeVisible()
    await expect(page.getByRole('button', { name: '列印' })).toHaveCount(0)
  })

  await boss.context().close()
})
