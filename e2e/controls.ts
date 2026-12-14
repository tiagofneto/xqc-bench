import { expect, type Page } from '@playwright/test'

export async function choose(page: Page, label: string, option: string) {
  const field = page.getByRole('combobox', { name: label, exact: true })
  await field.click()
  await page.getByRole('option', { name: option, exact: true }).click()
  await expect(field).toHaveText(option)
  await expect(field).toHaveAttribute('aria-expanded', 'false')
}
