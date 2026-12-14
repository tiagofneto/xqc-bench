import { expect, test, type Locator } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import clips from '../data/clips.json' with { type: 'json' }
import features from '../data/features.json' with { type: 'json' }
import contexts from '../data/exchanges.json' with { type: 'json' }

// The quick media test checks the first frame. Exercise every player through
// actual end-of-stream here. Use normal speed without clock mocks or seeks.
test.use({ trace: 'off' })

async function finish(media: Locator, ms: number) {
  await expect(media).toHaveJSProperty('ended', true, { timeout: ms + 10000 })
  const stats = await media.evaluate((m: HTMLMediaElement) => ({
    muted: m.muted,
    rate: m.playbackRate,
    position: m.currentTime,
    length: m.duration,
    failure: m.error?.message,
  }))
  expect(stats.failure).toBeUndefined()
  expect(stats.muted).toBe(false)
  expect(stats.rate).toBe(1)
  expect(Math.abs(stats.position - stats.length)).toBeLessThan(0.06)
  expect(Math.abs(stats.length - ms / 1000)).toBeLessThan(0.06)
}

for (const { id, startMs, endMs } of clips) {
  for (const kind of ['video', 'audio']) {
    test(id + ' · ' + kind, async ({ page }) => {
      await page.goto('#/clips/' + id)
      const player = page.locator('.clip-focus .player')
      if (kind === 'audio') await player.getByRole('button', { name: 'WAV', exact: true }).click()
      await player.getByRole('button', { name: 'Play', exact: true }).click()
      await finish(player.locator(kind), endMs - startMs)
      await expect(player.getByRole('button', { name: 'Replay', exact: true })).toBeVisible()
    })
  }
}

for (const [id, info] of Object.entries(contexts)) {
  test(id + ' · context', async ({ page }) => {
    await page.goto('#/clips/' + id)
    await page.getByRole('button', { name: 'Hear context' }).click()
    await finish(page.getByRole('dialog').locator('audio'), info.endMs - info.startMs)
  })
}

for (const [index, { id }] of features.entries()) {
  test(id + ' · featured', async ({ page }) => {
    await page.goto('#/')
    for (let i = 0; i < index; i++)
      await page.getByRole('button', { name: 'Next featured clip' }).click()
    const { endMs, startMs } = clips.find((clip) => clip.id === id)!
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await finish(page.locator('.feature video[src$="/' + id + '.mp4"]'), endMs - startMs)
    await expect(page.getByRole('link', { name: 'Compare transcripts' })).toBeVisible()
  })
}

if (existsSync(join(process.env.XQC_PLAY_FOLDER || 'dist', 'overview/film.mp4'))) {
  test('overview film', async ({ page }) => {
    test.setTimeout(60_000)
    await page.goto('#/')
    await page.getByRole('button', { name: /Watch film/ }).click()
    await finish(page.locator('dialog video'), 42_000)
  })
}
