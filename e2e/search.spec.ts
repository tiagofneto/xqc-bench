import { choose } from './controls'
import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import answers from '../results/responses.json' with { type: 'json' }

test('a search result opens the matching response in context', async ({ page, browserName }) => {
  await page.goto('/#/clips')
  const field = page.getByRole('searchbox')
  await field.fill('Icebreaker Xavier')
  const result = page.locator('.library-entry')
  await expect(result).toHaveCount(1)
  await expect(result.locator('.excerpt-name')).toHaveText('Whisper Large V3')
  await expect(result.locator('mark')).toHaveText('Icebreaker Xavier')
  if (browserName === 'chromium')
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await result.click()
  const rows = page.locator('.predictions li')
  const first = rows.first()
  await expect(first).toContainText('Whisper Large V3')
  await expect(first.locator('mark')).toHaveText('Icebreaker Xavier')
  await expect(page.locator('.transcript-search')).toContainText('1 match')
  const raw = answers.predictions.find(
    (p) => p.model === 'openai/whisper-large-v3' && p.clip === 'cursive',
  )!.text
  expect(await first.locator('.raw').textContent()).toBe(raw)
  await page.getByRole('button', { name: 'Word edits' }).click()
  await expect(first).toContainText('Whisper Large V3')
  await page.getByRole('link', { name: 'Clear search' }).click()
  await expect(page).toHaveURL(/#\/clips\/cursive\?edits=1$/)
  await expect(page.getByRole('button', { name: 'Word edits' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(first).toContainText('Universal-3.6 Pro')
  await page.goBack()
  await expect(page.locator('.transcript-search')).toBeVisible()
  await page.goBack()
  await expect(field).toHaveValue('Icebreaker Xavier')
})

test('search respects reference text, unscored clips, intentional pins and a small viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/#/clips?q=cursive')
  const field = page.getByRole('searchbox')
  const result = page.locator('.library-entry')
  await expect(result.locator('.excerpt-name')).toHaveText('Reference')
  await expect(result.locator('.entry-excerpt mark')).toHaveText('cursive')
  await field.fill('干什么')
  await expect(result.locator('.entry-excerpt mark')).toHaveText('干什么')
  await expect(result).toContainText('On the roof')
  await expect(result).toContainText('Unscored')
  await expect(result).toContainText('Scribe v2')
  await field.fill('the')
  await choose(page, 'Sort clips', 'Fastest speech')
  expect(await page.locator('.entry-excerpt').count()).toBeGreaterThan(10)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.goto('/#/clips/cursive?q=icebreaker&model=elevenlabs%2Fscribe-v2')
  const rows = page.locator('.predictions li')
  await expect(rows.first()).toContainText('Scribe v2')
  await expect(page.locator('.transcript-search')).toContainText('4 matches')
  await expect(rows.locator('mark')).toHaveCount(4)
  for (let i = 1; i <= 4; i++) await expect(rows.nth(i).locator('mark')).toHaveText(/icebreaker/i)
  await expect(page.locator('.predictions li')).toHaveCount(10)
  await page.getByRole('link', { name: 'Clear search' }).click()
  await expect(page.locator('.predictions mark')).toHaveCount(0)
  await expect(rows.first()).toContainText('Scribe v2')
  await expect(rows.first()).toHaveClass('pinned')
})
