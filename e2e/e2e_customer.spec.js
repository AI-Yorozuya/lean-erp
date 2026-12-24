import { test, expect } from './base.js'

const SALES = { username: 'xiaomei', password: 'xiaomei1234' }
const NEW = { name: '虛構精密工業', taxId: '00000009', contact: '周小姐', phone: '03-0000-0009', source: '展覽' }

test('流程｜客戶', async ({ page }) => {
  const rowOf = (name) => page.getByRole('row').filter({ hasText: name })

  await test.step('業務登入，從側欄按「客戶」 → 看到客戶列表', async () => {
    await page.goto('/admin/login')
    await page.getByLabel('帳號').fill(SALES.username)
    await page.getByLabel('密碼').fill(SALES.password)
    await page.getByRole('button', { name: '登入' }).click()
    await page.getByRole('link', { name: '客戶' }).click()
    await expect(page.getByRole('heading', { name: '客戶列表' })).toBeVisible()
  })

  await test.step('按「新增客戶」，統編只填 3 個數字，按「儲存」 → 看到「統編是 8 個數字」，沒有存進去', async () => {
    await page.getByRole('button', { name: '新增客戶' }).click()
    const dlg = page.getByRole('dialog', { name: '新增客戶' })
    await dlg.getByLabel('名稱').fill(NEW.name)
    await dlg.getByLabel('統編').fill('123')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(dlg.getByText('統編是 8 個數字')).toBeVisible()
  })

  await test.step(`統編改成 8 個數字，填完其他欄，按「儲存」 → 看到「已儲存」，列表多一列 ${NEW.name}`, async () => {
    const dlg = page.getByRole('dialog', { name: '新增客戶' })
    await dlg.getByLabel('統編').fill(NEW.taxId)
    await dlg.getByLabel('聯絡人').fill(NEW.contact)
    await dlg.getByLabel('電話').fill(NEW.phone)
    await dlg.getByLabel('來源').fill(NEW.source)
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    for (const text of Object.values(NEW)) await expect(rowOf(NEW.name)).toContainText(text)
  })

  await test.step('在那一列按「編輯」，把聯絡人改成「吳先生」，按「儲存」 → 列表顯示「吳先生」', async () => {
    await rowOf(NEW.name).getByRole('button', { name: '編輯' }).click()
    const dlg = page.getByRole('dialog', { name: `編輯 ${NEW.name}` })
    await dlg.getByLabel('聯絡人').fill('吳先生')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(rowOf(NEW.name)).toContainText('吳先生')
  })

  await test.step(`搜尋統編 ${NEW.taxId} → 只剩 ${NEW.name}`, async () => {
    await page.getByPlaceholder('名稱、統編、聯絡人、電話').fill(NEW.taxId)
    await page.getByPlaceholder('名稱、統編、聯絡人、電話').press('Enter')
    await expect(rowOf('範例機械有限公司')).toHaveCount(0)
    await expect(rowOf(NEW.name)).toHaveCount(1)
  })
})
