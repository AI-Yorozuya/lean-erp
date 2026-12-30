import { test, expect, addItem } from './base.js'

test('流程｜離開前提醒還沒儲存、斷線提示', async ({ page }) => {
  const ask = page.getByRole('dialog', { name: '還沒儲存' })
  const note = page.getByLabel('備註')

  await test.step('業務新增報價單，什麼都沒填就按「客戶」 → 直接換頁，不會問', async () => {
    await page.goto('/login')
    await page.getByLabel('帳號').fill('xiaomei')
    await page.getByLabel('密碼').fill('xiaomei1234')
    await page.getByRole('button', { name: '登入' }).click()
    await page.getByRole('link', { name: '報價單' }).click()
    await page.getByRole('button', { name: '新增報價單' }).click()
    await expect(page.getByRole('heading', { name: '新增報價單' })).toBeVisible()
    await page.getByRole('link', { name: '客戶' }).click()
    await expect(page.getByRole('heading', { name: '客戶列表' })).toBeVisible()
  })

  await test.step('新增報價單加一個品項，沒儲存就按「客戶」 → 跳出「還沒儲存」；按「繼續編輯」 → 品項還在', async () => {
    await page.getByRole('link', { name: '報價單' }).click()
    await page.getByRole('button', { name: '新增報價單' }).click()
    await addItem(page, { 品名: '支架', 單價: '120' })
    await page.getByRole('link', { name: '客戶' }).click()
    await expect(ask).toBeVisible()
    await ask.getByRole('button', { name: '繼續編輯' }).click()
    await expect(ask).toHaveCount(0)
    await expect(page.getByRole('row').filter({ hasText: '支架' })).toBeVisible()
  })

  await test.step('按「回上一頁」或「登出」也會問，按「繼續編輯」都留在原本那一頁', async () => {
    await page.getByRole('button', { name: '回上一頁' }).click()
    await ask.getByRole('button', { name: '繼續編輯' }).click()
    await expect(page).toHaveURL(/\/quotes\/new$/)
    await page.getByRole('button', { name: /使用者選單/ }).click()
    await page.getByRole('button', { name: '登出' }).click()
    await ask.getByRole('button', { name: '繼續編輯' }).click()
    await expect(page.getByRole('row').filter({ hasText: '支架' })).toBeVisible()
  })

  await test.step('關掉瀏覽器分頁 → 瀏覽器會問要不要離開，按取消就留著', async () => {
    const asked = page.waitForEvent('dialog')
    await page.close({ runBeforeUnload: true })
    const dialog = await asked
    expect(dialog.type()).toBe('beforeunload')
    await dialog.dismiss()
    await expect(page.getByRole('row').filter({ hasText: '支架' })).toBeVisible()
  })

  await test.step('選客戶、按「儲存」後再換頁 → 不會問', async () => {
    await page.getByLabel('客戶').click()
    await page.getByRole('dialog', { name: '選擇客戶' }).getByRole('button', { name: '假想設備行' }).click()
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByRole('heading', { name: /-0001/ })).toBeVisible()
    await page.getByRole('link', { name: '客戶' }).click()
    await expect(page.getByRole('heading', { name: '客戶列表' })).toBeVisible()
  })

  await test.step('打開那張報價單改備註，按「客戶」再按「不儲存，離開」 → 到客戶列表，改的備註沒有留下', async () => {
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
    await page.getByRole('row').filter({ hasText: '假想設備行' }).click()
    await note.fill('改到一半')
    await page.getByRole('link', { name: '客戶' }).click()
    await ask.getByRole('button', { name: '不儲存，離開' }).click()
    await expect(page.getByRole('heading', { name: '客戶列表' })).toBeVisible()
    await page.getByRole('link', { name: '報價單' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
    await page.getByRole('row').filter({ hasText: '假想設備行' }).click()
    await expect(note).toHaveValue('')
  })

  await test.step('改了備註再按「刪除」確認 → 直接回列表，不會多問一次', async () => {
    await note.fill('要刪掉的')
    await page.getByRole('button', { name: '刪除', exact: true }).click()
    await page.getByRole('dialog', { name: '刪除報價單' }).getByRole('button', { name: '刪除' }).click()
    await expect(page.getByRole('heading', { name: '報價單列表' })).toBeVisible()
  })

  await test.step('連得上時沒有提示；連不上時換頁 → 看到「連線中斷，請稍後再試」；恢復後提示自己消失', async () => {
    const notice = page.getByText('連線中斷，請稍後再試')
    await expect(notice).toHaveCount(0)
    await page.route('**/api/**', (route) => route.abort())
    await page.getByRole('link', { name: '客戶' }).click()
    await expect(notice).toBeVisible()
    await page.unroute('**/api/**')
    await expect(notice).toHaveCount(0, { timeout: 10_000 })
  })
})
