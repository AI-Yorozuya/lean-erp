import { test, expect, addItem } from './base.js'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test('流程｜手機開報價單', async ({ page }) => {
  const card = (text) => page.getByRole('listitem').filter({ hasText: text })
  const noSideScroll = async () => {
    const extra = await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)
    expect(extra).toBe(0)
  }

  await test.step('業務用手機登入，按下方「客戶」 → 一個客戶一張小卡，看得到聯絡人和電話，不用左右滑', async () => {
    await page.goto('/login')
    await page.getByLabel('帳號').fill('xiaomei')
    await page.getByLabel('密碼').fill('xiaomei1234')
    await page.getByRole('button', { name: '登入' }).click()
    await page.getByRole('navigation', { name: '主選單' }).getByRole('link', { name: '客戶' }).click()
    await expect(card('假想設備行')).toContainText('黃老闆')
    await noSideScroll()
  })

  await test.step('點那張小卡 → 打開客戶，「儲存」固定在下方看得到', async () => {
    await card('假想設備行').click()
    await expect(page.getByRole('heading', { name: '假想設備行' })).toBeVisible()
    await expect(page.getByRole('button', { name: '儲存' })).toBeInViewport()
    await noSideScroll()
  })

  await test.step('新增報價單，選客戶、加一個品項，數量直接在小卡上改成 3 → 總計 $378', async () => {
    await page.getByRole('link', { name: '報價單' }).click()
    await page.getByRole('button', { name: '新增報價單' }).click()
    await page.getByLabel('客戶').click()
    await page.getByRole('dialog', { name: '選擇客戶' }).getByRole('button', { name: '假想設備行' }).click()
    await addItem(page, { 品名: '支架', 數量: '2', 單價: '120' })
    await page.getByLabel('第 1 項數量').fill('3')
    await expect(card('支架')).toContainText('$360')
    await expect(page.getByTestId('total')).toHaveText('$378')
    await noSideScroll()
  })

  await test.step('還沒儲存就把手機轉橫、再轉回來 → 填好的都還在', async () => {
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.getByLabel('第 1 項數量')).toHaveValue('3')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByLabel('第 1 項數量')).toHaveValue('3')
    await expect(page.getByTestId('total')).toHaveText('$378')
  })

  await test.step('按下方「儲存」，再按「報價單」回列表 → 小卡上有客戶、報價中和 $378', async () => {
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(card('假想設備行')).toContainText('報價中')
    await expect(card('假想設備行')).toContainText('$378')
    await noSideScroll()
  })

  await test.step('按「選單」再按「登出」 → 回到登入頁', async () => {
    await page.getByRole('button', { name: '選單' }).click()
    await page.getByRole('button', { name: '登出' }).click()
    await expect(page).toHaveURL(/login/)
  })
})
