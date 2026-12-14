import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('a late video play event cannot put the paused WAV fallback into playback state', async ({
  page,
}) => {
  await page.goto('/#/clips/rooftop')
  await page.locator('video').evaluate((video) => {
    video.dispatchEvent(new Event('error'))
    video.dispatchEvent(new Event('play'))
  })
  await expect(page.getByText('Audio fallback')).toBeVisible()
  await expect(page.locator('audio')).toHaveJSProperty('paused', true)
  await expect(button(page, 'Play')).toBeVisible()
  await button(page, 'Play').click()
  await expect(button(page, 'Pause')).toBeVisible()
})

test('the featured clip suggests its own results after playback, and the unscored link filters the library', async ({
  page,
}) => {
  await page.goto('/')
  const feature = page.getByRole('region', { name: 'Featured clips' })
  const start = feature.getByRole('link')
  const target = await start.getAttribute('href')
  await expect(start).toHaveText('Watching himself')
  await button(page, 'Play').click()
  await expect(button(page, 'Replay')).toBeVisible({ timeout: 15000 })
  const compare = feature.getByRole('link', { name: 'Compare transcripts' })
  await expect(compare).toHaveAttribute('href', target!)
  await compare.click()
  await expect(page.getByRole('heading', { name: 'Watching himself' })).toBeVisible()
  await expect(page.locator('.predictions li')).toHaveCount(10)
  await page.goBack()
  await expect(feature.getByRole('link')).toHaveText('Watching himself')
  await page.getByRole('link', { name: '10 unscored' }).click()
  await expect(page).toHaveURL(/#\/clips\?view=unscored$/)
  await expect(page.locator('a[href^="#/clips/"]')).toHaveCount(10)
})

test('on a phone the same controls follow the transcripts and can return to the picture', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/clips/twitch-account')
  await page.evaluate(() => document.fonts.ready)
  const rows = page.locator('.predictions li')
  await expect(rows.first()).toBeInViewport()
  await expect(rows.last()).not.toBeInViewport()
  const back = button(page, 'Back to clip')
  await expect(back).toHaveCount(0)
  await button(page, 'Word edits').click()
  await rows.nth(1).evaluate((row) => row.scrollIntoView())
  await expect(back).toBeInViewport()
  const scrollY = await page.evaluate(() => window.scrollY)
  await button(page, 'Speed 1×. Change playback speed').click()
  await button(page, 'Play').click()
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.1)
  await button(page, 'Pause').click()
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY)
  const now = await page
    .locator('video')
    .evaluate((v: HTMLVideoElement) => [v.currentTime, v.playbackRate])
  expect(now[1]).toBe(0.75)
  await back.click()
  await expect(back).toHaveCount(0)
  await expect(page.locator('video')).toBeInViewport()
  expect(
    await page.locator('video').evaluate((v: HTMLVideoElement) => [v.currentTime, v.playbackRate]),
  ).toEqual(now)
  await button(page, 'WAV').click()
  await rows.nth(6).evaluate((row) => row.scrollIntoView())
  await expect(back).toBeInViewport()
  await button(page, 'Play').click()
  await expect
    .poll(() => page.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(now[0])
  await button(page, 'Pause').click()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.locator('footer').getByRole('link', { name: 'GitHub' })).toBeInViewport()
  const covered = await page.evaluate(
    () =>
      document.querySelector('.foot .wrap')!.getBoundingClientRect().bottom >
      document.querySelector('.player-controls')!.getBoundingClientRect().top,
  )
  expect(covered).toBeFalsy()
  await page.setViewportSize({ width: 1190, height: 840 })
  await expect(back).toHaveCount(0)
  await expect(page.locator('.detail-grid > .transcripts')).toBeVisible()
  await expect(button(page, 'Video')).toBeVisible()
  await expect(button(page, 'Word edits')).toHaveAttribute('aria-pressed', 'true')
  await page.setViewportSize({ width: 320, height: 698 })
  await expect(page.locator('.clip-focus .transcripts')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('a failed WAV can retry without losing the clip or its speed', async ({ page }) => {
  let interrupted = true
  // The WAV can start loading metadata as soon as the user switches players.
  let failRequest!: () => void
  const gate = new Promise<void>((resolve) => {
    failRequest = resolve
  })
  await page.route('**/*.wav', async (route) => {
    await gate
    return interrupted ? route.abort() : route.continue()
  })
  await page.goto('/#/clips/take-your-time')
  await button(page, 'WAV').click()
  await button(page, 'Speed 1×. Change playback speed').click()
  await button(page, 'Play').click()
  failRequest()
  await expect(page.getByRole('alert')).toContainText('Audio could not be loaded.')
  interrupted = false
  await button(page, 'Try again').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  const audio = page.locator('audio')
  await expect
    .poll(() => audio.evaluate((m: HTMLAudioElement) => m.currentTime))
    .toBeGreaterThan(0.1)
  await expect(audio).toHaveJSProperty('playbackRate', 0.75)
  await expect(page.locator('h1')).toHaveText('Take your time')
})
