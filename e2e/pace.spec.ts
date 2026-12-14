import { choose } from './controls'
import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('speech speed and model-specific errors follow the selected clip', async ({ page }) => {
  await page.goto('/#/clips')
  await page.getByRole('link', { name: 'Speed vs. errors' }).click()
  await expect(page.getByRole('radio')).toHaveCount(50)
  await expect(page.locator('.pace-values')).toContainText('10.43% mean WER')
  await expect(page.locator('.pace-open')).toContainText('2 of 10 models exact')
  await expect(page.locator('.pace-halves')).toContainText('8.66%')
  await expect(page.locator('.pace-halves')).toContainText('9.69%')
  await expect(page.getByLabel('Recording', { exact: true })).toHaveText('Take your time')
  const worst = page.getByRole('radio', { name: /The incubator, 111 words per minute/ })
  await worst.click()
  await expect(worst).toBeChecked()
  await expect(page.locator('.pace-values')).toContainText('44.29% mean WER')
  await expect(page.locator('video')).toHaveAttribute('poster', /incubator\.webp$/)
  await button(page, 'Play').click()
  await expect(page.locator('video')).toHaveAttribute('src', /incubator\.mp4$/)
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.5)
  await choose(page, 'Chart model', 'Scribe v2')
  await expect(page.locator('.pace-edits')).toContainText('Exact match')
  await expect(page.locator('.pace-halves')).toContainText('4.63%')
  await expect(page.locator('.pace-halves')).toContainText('5.08%')
  await button(page, 'Highest error rate').click()
  await expect(page.locator('video')).toHaveAttribute('poster', /cs-round\.webp$/)
  await expect(page.locator('.pace-edits')).toContainText('3 errors')
  await expect(page.locator('.pace-edits .changes')).toBeVisible()
  await expect(page).toHaveURL(/#\/speed\?model=elevenlabs%2Fscribe-v2&clip=cs-round$/)
  await page.reload()
  await expect(page.getByLabel('Recording', { exact: true })).toHaveText('A round of CS')
  await expect(page.getByLabel('Chart model')).toHaveText('Scribe v2')
  await page.getByRole('link', { name: 'Compare transcripts' }).click()
  await expect(page).toHaveURL(/#\/clips\/cs-round\?model=elevenlabs%2Fscribe-v2$/)
  await expect(page.locator('.predictions .pinned')).toContainText('Scribe v2')
})

test('chart works from the keyboard, fits narrow screens and keeps dense points clear', async ({
  page,
}) => {
  await page.goto('/#/speed')
  const radio = page.getByRole('radio', { checked: true })
  await radio.press('ArrowLeft')
  await expect(page.getByLabel('Recording', { exact: true })).not.toHaveText('Take your time')
  await radio.press('ArrowRight')
  await expect(page.getByLabel('Recording', { exact: true })).toHaveText('Take your time')
  await choose(page, 'Chart model', 'Scribe v2')
  await choose(page, 'Recording', 'The incubator')
  await expect(page.locator('.plot-label')).toContainText('The incubator')
  for (const width of [320, 390, 875, 1280]) {
    await page.setViewportSize({ width, height: 820 })
    await page.evaluate(() => document.fonts.ready)
    await expect
      .poll(() =>
        page.evaluate(() => {
          if (document.documentElement.scrollWidth > innerWidth + 1) return 'overflow'
          const box = document.querySelector('.plot-label')!.getBoundingClientRect()
          const plot = document.querySelector('.plot')!.getBoundingClientRect()
          if (
            box.left < plot.left - 1 ||
            box.right > plot.right + 1 ||
            box.top < plot.top - 7 ||
            box.bottom > plot.bottom + 3
          )
            return 'outside chart'
          return [...document.querySelectorAll('.dot-input')].some((el) => {
            const d = el.getBoundingClientRect()
            return (
              d.bottom > box.top && d.top < box.bottom && d.left < box.right && d.right > box.left
            )
          })
            ? 'covered points'
            : 'ok'
        }),
      )
      .toBe('ok')
  }
})
