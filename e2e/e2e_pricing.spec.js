import { test, expect, addItem } from './base.js'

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
  const choose = async (label, option) => {
    await label.click()
    await page.getByRole('option', { name: option, exact: true }).click()
  }
  const itemDlg = page.getByRole('dialog', { name: '新增品項' })
  const newQuote = async () => {
    await page.goto('/quotes/new')
    await page.getByLabel('客戶').click()
    await page.getByRole('button', { name: '範例機械有限公司' }).click()
  }

  await test.step('業務新增品項「測試烤漆玻璃」，分類玻璃、計價方式選「才」、最低 1 才、計價 200 → 列表看得到；選分類「玻璃」只剩玻璃', async () => {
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
    await dlg.getByLabel('計價', { exact: true }).fill('200')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('row').filter({ hasText: '測試烤漆玻璃' })).toContainText('200/才')
    await choose(page.getByRole('combobox', { name: '品項分類' }), '玻璃')
    await expect(page.getByRole('row').filter({ hasText: '示範清玻' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: '示範上軌' })).toHaveCount(0)
  })

  await test.step('按分類的叉叉 → 回到「全部分類」，其他分類的品項又看得到，叉叉不見', async () => {
    const clear = page.getByRole('main').getByRole('button', { name: '清除' })
    await clear.click()
    await expect(page.getByRole('combobox', { name: '品項分類' })).toContainText('全部分類')
    await expect(page.getByRole('row').filter({ hasText: '示範上軌' })).toBeVisible()
    await expect(clear).toHaveCount(0)
  })

  await test.step('按「示範清玻」的「複製」 → 分類、計價方式、最低才數、計價、單位都帶好，料號是空的；改名存起來 → 兩個都在，原本的沒變', async () => {
    const source = page.getByRole('row').filter({ hasText: '示範清玻' })
    await source.getByRole('button', { name: '複製' }).click()
    const dlg = page.getByRole('dialog', { name: '複製 示範清玻' })
    await expect(dlg.getByLabel('品名')).toHaveValue('示範清玻')
    await expect(dlg.getByLabel('料號')).toHaveValue('')
    await expect(dlg.getByLabel('規格')).toHaveValue('5mm')
    await expect(dlg.getByLabel('分類')).toHaveValue('玻璃')
    await expect(dlg.getByLabel('計價方式')).toContainText('才')
    await expect(dlg.getByLabel('最低才數')).toHaveValue('1')
    await expect(dlg.getByLabel('計價', { exact: true })).toHaveValue('180')
    await expect(dlg.getByLabel('單位')).toHaveValue('片')
    await dlg.getByLabel('品名').fill('測試茶玻')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('row').filter({ hasText: '測試茶玻' })).toContainText('180/才')
    await expect(source).toContainText('DEMO-004')
  })

  await test.step('新增品項選「示範清玻」，沒填寬高就按「加入」 → 看到寬、高要填', async () => {
    await newQuote()
    await page.getByRole('button', { name: '新增品項' }).click()
    await itemDlg.getByLabel('品名').fill('示範清玻')
    await page.getByRole('option', { name: '示範清玻' }).click()
    await expect(itemDlg.getByLabel('計價', { exact: true })).toHaveValue('180')
    await itemDlg.getByRole('button', { name: '加入', exact: true }).click()
    await expect(itemDlg.getByText('寬要填 1 到 20000 的整數')).toBeVisible()
    await expect(itemDlg.getByText('高要填 1 到 20000 的整數')).toBeVisible()
  })

  await test.step('寬 900、高 2100、2 片 → 一片 21 才、3,780 元，這一項 $7,560；加入後那一列計量 21 才、單價 3,780', async () => {
    await itemDlg.getByLabel('寬').fill('900')
    await itemDlg.getByLabel('高').fill('2100')
    await itemDlg.getByLabel('數量').fill('2')
    await expect(itemDlg.getByText('一片 21 才 × 180 = 3,780 元')).toBeVisible()
    await expect(itemDlg.getByTestId('amount')).toHaveText('$7,560')
    await itemDlg.getByRole('button', { name: '加入', exact: true }).click()
    await expect(page.getByRole('row').filter({ hasText: '示範清玻' }).getByRole('cell', { name: '21 才', exact: true })).toBeVisible()
    await expect(page.getByLabel('第 1 項單價')).toHaveValue('3,780')
    await expect(total).toHaveText('$7,938')
  })

  await test.step('加「示範上軌」長 3500、4 支，加「示範角鐵架」一件 2.5 公斤、10 件 → 總計 $11,849', async () => {
    await addItem(page, { 品名: '示範上軌', 長: '3500', 數量: '4' }, { choose: true })
    await addItem(page, { 品名: '示範角鐵架', 單件重量: '2.5', 數量: '10' }, { choose: true })
    await expect(page.getByLabel('第 2 項單價')).toHaveValue('525')
    await expect(page.getByRole('row').filter({ hasText: '示範角鐵架' })).toContainText('2.5 公斤')
    await expect(total).toHaveText('$11,849')
  })

  await test.step('直接打「臨時小玻璃」，計價方式選「才」，寬 300、高 600、計價 100 → 不用建檔也算得出 2 才；總計 $12,059', async () => {
    await addItem(page, { 品名: '臨時小玻璃', 寬: '300', 高: '600', 計價: '100' }, { pricing: '才' })
    await expect(page.getByRole('row').filter({ hasText: '臨時小玻璃' }).getByRole('cell', { name: '2 才', exact: true })).toBeVisible()
    await expect(total).toHaveText('$12,059')
  })

  await test.step('複製「臨時小玻璃」，寬改 600 → 多一列 4 才，原本那列不變；刪掉它 → 總計回到 $12,059', async () => {
    await page.getByRole('button', { name: '複製第 4 項' }).click()
    await expect(itemDlg.getByLabel('寬')).toBeFocused()
    await itemDlg.getByLabel('寬').fill('600')
    await itemDlg.getByRole('button', { name: '加入', exact: true }).click()
    const copies = page.getByRole('row').filter({ hasText: '臨時小玻璃' })
    await expect(copies).toHaveCount(2)
    await expect(copies.first().getByRole('cell', { name: '2 才', exact: true })).toBeVisible()
    await expect(copies.last().getByRole('cell', { name: '4 才', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '移除第 5 項' }).click()
    await expect(total).toHaveText('$12,059')
  })

  await test.step('儲存再列印 → 總計不變；紙上有尺寸、計量、計價、單價', async () => {
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await expect(total).toHaveText('$12,059')
    await page.getByRole('button', { name: '列印' }).click()
    await page.emulateMedia({ media: 'print' })
    for (const text of ['900 × 2100', '21 才', '180/才', '3,780', '3500', '3.5 公尺', '150/公尺', '2.5 公斤', '65/公斤', '$12,059']) {
      await expect(paper.getByText(text, { exact: true }).first()).toBeVisible()
    }
    await page.emulateMedia({ media: 'screen' })
  })

  await test.step('再開一張，同一個客戶選「示範清玻」 → 看到上次 180 元/才；計價方式改成「數量」 → 不能帶入', async () => {
    await newQuote()
    await page.getByRole('button', { name: '新增品項' }).click()
    await itemDlg.getByLabel('品名').fill('示範清玻')
    await page.getByRole('option', { name: '示範清玻' }).click()
    await itemDlg.getByLabel('計價', { exact: true }).fill('170')
    await expect(itemDlg.getByText('上次報這個客戶 180 元/才')).toBeVisible()
    await expect(itemDlg.getByRole('button', { name: '帶入' })).toBeVisible()
    await itemDlg.getByLabel('計價方式').click()
    await page.getByRole('option', { name: '數量', exact: true }).click()
    await expect(itemDlg.getByText('上次報這個客戶 180 元/才')).toBeVisible()
    await expect(itemDlg.getByRole('button', { name: '帶入' })).toHaveCount(0)
  })

  await test.step('老闆在「公司資料」把一才改成 30.3 × 30.3 公分 → 新的報價單 900 × 2100 變 20.59 才；剛剛那張總計不變', async () => {
    const boss = await (await browser.newContext()).newPage()
    await login(boss, BOSS)
    await boss.getByRole('link', { name: '公司資料' }).click()
    await boss.getByLabel('每才尺寸').click()
    await boss.getByRole('option', { name: '30.3 × 30.3 公分' }).click()
    await boss.getByRole('button', { name: '儲存' }).click()
    await expect(boss.getByText('已儲存')).toBeVisible()
    await boss.context().close()
    await newQuote()
    await page.getByRole('button', { name: '新增品項' }).click()
    await itemDlg.getByLabel('品名').fill('示範清玻')
    await page.getByRole('option', { name: '示範清玻' }).click()
    await itemDlg.getByLabel('寬').fill('900')
    await itemDlg.getByLabel('高').fill('2100')
    await expect(itemDlg.getByText('一片 20.59 才 × 180 = 3,706.20 元')).toBeVisible()
    await page.goto('/quotes/1')
    await expect(total).toHaveText('$12,059')
  })
})
