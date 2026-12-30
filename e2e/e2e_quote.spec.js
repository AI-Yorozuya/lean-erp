import { test, expect, addItem } from './base.js'

const SALES = { username: 'xiaomei', password: 'xiaomei1234' }

test('流程｜報價單', async ({ page }) => {
  const total = page.getByTestId('total')
  let number = ''

  await test.step('業務登入，從側欄按「報價單」 → 看到報價單列表，還沒有報價單', async () => {
    await page.goto('/login')
    await page.getByLabel('帳號').fill(SALES.username)
    await page.getByLabel('密碼').fill(SALES.password)
    await page.getByRole('button', { name: '登入' }).click()
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
    await expect(page.getByText('還沒有報價單')).toBeVisible()
  })

  await test.step('按「新增報價單」，什麼都不填就按「儲存」 → 看到要選客戶、至少要有一個品項', async () => {
    await page.getByRole('button', { name: '新增報價單' }).click()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('要選客戶')).toBeVisible()
    await expect(page.getByText('至少要有一個品項')).toBeVisible()
  })

  await test.step('按「新增品項」，空著就按「加入」 → 看到品名要填、單價要是數字', async () => {
    await page.getByRole('button', { name: '新增品項' }).click()
    const dlg = page.getByRole('dialog', { name: '新增品項' })
    await dlg.getByRole('button', { name: '加入', exact: true }).click()
    await expect(dlg.getByText('品名要填')).toBeVisible()
    await expect(dlg.getByText('單價要是數字，最多兩位小數')).toBeVisible()
    await dlg.getByRole('button', { name: '取消' }).click()
  })

  await test.step('選「範例機械有限公司」，填兩個品項：支架 3 個、單價 12.5；底板 100 個、單價 33.33 → 總計 $3,540（小計 3,371 加稅 169）', async () => {
    await page.getByLabel('客戶', { exact: false }).click()
    await page.getByLabel('搜尋客戶').fill('範例')
    await page.getByRole('button', { name: '範例機械有限公司' }).click()
    await addItem(page, { 品名: '支架', 數量: '3', 單價: '12.5' })
    await addItem(page, { 品名: '底板', 數量: '100', 單價: '33.33' })
    await expect(total).toHaveText('$3,540')
  })

  await test.step('按「儲存」 → 看到「已儲存」，標題有單號，狀態是報價中', async () => {
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    const title = page.getByRole('heading', { name: /報價單 Q\d{6}-0001/ })
    await expect(title).toBeVisible()
    number = (await title.textContent()).replace('報價單', '').trim()
    await expect(page.getByText('報價中', { exact: true })).toBeVisible()
  })

  await test.step('把支架的單價改成 20，不按儲存直接按「轉訂單」 → 打開訂單草稿，總計 $3,563；回到報價單，狀態是成交，單價不能再改，沒有「作廢」', async () => {
    await page.getByLabel('第 1 項單價').fill('20')
    await page.getByRole('button', { name: '轉訂單' }).click()
    await expect(page.getByRole('heading', { name: /訂單 TSO/ })).toBeVisible()
    await expect(total).toHaveText('$3,563')
    await page.getByRole('main').getByRole('link', { name: number }).click()
    await expect(page.getByText('成交', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '作廢' })).toHaveCount(0)
    await expect(page.getByLabel('第 1 項單價')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '編輯第 1 項' })).toHaveCount(0)
    await expect(total).toHaveText('$3,563')
    await expect(page.getByRole('button', { name: '儲存' })).toHaveCount(0)
  })

  await test.step('按「異動紀錄」頁籤 → 看到總計從 $3,540 變 $3,563、狀態從報價中變成交；按「查看」 → 看到支架的單價從 12.5 改成 20；直接點變更狀態那一列也打得開', async () => {
    await page.getByRole('tab', { name: '異動紀錄' }).click()
    await expect(page.getByText('狀態：報價中 → 成交')).toBeVisible()
    const edited = page.getByRole('row').filter({ hasText: '$3,540 → $3,563' })
    await expect(edited).toContainText('修改報價單')
    await edited.getByRole('button', { name: '查看' }).click()
    const detail = page.getByRole('dialog', { name: '編輯內容明細' })
    await expect(detail.getByRole('row').filter({ hasText: '支架' }).getByRole('cell')).toHaveText(['支架', '修改', '單價 12.5 → 20'])
    await detail.getByRole('button', { name: '關閉' }).first().click()
    await page.getByText('狀態：報價中 → 成交').click()
    await expect(detail.getByText('狀態 報價中 → 成交')).toBeVisible()
    await detail.getByRole('button', { name: '關閉' }).first().click()
  })

  await test.step('勾「新增」和「變更狀態」兩筆，按「比對版本」 → 左邊舊版單價 12.5、右邊新版 20，總計增加 $23；勾「只看有改的」 → 沒改的品項收起來', async () => {
    const pick = (text) => page.getByRole('row').filter({ hasText: text }).getByRole('checkbox').check()
    await expect(page.getByRole('button', { name: '比對版本' })).toBeDisabled()
    await pick('狀態：報價中 → 成交')
    await pick('新增報價單')
    await page.getByRole('button', { name: '比對版本' }).click()
    const dlg = page.getByRole('dialog', { name: '版本比對' })
    const bracket = dlg.getByRole('row').filter({ hasText: '支架' })
    await expect(bracket.getByRole('cell').nth(1)).toContainText('12.5')
    await expect(bracket.getByRole('cell').nth(5)).toContainText('20')
    await expect(dlg.getByRole('row').filter({ hasText: '總計' })).toContainText('增加 $23')
    await expect(dlg.getByRole('row').filter({ hasText: '底板' })).toBeVisible()
    await dlg.getByText('只看有改的').click()
    await expect(dlg.getByRole('row').filter({ hasText: '底板' })).toHaveCount(0)
    await dlg.getByRole('button', { name: '關閉' }).first().click()
  })

  await test.step('刪掉那張訂單草稿 → 報價單回到報價中，可以改，異動紀錄也有', async () => {
    await page.getByRole('tab', { name: '報價明細' }).click()
    await page.getByRole('main').getByRole('link', { name: /TSO/ }).click()
    await page.getByRole('button', { name: '刪除', exact: true }).click()
    await page.getByRole('dialog', { name: '刪除草稿' }).getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('還沒有訂單')).toBeVisible()
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
    await page.getByRole('row').filter({ hasText: number }).click()
    await expect(page.getByText('報價中', { exact: true })).toBeVisible()
    await expect(page.getByLabel('第 1 項單價')).toBeEditable()
    await page.getByRole('tab', { name: '異動紀錄' }).click()
    await expect(page.getByText('狀態：成交 → 報價中')).toBeVisible()
  })

  await test.step('按「作廢」，不填原因 → 看到「作廢要填原因」；填「客戶改圖」再按 → 看得到作廢原因', async () => {
    await page.getByRole('button', { name: '作廢' }).click()
    const dlg = page.getByRole('dialog', { name: '作廢報價單' })
    await dlg.getByRole('button', { name: '作廢' }).click()
    await expect(dlg.getByText('作廢要填原因')).toBeVisible()
    await dlg.getByLabel('作廢原因').fill('客戶改圖')
    await dlg.getByRole('button', { name: '作廢' }).click()
    await expect(page.getByText('原因：客戶改圖')).toBeVisible()
  })

  await test.step('回列表 → 看不到作廢的；搜尋完整單號 → 找得到，狀態是作廢', async () => {
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(page.getByText('還沒有報價單')).toBeVisible()
    await page.getByPlaceholder('單號、客戶、品名、規格').fill(number)
    await page.getByPlaceholder('單號、客戶、品名、規格').press('Enter')
    await expect(page.getByRole('row').filter({ hasText: number })).toContainText('作廢')
    await expect(page.getByRole('row').filter({ hasText: number }).getByRole('button', { name: '刪除' })).toBeDisabled()
  })

  await test.step('再開一張，按「刪除」確認 → 回到列表，清單裡沒有它', async () => {
    await page.getByRole('button', { name: '新增報價單' }).click()
    await page.getByLabel('客戶', { exact: false }).click()
    await page.getByRole('button', { name: '假想設備行' }).click()
    await addItem(page, { 品名: '打錯的', 單價: '1' })
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('heading', { name: /-0002/ })).toBeVisible()
    await page.getByRole('button', { name: '刪除' }).click()
    await page.getByRole('dialog', { name: '刪除報價單' }).getByRole('button', { name: '刪除' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
    await expect(page.getByText('還沒有報價單')).toBeVisible()
  })
  await test.step('再開一張回列表，按那一列的「刪除」確認 → 看到「已刪除」，清單裡沒有它', async () => {
    await page.getByRole('button', { name: '新增報價單' }).click()
    await page.getByLabel('客戶', { exact: false }).click()
    await page.getByRole('button', { name: '假想設備行' }).click()
    await addItem(page, { 品名: '又打錯的', 單價: '1' })
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('heading', { name: /-0003/ })).toBeVisible()
    await page.getByRole('button', { name: '回上一頁' }).click()
    await page.getByRole('row').filter({ hasText: '-0003' }).getByRole('button', { name: '刪除' }).click()
    await page.getByRole('dialog', { name: '刪除報價單' }).getByRole('button', { name: '刪除' }).click()
    await expect(page.getByText('已刪除')).toBeVisible()
    await expect(page.getByText('還沒有報價單')).toBeVisible()
  })
})
