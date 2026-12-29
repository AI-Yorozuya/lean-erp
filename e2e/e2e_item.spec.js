import { test, expect } from './base.js'

const SALES = { username: 'xiaomei', password: 'xiaomei1234' }
const NEW = { name: '測試支架', code: 'TEST-9', spec: 'SUS304 2.0t T-900', category: '鈑金', unit: '組' }

test('流程｜品項', async ({ page }) => {
  const rowOf = (name) => page.getByRole('row').filter({ hasText: name })
  const openQuote = async () => {
    await page.goto('/quotes/new')
    await page.getByLabel('客戶').click()
    await page.getByRole('button', { name: '範例機械有限公司' }).click()
  }

  await test.step('業務登入，從側欄按「品項」 → 看到品項列表', async () => {
    await page.goto('/login')
    await page.getByLabel('帳號').fill(SALES.username)
    await page.getByLabel('密碼').fill(SALES.password)
    await page.getByRole('button', { name: '登入' }).click()
    await page.getByRole('link', { name: '品項' }).click()
    await expect(page.getByRole('heading', { name: '品項列表' })).toBeVisible()
  })

  await test.step('按「新增品項」，料號填別人用過的 DEMO-001，按「儲存」 → 看到「這個料號已經有別的品項在用」', async () => {
    await page.getByRole('button', { name: '新增品項' }).click()
    const dlg = page.getByRole('dialog', { name: '新增品項' })
    await dlg.getByLabel('品名').fill(NEW.name)
    await dlg.getByLabel('料號').fill('DEMO-001')
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(dlg.getByText('這個料號已經有別的品項在用')).toBeVisible()
  })

  await test.step(`料號改成 ${NEW.code}，填完其他欄，按「儲存」 → 列表多一列 ${NEW.name}`, async () => {
    const dlg = page.getByRole('dialog', { name: '新增品項' })
    await dlg.getByLabel('料號').fill(NEW.code)
    await dlg.getByLabel('規格').fill(NEW.spec)
    await dlg.getByLabel('分類').fill(NEW.category)
    await dlg.getByLabel('單位').fill(NEW.unit)
    await dlg.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    for (const text of Object.values(NEW)) await expect(rowOf(NEW.name)).toContainText(text)
  })

  const openItem = async () => {
    await openQuote()
    await page.getByRole('button', { name: '新增品項' }).click()
  }
  const dlg = page.getByRole('dialog', { name: '新增品項' })
  const lineOf = (i) => page.locator('.item-table .table-body').getByRole('row').nth(i - 1)

  await test.step('新增報價單，按「新增品項」，品名打「測試」，選跳出來的品項 → 規格、單位都帶出來，游標跳到數量', async () => {
    await openItem()
    await expect(dlg.getByLabel('品名')).toBeFocused()
    await dlg.getByLabel('品名').fill('測試')
    await page.getByRole('option', { name: NEW.name }).click()
    await expect(dlg.getByLabel('品名')).toHaveValue(NEW.name)
    await expect(dlg.getByLabel('規格')).toHaveValue(NEW.spec)
    await expect(dlg.getByLabel('單位')).toHaveValue(NEW.unit)
    await expect(dlg.getByLabel('數量')).toBeFocused()
  })

  await test.step('單價填 45.5 加入，在表格上把數量改成 100，儲存、送出 → 狀態變「已送出」', async () => {
    await dlg.getByLabel('單價').fill('45.5')
    await dlg.getByRole('button', { name: '加入', exact: true }).click()
    await page.getByLabel('第 1 項數量').fill('100')
    await expect(lineOf(1)).toContainText('$4,550')
    await page.getByRole('button', { name: '儲存' }).click()
    await expect(page.getByText('已儲存')).toBeVisible()
    await page.getByRole('button', { name: '送出' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '送出' }).click()
    await expect(page.getByText('已送出', { exact: true }).first()).toBeVisible()
  })

  await test.step('品名打分類「鋁料」 → 選得到示範上軌，沒有示範清玻；選了 → 品名和規格帶出來，游標在長度', async () => {
    await openItem()
    await dlg.getByLabel('品名').fill('鋁料')
    await expect(page.getByRole('option').filter({ hasText: '示範上軌' })).toBeVisible()
    await expect(page.getByRole('option').filter({ hasText: '示範清玻' })).toHaveCount(0)
    await page.getByRole('option').filter({ hasText: '示範上軌' }).click()
    await expect(dlg.getByLabel('品名')).toHaveValue('示範上軌')
    await expect(dlg.getByLabel('規格')).toHaveValue('鋁本色')
    await expect(dlg.getByLabel('長', { exact: true })).toBeFocused()
  })

  await test.step('加入後按「編輯」，改選示範固定座 → 那一列換成示範固定座，還是只有一項', async () => {
    await dlg.getByLabel('長', { exact: true }).fill('1000')
    await dlg.getByRole('button', { name: '加入', exact: true }).click()
    await expect(lineOf(1)).toContainText('示範上軌')
    await page.getByRole('button', { name: '編輯第 1 項' }).click()
    const edit = page.getByRole('dialog', { name: '編輯品項' })
    await edit.getByLabel('品名').fill('示範固定座')
    await page.getByRole('option', { name: '示範固定座' }).click()
    await edit.getByLabel('單價').fill('450')
    await edit.getByRole('button', { name: '確定' }).click()
    await expect(lineOf(1)).toContainText('示範固定座')
    await expect(lineOf(2)).toHaveCount(0)
  })

  await test.step(`同一個客戶再開一張，品名打料號 ${NEW.code}，按 Enter → 看到上次報 45.5 元、100 組；單價還是空的`, async () => {
    await openItem()
    await dlg.getByLabel('品名').fill(NEW.code)
    await expect(page.getByRole('option', { name: NEW.name })).toBeVisible()
    await dlg.getByLabel('品名').press('Enter')
    await expect(dlg.getByLabel('品名')).toHaveValue(NEW.name)
    await expect(dlg.getByText('上次報這個客戶 45.50 元，100 組')).toBeVisible()
    await expect(dlg.getByLabel('單價')).toHaveValue('')
  })

  await test.step('按「帶入」 → 單價變成 45.50', async () => {
    await dlg.getByRole('button', { name: '帶入' }).click()
    await expect(dlg.getByLabel('單價')).toHaveValue('45.50')
  })

  await test.step('按「加入，再加一項」 → 表格有一項，對話框清空；直接打「臨時墊片」不用建檔也能填，按「存成品項」 → 看到「已存成品項」', async () => {
    await dlg.getByRole('button', { name: '加入，再加一項' }).click()
    await expect(dlg.getByLabel('品名')).toHaveValue('')
    await expect(dlg.getByLabel('品名')).toBeFocused()
    await dlg.getByLabel('品名').fill('臨時墊片')
    await dlg.getByLabel('規格').fill('T-901')
    await dlg.getByRole('button', { name: '存成品項' }).click()
    await expect(page.getByText('已存成品項')).toBeVisible()
    await expect(dlg.getByRole('button', { name: '存成品項' })).toHaveCount(0)
    await dlg.getByRole('button', { name: '取消' }).click()
    await expect(lineOf(1)).toContainText(NEW.name)
  })

  await test.step(`報價單不儲存，回品項列表，看得到「臨時墊片」；把 ${NEW.name} 停用 → 列表上不見了`, async () => {
    await page.getByRole('link', { name: '品項' }).click()
    await page.getByRole('dialog', { name: '還沒儲存' }).getByRole('button', { name: '不儲存，離開' }).click()
    await expect(rowOf('臨時墊片')).toContainText('T-901')
    await rowOf(NEW.name).getByRole('button', { name: '停用' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '停用' }).click()
    await expect(page.getByText(`${NEW.name} 停用了`)).toBeVisible()
    await expect(rowOf(NEW.name)).toHaveCount(0)
  })

  await test.step(`再開一張報價單，品名打「T-90」 → 只跳出「臨時墊片」，選不到 ${NEW.name}`, async () => {
    await openItem()
    await dlg.getByLabel('品名').fill('T-90')
    await expect(page.getByRole('option')).toHaveCount(1)
    await expect(page.getByRole('option')).toContainText('臨時墊片')
  })
})
