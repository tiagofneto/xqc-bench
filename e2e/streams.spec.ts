import { test, expect, type Locator, type Page } from '@playwright/test'
import { clips, sha256 } from '../scripts/dataset'
import { existsSync } from 'node:fs'

function button(player: Page | Locator, name: string) {
  return player.getByRole('button', { name, exact: true })
}
function moving(video: Locator) {
  return expect
    .poll(() => video.evaluate((v: HTMLMediaElement) => v.currentTime))
    .toBeGreaterThan(0.06)
}

test('choose video on the first play and keep it through a network change', async ({ page }) => {
  const transfers = new Set<string>()
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname
    if (path.endsWith('.mp4')) transfers.add(path)
  })
  await page.goto('/#/')
  const player = page.locator('.feature .player')
  const video = player.locator('video')
  await expect(video).toBeVisible()
  await expect(video).not.toHaveAttribute('src')
  expect(transfers.size).toBe(0)
  async function report(downlink: number) {
    await page.evaluate((downlink) => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { downlink } })
    }, downlink)
  }
  await report(1.55)
  await button(player, 'Play').click()
  await moving(video)
  await button(player, 'Pause').click()
  await report(8)
  await button(player, 'Play').click()
  await expect(video).toHaveJSProperty('paused', false)
  const compact = '/streams/featured/vod-review.mp4'
  await expect(video).toHaveAttribute('src', '.' + compact)
  expect([...transfers]).toEqual([compact])

  await page.goto('/#/clips/rooftop')
  await button(page, 'Play').click()
  const fresh = page.locator('.player video')
  await moving(fresh)
  await expect(fresh).toHaveAttribute('src', './media/rooftop.mp4')
  expect([...transfers]).toEqual([compact, '/media/rooftop.mp4'])
})

test('save-data leaves the benchmark WAV intact and works with timestamp links', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true, downlink: 10 } })
  })
  await page.goto('/#/clips/rooftop?at=520')
  const player = page.locator('.clip-focus .player')
  const video = player.locator('video')
  const source = './streams/media/rooftop.mp4'
  await expect(video).toHaveAttribute('src', source)
  await expect
    .poll(() => video.evaluate((v: HTMLMediaElement) => v.currentTime))
    .toBeCloseTo(0.52, 1)
  await player.getByRole('button', { name: /Speed 1×/ }).click()
  await button(player, 'WAV').click()
  const audio = player.locator('audio')
  await button(player, 'Play').click()
  await moving(audio)
  const wav = await page.request.get(await audio.evaluate((v: HTMLMediaElement) => v.currentSrc))
  expect(sha256(await wav.body())).toBe(clips.find((clip) => clip.id === 'rooftop')!.sha256)
  await button(player, 'Video').click()
  await expect(video).toHaveAttribute('src', source)
  await button(player, 'Play').click()
  await expect(video).toHaveJSProperty('paused', false)
  await expect(video).toHaveJSProperty('playbackRate', 0.75)
  await page.goto('/#/clips/cursive')
  await button(player, 'Play').click()
  await moving(video)
  await expect(video).toHaveAttribute('src', './media/cursive.mp4')
})

if (existsSync('dist/overview/compact.mp4'))
  test('the compact film preserves timing and captions', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g' } })
    })
    await page.goto('/')
    await page.getByRole('button', { name: /Watch film/ }).click()
    const film = page.getByRole('dialog')
    const video = film.locator('video')
    await expect(video).toHaveAttribute('src', './overview/compact.mp4')
    await expect(video).toHaveAttribute('poster', './overview/poster.webp')
    await moving(video)
    await expect(video).toHaveJSProperty('duration', 42)
    await button(film, 'English captions').click()
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].mode))
      .toBe('showing')
  })

test('no network information uses the original video', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: undefined })
  })
  await page.goto('/#/clips/take-your-time')
  await button(page, 'Play').click()
  const video = page.locator('.player video')
  await moving(video)
  await expect(video).toHaveAttribute('src', './media/take-your-time.mp4')
})
