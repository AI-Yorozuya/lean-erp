import { test, expect } from './base.js'

const BOSS = { username: 'boss', password: 'boss1234' }
const SALES = { username: 'xiaomei', password: 'xiaomei1234' }
const STAMP = {
  name: 'stamp.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

async function login(page, { username, password }) {
  await page.goto('/admin/login')
  await page.getByLabel('帳號').fill(username)
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入' }).click()
  await expect(page).not.toHaveURL(/\/admin\/login/)
}

test('流程｜公司資料', async ({ page, browser }) => {
  const save = page.getByRole('button', { name: '儲存' })
  const stamp = page.getByRole('img', { name: '預覽' })

  await test.step('老闆登入，從側欄按「公司資料」 → 看到現在的公司名稱，還沒有公司章', async () => {
    await login(page, BOSS)
    await page.getByRole('link', { name: '公司資料' }).click()
    await expect(page.getByRole('heading', { name: '公司資料' })).toBeVisible()
    await expect(page.getByLabel('公司名稱')).toHaveValue('示範精密有限公司')
    await expect(stamp).toHaveCount(0)
  })

  await test.step('公司名稱清空、統編只填 3 個數字，按「儲存」 → 看到「公司名稱要填」「統編是 8 個數字」', async () => {
    await page.getByLabel('公司名稱').fill('')
    await page.getByLabel('統編').fill('123')
    await save.click()
    await expect(page.getByText('公司名稱要填')).toBeVisible()
    await expect(page.getByText('統編是 8 個數字')).toBeVisible()
  })

  await test.step('公司章選一個文字檔 → 看到「公司章要是 PNG 或 JPG 圖檔」，沒有預覽', async () => {
    await page.getByLabel('公司章').setInputFiles({ name: 'stamp.txt', mimeType: 'text/plain', buffer: Buffer.from('不是圖') })
    await expect(page.getByText('公司章要是 PNG 或 JPG 圖檔')).toBeVisible()
    await expect(stamp).toHaveCount(0)
  })

  await test.step('每一欄都填好、選一張 PNG 的章，按「儲存」 → 看到「已儲存」；重新整理還在', async () => {
    await page.getByLabel('公司名稱').fill('虛構精工有限公司')
    await page.getByLabel('統編').fill('00000009')
    await page.getByLabel('電話').fill('03-0000-0009')
    await page.getByLabel('地址').fill('虛構市測試路 9 號')
    await page.getByLabel('固定說明').fill('第一行說明\n第二行說明')
    await page.getByLabel('公司章').setInputFiles(STAMP)
    await expect(stamp).toBeVisible()
    await save.click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('公司名稱')).toHaveValue('虛構精工有限公司')
    await expect(page.getByLabel('統編')).toHaveValue('00000009')
    await expect(page.getByLabel('電話')).toHaveValue('03-0000-0009')
    await expect(page.getByLabel('地址')).toHaveValue('虛構市測試路 9 號')
    await expect(page.getByLabel('固定說明')).toHaveValue('第一行說明\n第二行說明')
    await expect(stamp).toBeVisible()
  })

  await test.step('按「拿掉」再儲存 → 重新整理後沒有公司章，其他欄還在', async () => {
    await page.getByRole('button', { name: '拿掉' }).click()
    await save.click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('公司名稱')).toHaveValue('虛構精工有限公司')
    await expect(stamp).toHaveCount(0)
  })

  await test.step('業務登入 → 側欄沒有「公司資料」，直接打網址也進不去', async () => {
    const other = await (await browser.newContext()).newPage()
    await login(other, SALES)
    await expect(other.getByRole('link', { name: '報價單' })).toBeVisible()
    await expect(other.getByRole('link', { name: '公司資料' })).toHaveCount(0)
    await other.goto('/admin/company')
    await expect(other).toHaveURL(/\/admin\/$/)
    await other.context().close()
  })
})
