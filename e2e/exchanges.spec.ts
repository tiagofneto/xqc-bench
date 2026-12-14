import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import recordings from '../data/exchanges.json' with { type: 'json' }
import clips from '../data/clips.json' with { type: 'json' }

test('listen to the surrounding exchange, jump to the isolated part and return to the original player', async ({
  page,
  browserName,
}) => {
  await page.goto('/#/clips/cursive')
  const main = page.locator('.clip-focus .player')
  const trigger = page.getByRole('button', { name: 'Hear context' })
  const dialog = page.getByRole('dialog', { name: 'Speaking in cursive' })
  const video = main.locator('video')
  await main.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(main.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await trigger.click()
  await expect(video).toHaveJSProperty('paused', true)
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Benchmark clip · 3.58–7.30s')
  await expect(dialog.getByRole('link')).toHaveAttribute(
    'href',
    'https://www.youtube.com/watch?v=iu1mnx8G7xM&t=14s',
  )
  const audio = dialog.locator('audio')
  await expect(audio).toHaveAttribute('src', './exchanges/cursive.wav')
  await expect(audio).toHaveJSProperty('duration', 12.02)
  await expect(dialog.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: /Speed 1×/ }).click()
  await dialog.getByRole('button', { name: 'From 3.58s' }).click()
  await expect(audio).toHaveJSProperty('playbackRate', 0.75)
  await expect
    .poll(() => audio.evaluate((e: HTMLAudioElement) => e.currentTime))
    .toBeGreaterThan(3.57)
  await dialog.getByRole('button', { name: 'Play all' }).click()
  await expect.poll(() => audio.evaluate((e: HTMLAudioElement) => e.currentTime)).toBeLessThan(3)
  if (browserName === 'chromium')
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('audio')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await main.getByRole('button', { name: 'WAV', exact: true }).click()
  await expect(main.locator('audio')).toHaveAttribute('src', /cursive-[^/]+\.wav/)
  await trigger.click()
  await dialog.getByRole('button', { name: 'Close context' }).click()
  await expect(page.locator('audio')).toHaveCount(1)
  await expect(main.locator('audio')).toHaveJSProperty('paused', true)
})

test('all supplementary WAVs resolve from nested paths and unscored clips stay outside the scores', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 320, height: 680 })
  for (const [id, row] of Object.entries(recordings)) {
    const clip = clips.find((c) => c.id === id)!
    await page.goto('/#/clips/' + id)
    await page.getByRole('button', { name: 'Hear context' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('audio')).toHaveAttribute('src', './exchanges/' + id + '.wav')
    await expect(dialog.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    await expect(dialog.locator('.source-segment')).toBeVisible()
    await expect(dialog).toBeInViewport({ ratio: 0.99 })
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
    if (clip.reference === null) await expect(dialog).toContainText('This clip remains unscored.')
    if (row.source !== clip.source) {
      await expect(dialog).toContainText('Alternate source')
      await expect(dialog).toContainText('Same passage')
      await expect(dialog.getByRole('link')).toHaveAttribute('href', new RegExp(row.source))
    }
    await dialog.getByRole('button', { name: 'Close context' }).click()
    await expect(dialog).toHaveCount(0)
    if (clip.reference === null)
      await expect(page.locator('.predictions .perfect,.predictions .edit-count')).toHaveCount(0)
  }
  await page.goto('/#/clips/vod-review')
  await expect(page.getByRole('heading', { name: 'Watching himself' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hear context' })).toHaveCount(0)
})
