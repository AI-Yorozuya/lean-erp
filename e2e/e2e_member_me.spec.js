import { test, expect } from './base.js'

const NEW = { name: '小林', email: 'xiaolin@example.com', password: 'xiaolin-pass-1234' }
const SEED = { name: '阿明', email: 'aming@example.com' }

const field = (page, label) => page.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd')

test('權限｜我的資料：會員只看自己的', async ({ page }) => {
  await test.step('訪客打開首頁，按上面的「註冊」 → 看到註冊頁', async () => {
    await page.goto('/')
    await page.getByRole('navigation', { name: '主選單' }).getByRole('link', { name: '註冊' }).click()
    await expect(page.getByRole('heading', { name: '註冊' })).toBeVisible()
  })

  await test.step(`填名字 ${NEW.name}、Email、密碼，按「註冊」 → 到我的資料，名字是 ${NEW.name}、Email 是 ${NEW.email}`, async () => {
    await page.getByLabel('名字').fill(NEW.name)
    await page.getByLabel('Email').fill(NEW.email)
    await page.getByLabel('密碼').fill(NEW.password)
    await page.getByRole('button', { name: '註冊' }).click()
    await expect(page.getByRole('heading', { name: '我的資料' })).toBeVisible()
    await expect(field(page, '名字')).toHaveText(NEW.name)
    await expect(field(page, 'Email')).toHaveText(NEW.email)
  })

  await test.step('按「登出」 → 回到首頁，上面又是「註冊」「登入」', async () => {
    await page.getByRole('button', { name: '登出' }).click()
    await expect(page.getByRole('heading', { name: '歡迎光臨' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: '主選單' }).getByRole('link', { name: '登入' })).toBeVisible()
  })

  await test.step('沒登入直接打我的資料的網址 → 被帶到登入頁', async () => {
    await page.goto('/me')
    await expect(page.getByRole('heading', { name: '登入' })).toBeVisible()
  })

  await test.step(`用 ${NEW.email} 和密碼登入 → 到我的資料，看到的是自己的，不是別的會員（${SEED.name}）的`, async () => {
    await page.getByLabel('Email').fill(NEW.email)
    await page.getByLabel('密碼').fill(NEW.password)
    await page.getByRole('button', { name: '登入' }).click()
    await expect(page.getByRole('heading', { name: '我的資料' })).toBeVisible()
    await expect(field(page, '名字')).toHaveText(NEW.name)
    await expect(field(page, 'Email')).toHaveText(NEW.email)
    await expect(page.getByText(SEED.email)).toHaveCount(0)
  })

  await test.step('會員登入著，直接打後台員工列表的網址 → 被帶到後台的登入頁，看不到員工列表', async () => {
    await page.goto('/admin/employees')
    await expect(page).toHaveURL(/\/admin\/login/)
    await expect(page.getByLabel('帳號')).toBeVisible()
    await expect(page.getByRole('heading', { name: '員工列表' })).toHaveCount(0)
  })

  await test.step('後台的資料（員工、會員名單）也打不到：當他沒登入', async () => {
    expect((await page.request.get('/api/v1/employees')).status()).toBe(401)
    expect((await page.request.get('/api/v1/members')).status()).toBe(401)
  })

  await test.step('回前台 → 還是登入的會員，我的資料照樣看得到', async () => {
    await page.goto('/me')
    await expect(field(page, 'Email')).toHaveText(NEW.email)
  })
})
