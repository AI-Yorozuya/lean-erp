import { test, expect } from './base.js'

const SALES = { username: 'xiaomei', password: 'xiaomei1234' }
const BOSS = { username: 'boss', password: 'boss1234' }

async function login(page, { username, password }) {
  await page.goto('/login')
  await page.getByLabel('帳號').fill(username)
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

test('流程｜照才、長度、重量算錢', async ({ page, browser }) => {
  const total = page.getByTestId('total')
  const paper = page.getByRole('article', { name: '報價單列印' })
  const field = (i, name) => page.getByLabel(`第 ${i} 項${name}`, { exact: true })
  const choose = async (label, option) => {
    await label.click()
    await page.getByRole('option', { name: option, exact: true }).click()
  }
  const pick = async (i, name) => {
    await field(i, '品名').fill(name)
    await page.getByRole('option', { name }).click()
  }
  const newQuote = async () => {
    await page.goto('/quotes/new')
    await page.getByLabel('客戶').click()
    await page.getByRole('button', { name: '範例機械有限公司' }).click()
  }

  await test.step('業務新增品項「測試烤漆玻璃」，分類玻璃、計價方式選「才」、最低 1 才、每才 200 → 列表看得到；選分類「玻璃」只剩玻璃', async () => {
    await page.addInitScript(() => { globalThis.print = () => {} })
    await login(page, SALES)
    await page.getByRole('link', { name: '品項' }).click()
    await page.getByRole('button', { name: '新增品項' }).click()
    const dlg = page.getByRole('dialog', { name: '新增品項' })
    await dlg.getByLabel('品名').fill('測試烤漆玻璃')
    await dlg.getByLabel('分類').fill('玻璃')
    await expect(dlg.getByLabel('最低才數')).toHaveCount(0)
    await choose(dlg.getByLabel('計價方式'), '才')
    await dlg.getByLabel('最低才數').fill('1')
    await dlg.getByLabel('單價').fill('200')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('row').filter({ hasText: '測試烤漆玻璃' })).toContainText('每才 200')
    await choose(page.getByRole('combobox', { name: '品項分類' }), '玻璃')
    await expect(page.getByRole('row').filter({ hasText: '示範清玻' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: '示範上軌' })).toHaveCount(0)
  })

  await test.step('按「示範清玻」的「複製」 → 分類、計價方式、最低才數、單價、單位都帶好，料號是空的；改名存起來 → 兩個都在，原本的沒變', async () => {
    const source = page.getByRole('row').filter({ hasText: '示範清玻' })
    await source.getByRole('button', { name: '複製' }).click()
    const dlg = page.getByRole('dialog', { name: '複製 示範清玻' })
    await expect(dlg.getByLabel('品名')).toHaveValue('示範清玻')
    await expect(dlg.getByLabel('料號')).toHaveValue('')
    await expect(dlg.getByLabel('規格')).toHaveValue('5mm')
    await expect(dlg.getByLabel('分類')).toHaveValue('玻璃')
    await expect(dlg.getByLabel('計價方式')).toContainText('才')
    await expect(dlg.getByLabel('最低才數')).toHaveValue('1')
    await expect(dlg.getByLabel('單價')).toHaveValue('180')
    await expect(dlg.getByLabel('單位')).toHaveValue('片')
    await dlg.getByLabel('品名').fill('測試茶玻')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('row').filter({ hasText: '測試茶玻' })).toContainText('每才 180')
    await expect(source).toContainText('DEMO-004')
  })

  await test.step('報價單選「示範清玻」，沒填寬高就儲存 → 看到寬、高要填', async () => {
    await newQuote()
    await pick(1, '示範清玻')
    await expect(field(1, '單價')).toHaveValue('180')
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('第 1 項的寬要填公厘，1 到 20000 的整數')).toBeVisible()
    await expect(page.getByText('第 1 項的高要填公厘，1 到 20000 的整數')).toBeVisible()
  })

  await test.step('寬 900、高 2100、2 片 → 一片 21 才、3,780 元，這一項 7,560', async () => {
    await field(1, '寬').fill('900')
    await field(1, '高').fill('2100')
    await field(1, '數量').fill('2')
    await expect(page.getByText('一片 21 才 × 180 = 3,780 元')).toBeVisible()
    await expect(total).toHaveText('$7,938')
  })

  await test.step('加「示範上軌」長 3500、4 支，加「示範角鐵架」一件 2.5 公斤、10 件 → 總計 $11,849', async () => {
    await page.getByRole('button', { name: '新增品項' }).click()
    await pick(2, '示範上軌')
    await field(2, '長').fill('3500')
    await field(2, '數量').fill('4')
    await expect(page.getByText('一支 3.5 公尺 × 150 = 525 元')).toBeVisible()
    await page.getByRole('button', { name: '新增品項' }).click()
    await pick(3, '示範角鐵架')
    await field(3, '重量').fill('2.5')
    await field(3, '數量').fill('10')
    await expect(page.getByText('一件 2.5 公斤 × 65 = 162.50 元')).toBeVisible()
    await expect(total).toHaveText('$11,849')
  })

  await test.step('直接打「臨時小玻璃」，計價方式選「才」，寬 300、高 600、每才 100 → 不用建檔也算得出 2 才；總計 $12,059', async () => {
    await page.getByRole('button', { name: '新增品項' }).click()
    await field(4, '品名').fill('臨時小玻璃')
    await choose(field(4, '計價方式'), '才')
    await field(4, '寬').fill('300')
    await field(4, '高').fill('600')
    await field(4, '單價').fill('100')
    await expect(page.getByText('一個 2 才 × 100 = 200 元')).toBeVisible()
    await expect(total).toHaveText('$12,059')
  })

  await test.step('儲存再列印 → 總計不變；紙上有尺寸、才數、公尺、公斤', async () => {
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await expect(total).toHaveText('$12,059')
    await page.getByRole('button', { name: '列印' }).click()
    await page.emulateMedia({ media: 'print' })
    for (const text of ['900 × 2100 公厘', '21 才', '3500 公厘', '3.5 公尺', '每公斤', '$12,059']) {
      await expect(paper.getByText(text, { exact: true }).first()).toBeVisible()
    }
    await page.emulateMedia({ media: 'screen' })
  })

  await test.step('送出後，同一個客戶再選「示範清玻」 → 看到上次每才 180；計價方式改成「數量」 → 不能帶入', async () => {
    await page.getByRole('button', { name: '送出' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '送出' }).click()
    await expect(page.getByText('狀態：草稿 → 已送出')).toBeVisible()
    await newQuote()
    await pick(1, '示範清玻')
    await field(1, '單價').fill('170')
    await expect(page.getByText('上次報這個客戶 每才 180 元')).toBeVisible()
    await expect(page.getByRole('button', { name: '帶入第 1 項上次報的價' })).toBeVisible()
    await choose(field(1, '計價方式'), '數量')
    await expect(page.getByText('上次報這個客戶 照才算 180 元')).toBeVisible()
    await expect(page.getByRole('button', { name: '帶入第 1 項上次報的價' })).toHaveCount(0)
  })

  await test.step('老闆在「公司資料」把一才改成 30.3 × 30.3 公分 → 新的報價單 900 × 2100 變 20.59 才；剛剛那張總計不變', async () => {
    const boss = await (await browser.newContext()).newPage()
    await login(boss, BOSS)
    await boss.getByRole('link', { name: '公司資料' }).click()
    await boss.getByLabel('一才多大').click()
    await boss.getByRole('option', { name: '30.3 × 30.3 公分' }).click()
    await boss.getByRole('button', { name: '儲存' }).click()
    await expect(boss.getByText('已儲存')).toBeVisible()
    await boss.context().close()
    await newQuote()
    await pick(1, '示範清玻')
    await field(1, '寬').fill('900')
    await field(1, '高').fill('2100')
    await expect(page.getByText('一片 20.59 才 × 180 = 3,706.20 元')).toBeVisible()
    await page.goto('/quotes/1')
    await expect(total).toHaveText('$12,059')
  })
})
