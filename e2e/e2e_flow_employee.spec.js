// 驗收頁那一列：流程｜員工：在職 → 離職
// 老闆新增一個員工（在職），讓他離職（狀態變離職、他的帳號登不進來），再復職（又登得進來）。
// 一步一個 test.step：做什麼 → 應該看到什麼。用的字是網頁和畫面上的名字（員工列表、新增員工、離職、復職、在職、離職）。
// 開始前 E2E 那一套的資料重設成種子資料（./base.js），老闆的帳號是種子裡的；新增的員工這一支自己建。
// 後台掛在 /admin（前台在 /）：網址都從 /admin 開始。
import { test, expect } from './base.js'

const BOSS = { username: 'boss', password: 'boss1234' } // seed_demo 灌的示範帳號，只在本機
const NEW = { name: '阿哲', username: 'azhe', password: 'azhe-pass-1234' } // 種子裡沒有他，這一支新增

async function login(page, { username, password }) {
  await page.goto('/admin/login')
  await page.getByLabel('帳號').fill(username)
  await page.getByLabel('密碼').fill(password)
  await page.getByRole('button', { name: '登入' }).click()
}

// 另開一個瀏覽器視窗登入（不動老闆那個視窗），回登進去了沒有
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

// 員工列表上這個人的那一列（先用帳號搜尋，狀態選「全部」才看得到離職的）
async function rowOf(page) {
  await page.getByLabel('在職狀態').click()
  await page.getByRole('option', { name: '全部' }).click()
  await page.getByPlaceholder('名字或帳號').fill(NEW.username)
  await page.getByPlaceholder('名字或帳號').press('Enter')
  const row = page.getByRole('row').filter({ hasText: NEW.username })
  await expect(row).toHaveCount(1)
  return row
}

// 那一列「狀態」那一格（欄位順序：名字、帳號、角色、狀態、操作）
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
