import { test, expect } from './base.js'

const BOSS = { username: 'boss', password: 'boss1234' }
const NEW = { name: '阿哲', username: 'azhe', password: 'azhe-pass-1234' }

async function login(page, { username, password }) {
  await page.goto('/admin/login')
  await page.getByLabel('帳號').fill(username)
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入' }).click()
}

async function canLogin(browser, who) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await login(page, who)
  const result = await Promise.race([
    page.waitForURL((url) => !url.pathname.startsWith('/admin/login'), { timeout: 10_000 }).then(() => 'in'),
    page.getByText('帳號或密碼不對').waitFor({ timeout: 10_000 }).then(() => 'out'),
  ])
  await ctx.close()
  return result === 'in'
}

async function rowOf(page) {
  await page.getByLabel('在職狀態').click()
  await page.getByRole('option', { name: '全部' }).click()
  await page.getByPlaceholder('名字或帳號').fill(NEW.username)
  await page.getByPlaceholder('名字或帳號').press('Enter')
  const row = page.getByRole('row').filter({ hasText: NEW.username })
  await expect(row).toHaveCount(1)
  return row
}

const stateOf = (row) => row.getByRole('cell').nth(3)

test('流程｜員工：在職 → 離職', async ({ page, browser }) => {
  await test.step('老闆登入 → 看到首頁，側欄有「員工」', async () => {
    await login(page, BOSS)
    await expect(page).not.toHaveURL(/\/admin\/login/)
    await page.goto('/admin/employees')
    await expect(page.getByRole('heading', { name: '員工列表' })).toBeVisible()
  })

  await test.step(`員工列表按「新增員工」，填名字、帳號、初始密碼，按「儲存」 → 看到「已儲存」，列表多一列 ${NEW.name}，狀態「在職」`, async () => {
    await page.getByRole('button', { name: '新增員工' }).click()
    const dlg = page.getByRole('dialog', { name: '新增員工' })
    await dlg.getByLabel('名字').fill(NEW.name)
    await dlg.getByLabel('帳號').fill(NEW.username)
    await dlg.getByLabel('初始密碼').fill(NEW.password)
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    const row = await rowOf(page)
    await expect(row).toContainText(NEW.name)
    await expect(stateOf(row)).toHaveText('在職')
  })

  await test.step(`${NEW.name} 用自己的帳號登入 → 登得進來`, async () => {
    expect(await canLogin(browser, NEW)).toBe(true)
  })

  await test.step(`在 ${NEW.name} 那一列按「離職」，再按一次「離職」確認 → 看到「${NEW.name} 離職了，登不進來了」，狀態變「離職」`, async () => {
    const row = await rowOf(page)
    await row.getByRole('button', { name: '離職' }).click()
    await page.getByRole('dialog', { name: '離職' }).getByRole('button', { name: '離職' }).click()
    await expect(page.getByText(`${NEW.name} 離職了，登不進來了`)).toBeVisible()
    await expect(stateOf(await rowOf(page))).toHaveText('離職')
  })

  await test.step(`${NEW.name} 用自己的帳號登入 → 登不進來，看到「帳號或密碼不對」`, async () => {
    expect(await canLogin(browser, NEW)).toBe(false)
  })

  await test.step(`在 ${NEW.name} 那一列按「復職」，再按一次「復職」確認 → 看到「${NEW.name} 復職了」，狀態變回「在職」`, async () => {
    const row = await rowOf(page)
    await row.getByRole('button', { name: '復職' }).click()
    await page.getByRole('dialog', { name: '復職' }).getByRole('button', { name: '復職' }).click()
    await expect(page.getByText(`${NEW.name} 復職了`)).toBeVisible()
    await expect(stateOf(await rowOf(page))).toHaveText('在職')
  })

  await test.step(`${NEW.name} 再登入一次 → 又登得進來`, async () => {
    expect(await canLogin(browser, NEW)).toBe(true)
  })
})
