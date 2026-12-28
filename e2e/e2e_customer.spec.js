import { test, expect } from './base.js'

const SALES = { username: 'xiaomei', password: 'xiaomei1234' }
const NEW = { name: '虛構精密工業', taxId: '00000009', contact: '周小姐', phone: '03-0000-0009', source: '展覽' }

test('流程｜客戶', async ({ page }) => {
  const rowOf = (name) => page.getByRole('row').filter({ hasText: name })

  await test.step('業務登入，從側欄按「客戶」 → 看到客戶列表', async () => {
    await page.goto('/login')
    await page.getByLabel('帳號').fill(SALES.username)
    await page.getByLabel('密碼').fill(SALES.password)
    await page.getByRole('button', { name: '登入' }).click()
    await page.getByRole('link', { name: '客戶' }).click()
    await expect(page.getByRole('heading', { name: '客戶列表' })).toBeVisible()
  })

  await test.step('按「新增客戶」 → 打開整頁；統編只填 3 個數字，按「儲存」 → 看到「統編是 8 個數字」，沒有存進去', async () => {
    await page.getByRole('button', { name: '新增客戶' }).click()
    await expect(page.getByRole('heading', { name: '新增客戶' })).toBeVisible()
    await page.getByLabel('名稱').fill(NEW.name)
    await page.getByLabel('統編').fill('123')
    await page.getByRole('button', { name: '新增帳號' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: '儲存' })).toBeInViewport()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('統編是 8 個數字')).toBeInViewport()
    await expect(page).toHaveURL(/customers\/new$/)
  })

  await test.step(`統編改成 8 個數字，填完其他欄，按「儲存」 → 看到「已儲存」，標題變成 ${NEW.name}；回列表多一列`, async () => {
    await page.getByLabel('統編').fill(NEW.taxId)
    await page.getByLabel('電話', { exact: true }).fill(NEW.phone)
    await page.getByLabel('來源').fill(NEW.source)
    await page.getByLabel('付款條件').fill('月結 60 天')
    await page.getByLabel('結帳日').click()
    await page.getByRole('option', { name: '每月 15 日' }).click()
    await page.getByLabel('第 1 位姓名').fill(NEW.contact)
    await page.getByLabel('第 1 位 LINE').fill('demo-chou')
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await expect(page.getByRole('heading', { name: NEW.name })).toBeVisible()
    await page.getByRole('button', { name: '回上一頁' }).click()
    for (const text of Object.values(NEW)) await expect(rowOf(NEW.name)).toContainText(text)
  })

  await test.step('按那一列 → 打開客戶資料，剛剛填的都在', async () => {
    await rowOf(NEW.name).click()
    await expect(page.getByRole('heading', { name: NEW.name })).toBeVisible()
    await expect(page.getByLabel('統編')).toHaveValue(NEW.taxId)
    await expect(page.getByLabel('第 1 位姓名')).toHaveValue(NEW.contact)
    await expect(page.getByLabel('第 1 位 LINE')).toHaveValue('demo-chou')
    await expect(page.getByLabel('付款條件')).toHaveValue('月結 60 天')
    await expect(page.getByLabel('結帳日')).toContainText('每月 15 日')
    await expect(page.getByRole('button', { name: '儲存' })).toBeDisabled()
  })

  await test.step('填發票抬頭、結帳日選 25 日，新增聯絡人只填電話、新增銀行帳號只填銀行，按「儲存」 → 看到姓名和帳號要填', async () => {
    await page.getByLabel('發票抬頭').fill('虛構精密工業股份有限公司')
    await page.getByLabel('結帳日').click()
    await page.getByRole('option', { name: '每月 25 日' }).click()
    await page.getByRole('button', { name: '新增聯絡人' }).click()
    await page.getByLabel('第 2 位電話').fill('0900-000-009')
    await page.getByRole('button', { name: '新增帳號' }).click()
    await page.getByLabel('第 1 個銀行').fill('示範銀行')
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('第 2 位聯絡人的姓名要填')).toBeVisible()
    await expect(page.getByText('第 1 個銀行帳號要填帳號')).toBeVisible()
  })

  await test.step('補上「吳先生」和帳號，把吳先生改成主要，按「儲存」 → 重新整理還在；回列表，聯絡人是吳先生', async () => {
    await page.getByLabel('第 2 位姓名').fill('吳先生')
    await page.getByLabel('第 1 個帳號', { exact: true }).fill('000-0000-0009')
    await page.getByRole('button', { name: '把第 2 位改成主要' }).click()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('第 1 位姓名')).toHaveValue('吳先生')
    await expect(page.getByLabel('第 2 位姓名')).toHaveValue(NEW.contact)
    await expect(page.getByLabel('發票抬頭')).toHaveValue('虛構精密工業股份有限公司')
    await expect(page.getByLabel('結帳日')).toContainText('每月 25 日')
    await expect(page.getByLabel('第 1 個帳號', { exact: true })).toHaveValue('000-0000-0009')
    await page.getByRole('button', { name: '回上一頁' }).click()
    await expect(rowOf(NEW.name)).toContainText('吳先生')
  })

  await test.step(`搜尋統編 ${NEW.taxId} → 只剩 ${NEW.name}`, async () => {
    await page.getByPlaceholder('名稱、統編、聯絡人、電話').fill(NEW.taxId)
    await page.getByPlaceholder('名稱、統編、聯絡人、電話').press('Enter')
    await expect(rowOf('範例機械有限公司')).toHaveCount(0)
    await expect(rowOf(NEW.name)).toHaveCount(1)
  })

  await test.step(`開報價單，選 ${NEW.name} → 帶出「月結 60 天」；改成「現金」再換客戶 → 還是「現金」`, async () => {
    await page.goto('/quotes/new')
    await page.getByLabel('客戶').click()
    await page.getByRole('button', { name: NEW.name }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByLabel('付款條件')).toHaveValue('月結 60 天')
    await page.getByLabel('付款條件').fill('現金')
    await page.getByLabel('客戶').click()
    await page.getByRole('button', { name: '範例機械有限公司' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByLabel('付款條件')).toHaveValue('現金')
  })

  await test.step(`替 ${NEW.name} 開一張報價單，回到他的客戶頁按「報價紀錄」 → 看到那一張；按那一列打開，回上一頁還在「報價紀錄」`, async () => {
    await page.goto('/customers')
    await rowOf(NEW.name).click()
    await page.getByRole('tab', { name: '報價紀錄' }).click()
    await expect(page.getByText('這個客戶還沒有報價單')).toBeVisible()
    const customerId = Number(page.url().match(/customers\/(\d+)/)[1])
    const res = await page.request.post('/api/v1/quotes', {
      data: { customer_id: customerId, quote_date: '2026-12-28', valid_until: '', delivery: '', payment_terms: '', note: '', tax_included: false, items: [{ name: '示範支架', spec: '', pricing: 'COUNT', width_mm: 0, height_mm: 0, length_mm: 0, weight_grams: 0, min_cai_hundredths: 0, unit: '個', item_id: 0, quantity_hundredths: 200, unit_price_cents: 50000 }] },
    })
    expect(res.ok(), await res.text()).toBe(true)
    await page.reload()
    await expect(rowOf('示範支架')).toContainText('$1,050')
    await rowOf('示範支架').click()
    await expect(page.getByRole('heading', { name: /^報價單 Q/ })).toBeVisible()
    await page.getByRole('button', { name: '回上一頁' }).click()
    await expect(rowOf('示範支架')).toBeVisible()
    await page.getByRole('tab', { name: '客戶資料' }).click()
    await expect(page.getByLabel('統編')).toHaveValue(NEW.taxId)
    await page.goto('/quotes/new')
  })

  await test.step('選客戶時搜尋「臨時客戶」找不到，按「新增客戶」 → 名稱已經帶好；按「取消」回到搜尋，字還在；再新增、儲存後直接選到它', async () => {
    await page.getByLabel('客戶').click()
    await page.getByLabel('搜尋客戶').fill('臨時客戶')
    await expect(page.getByText('找不到客戶')).toBeVisible()
    await page.getByRole('button', { name: '新增客戶' }).click()
    const dlg = page.getByRole('dialog', { name: '新增客戶' })
    await expect(dlg.getByLabel('名稱')).toHaveValue('臨時客戶')
    await dlg.getByRole('button', { name: '取消' }).click()
    await expect(dlg).toHaveCount(0)
    await expect(page.getByLabel('搜尋客戶')).toHaveValue('臨時客戶')
    await page.getByRole('button', { name: '新增客戶' }).click()
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(dlg).toHaveCount(0)
    await expect(page.getByLabel('客戶')).toContainText('臨時客戶')
  })

  await test.step(`把 ${NEW.name} 停用 → 列表上不見了，開報價單也選不到`, async () => {
    await page.goto('/customers')
    await rowOf(NEW.name).getByRole('button', { name: '停用' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '停用' }).click()
    await expect(page.getByText(`${NEW.name} 停用了`)).toBeVisible()
    await expect(rowOf(NEW.name)).toHaveCount(0)
    await page.goto('/quotes/new')
    await page.getByLabel('客戶').click()
    await expect(page.getByRole('button', { name: '臨時客戶' })).toBeVisible()
    await expect(page.getByRole('button', { name: NEW.name })).toHaveCount(0)
  })
})
