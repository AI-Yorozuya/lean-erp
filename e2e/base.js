import { test as base, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { compose, PROJECT } from './stack.js'

export function resetData() {
  try {
    execFileSync('docker', compose('exec', '-T', 'backend', 'lean-backend', 'e2e-reset'), { stdio: 'pipe' })
  } catch (e) {
    throw new Error(`E2E 開始前重設資料沒成功（compose 專案 ${PROJECT}）：${String(e.stderr || e.message).slice(-300)}`, { cause: e })
  }
}

export const test = base.extend({
  resetToSeed: [async ({}, use) => { resetData(); await use() }, { auto: true }],
})
export async function addItem(page, values, { choose = false, pricing = '' } = {}) {
  await page.getByRole('button', { name: '新增品項' }).click()
  const dlg = page.getByRole('dialog', { name: '新增品項' })
  const { 品名, ...rest } = values
  await dlg.getByLabel('品名').fill(品名)
  if (choose) await page.getByRole('option', { name: 品名 }).click()
  if (pricing) {
    await dlg.getByLabel('計價方式').click()
    await page.getByRole('option', { name: pricing, exact: true }).click()
  }
  for (const [label, value] of Object.entries(rest)) await dlg.getByLabel(label, { exact: true }).fill(value)
  await dlg.getByRole('button', { name: '加入', exact: true }).click()
  await expect(dlg).toHaveCount(0)
}
export { expect }
