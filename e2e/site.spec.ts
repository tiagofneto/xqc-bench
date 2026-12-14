import { choose } from './controls'
import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import clips from '../data/clips.json' with { type: 'json' }
import scorecard from '../results/scorecard.json' with { type: 'json' }
import { draw } from '../src/core/challenge'

const active = (page: Page, type: 'video' | 'audio' = 'video') =>
  page.waitForFunction(
    (tag) => {
      const m = document.querySelector<HTMLMediaElement>(tag)
      return !!m && !m.paused && m.currentTime > 0.08
    },
    type,
    { timeout: 10000 },
  )
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function noOverflow(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  const result = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ])
  expect(result[0]).toBeLessThanOrEqual(result[1] + 1)
}

test('the home title fits on two lines across the responsive breakpoints', async ({ page }) => {
  await page.goto('/')
  const heading = page.locator('.intro h1')
  await expect(heading).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 710, 711, 1111, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const lines = await heading.evaluate(
      (h) => h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight),
    )
    expect(lines, String(width)).toBeCloseTo(2, 1)
  }
})

test('a long optional model name fits in the comparison menu', async ({ page }) => {
  await page.goto('/#/models/elevenlabs/scribe-v2')
  const dropdown = page.getByRole('combobox', { name: 'Compare with' })
  await dropdown.locator('.select-value').evaluate((label) => {
    label.textContent = 'Nemotron 3.5 ASR Streaming Multilingual 0.6B'
  })
  for (const width of [320, 401, 420, 650, 735, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await noOverflow(page)
    const box = await dropdown.boundingBox()
    expect(box!.x + box!.width).toBeLessThan(width)
  }
})

test('leaderboard matches the scorecard and can be filtered and sorted', async ({ page }) => {
  const external = new Set<string>()
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') external.add(url.host)
  })
  await page.goto('/')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(scorecard.results.length)
  for (const [i, r] of scorecard.results.entries()) {
    await expect(rows.nth(i)).toContainText(r.name)
    await expect(rows.nth(i)).toContainText((r.wer * 100).toFixed(2) + '%')
  }
  await button(page, 'Word error rate').click()
  await expect(rows.first()).toContainText('Whisper Large V3 Turbo')
  await choose(page, 'Scored clips', 'Coding')
  await button(page, 'Word error rate').click()
  await expect(rows.first()).toContainText('MAI-Transcribe 2.5')
  await expect(rows.first()).toContainText('1.86%')
  await expect(page.getByText('Word error rate across 10 clips.', { exact: false })).toBeVisible()
  expect(external.size).toBe(0)
})

test('featured video plays, mutes, seeks and opens the correct clip', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Play').click()
  await active(page)
  await button(page, 'Pause').click()
  await button(page, 'Mute').click()
  expect(await page.locator('video').evaluate((v: HTMLVideoElement) => v.muted)).toBe(true)
  await button(page, 'Unmute').click()
  const seek = page.getByRole('slider', { name: 'Seek' })
  await seek.press('Home')
  await seek.press('ArrowRight')
  expect(Number(await seek.inputValue())).toBeCloseTo(0.25, 1)
  await button(page, 'Next featured clip').click()
  await expect(page.locator('video')).toHaveAttribute('poster', /take-your-time\.webp$/)
  await expect(page.locator('video')).not.toHaveAttribute('src')
  await page.getByRole('link', { name: 'Take your time' }).click()
  await expect(page).toHaveURL(/#\/clips\/take-your-time$/)
  await expect(page.getByText('454 wpm')).toBeVisible()
  await noOverflow(page)
})

test('search a literal model mistake, play audio, then reveal unscored outputs', async ({
  page,
}) => {
  await page.goto('/#/clips')
  const list = page.locator('.library-list li')
  await expect(list).toHaveCount(60)
  await button(page, 'Unscored 10').click()
  await expect(list).toHaveCount(10)
  await page.getByRole('searchbox').fill('barcelona')
  await expect(list).toHaveCount(1)
  await button(page, 'Play On the roof').click()
  await expect(button(page, 'Pause On the roof')).toBeVisible()
  await button(page, 'Pause On the roof').click()
  await page.getByRole('link', { name: /On the roof/ }).click()
  await expect(page.getByRole('heading', { name: 'Unscored clip' })).toBeVisible()
  await expect(page.locator('.predictions li')).toHaveCount(10)
  await expect(page.locator('.predictions')).toContainText("Guys, I'm going to Barcelona!")
  await expect(page.locator('.predictions')).toContainText('干什么？磨蹭什么呢？')
  await expect(page.locator('.predictions')).toContainText('Empty transcript')
  await expect(page.locator('.edit-count,.perfect')).toHaveCount(0)
  await expect(button(page, 'Word edits')).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('searchbox')).toHaveValue('barcelona')
  await page.getByRole('searchbox').fill('impossible phrase with no result')
  await button(page, 'Clear filters').click()
  await expect(list).toHaveCount(60)
  await choose(page, 'Sort clips', 'Fastest speech')
  await expect(list.first()).toContainText('454')
  await choose(page, 'Category', 'Coding')
  await expect(list).toHaveCount(10)
})

test('deep link, reference, edit alignment, playback rate, verified WAV, next clip', async ({
  page,
}) => {
  await page.goto('/#/clips/cursive')
  await expect(page.locator('.reference')).toContainText('I speak cursive')
  await expect(page.locator('.predictions .raw')).toHaveCount(10)
  await button(page, 'Word edits').click()
  const replacement = page.locator('.predictions li').first().locator('.replacement')
  await expect(replacement.locator('del')).toHaveText('cursive')
  await expect(replacement.locator('ins')).toHaveText('russian')
  await button(page, 'Speed 1×. Change playback speed').click()
  await button(page, 'Play').click()
  await active(page)
  expect(await page.locator('video').evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(0.75)
  await button(page, 'WAV').click()
  await button(page, 'Play').click()
  await active(page, 'audio')
  await expect(page.locator('video')).toHaveCount(0)
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.duration)).toBeCloseTo(
    3.72,
    2,
  )
  const wav = await page.locator('audio').evaluate((m: HTMLAudioElement) => m.currentSrc)
  const url = new URL(wav!, page.url())
  const response = await page.request.get(url.href)
  const hash = await import('node:crypto').then(async (c) =>
    c
      .createHash('sha256')
      .update(await response.body())
      .digest('hex'),
  )
  expect(hash).toEqual(clips.find((c) => c.id === 'cursive')!.sha256)
  await page.getByRole('link', { name: 'Next clip' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('One more streak')
  await expect(page.locator('audio')).toHaveCount(0)
})

test('a video failure offers the WAV instead', async ({ page }) => {
  await page.route('**/media/*.mp4', (r) => r.abort())
  await page.goto('/#/clips/rooftop')
  await button(page, 'Play').click()
  await expect(page.getByText('Audio fallback')).toBeVisible()
  await button(page, 'Play').click()
  await active(page, 'audio')
})

test('head-to-head recomputes the pair and pins both transcripts', async ({ page }) => {
  await page.goto('/#/models/elevenlabs/scribe-v2')
  await expect(page.locator('.model-stats')).toContainText('4.89%')
  await expect(page.locator('.comparison-note')).toContainText('1.82 percentage points lower')
  await choose(page, 'Scored clips', 'Coding')
  await choose(page, 'Compare with', 'Whisper Large V3 Turbo')
  await choose(page, 'Clip order', 'Largest edit gap')
  await expect(page.locator('.model-stats')).toContainText('3.72%')
  await expect(page.locator('.paired li')).toHaveCount(10)
  await page.getByRole('link', { name: /The code word/ }).click()
  const pinned = page.locator('.predictions .pinned')
  await expect(pinned).toHaveCount(2)
  await expect(pinned.first()).toContainText('Min Claude Rivacoda')
  await expect(pinned.nth(1)).toContainText('Whisper Large V3 Turbo')
  await expect(pinned.nth(1)).toContainText('Exact')
})

test('the same blind round produces a perfect score without leaking future answers', async ({
  page,
}) => {
  const challenge = draw(clips, 'feedcafe')
  await page.goto('/#/challenge/feedcafe')
  for (const [n, clip] of challenge.entries()) {
    await expect(page.getByText('Clip ' + (n + 1) + ' of 5')).toBeVisible()
    await expect(page.locator('video')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(clip.reference)
    await expect(button(page, 'Check answer')).toBeDisabled()
    if (!n) {
      await button(page, 'Play').click()
      await active(page, 'audio')
    }
    await page.getByRole('textbox').fill(clip.reference)
    await button(page, 'Check answer').click()
    await expect(page.getByText('Exact match', { exact: true })).toBeVisible()
    await button(page, n === 4 ? 'See results' : 'Next clip').click()
  }
  await expect(page.getByRole('heading', { name: 'Your results' })).toBeVisible()
  await expect(page.locator('.mine')).toContainText('0.00%')
  await expect(page.locator('.mine')).toContainText('5 / 5')
  await expect(page.locator('.small-row')).toHaveCount(12)
  await noOverflow(page)
  await page.getByRole('link', { name: 'Try another set' }).click()
  await expect(page).not.toHaveURL(/feedcafe/)
  await expect(page.getByRole('textbox')).toHaveValue('')
})

test('the worked example updates from actual predictions', async ({ page }) => {
  await page.goto('/#/methodology')
  await expect(page.locator('.example-result')).toContainText('3 errors ÷ 6 words = 50.0% WER')
  await choose(page, 'Example model', 'Scribe v2')
  await expect(page.locator('.example-result')).toContainText('0 errors ÷ 6 words = 0.0% WER')
  await button(page, 'Play clip').click()
  await expect(button(page, 'Pause')).toBeVisible()
  await button(page, 'Pause').click()
  await noOverflow(page)
})

test('all main views pass automated accessibility checks', async ({ page }) => {
  test.setTimeout(120000)
  for (const example of [
    '',
    'clips',
    'clips/rooftop',
    'clips/cursive',
    'methodology',
    'speed',
    'challenge/feedcafe',
    'models/elevenlabs/scribe-v2',
  ]) {
    await page.goto('/#/' + example)
    await page.locator('h1').waitFor()
    if (example === 'clips/cursive') await button(page, 'Word edits').click()
    await expect(page.locator('select, [download]')).toHaveCount(0)
    if (example === 'clips') await page.getByRole('combobox', { name: 'Category' }).click()
    await noOverflow(page)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const issues = result.violations.map((v) => [
      v.id,
      v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
    ])
    expect.soft(issues, example).toEqual([])
  }
})

test('caption links seek before first play and after replay, and follow the WAV', async ({
  page,
}) => {
  await page.goto('/#/clips/take-your-time')
  const phrase = page.locator('.phrases a')
  const subtitles = page.locator('.subtitles')
  const marked = page.locator('.phrases [aria-current=time]')
  await expect(phrase).toHaveCount(5)
  await expect(subtitles).toHaveCount(0)
  await expect(marked).toHaveCount(0)
  await button(page, 'Reference captions').click()
  await expect(subtitles).toContainText('do your thing')
  await button(page, 'Speed 1×. Change playback speed').click()
  await button(page, 'Speed 0.75×. Change playback speed').click()
  await phrase.last().click()
  await active(page)
  await expect(subtitles).toContainText('No problem.')
  await expect(marked).toContainText('No problem.')
  await button(page, 'Pause').click()
  expect(
    await page.locator('video').evaluate((v) => (v as HTMLVideoElement).currentTime),
  ).toBeGreaterThanOrEqual(4.29)
  await button(page, 'WAV').click()
  await expect(subtitles).toContainText('No problem.')
  await phrase.nth(1).press('Enter')
  await active(page, 'audio')
  await expect(marked).toContainText('in a minute')
  await expect(subtitles).toContainText('in a minute')
  await expect(subtitles).toContainText('in an hour')
  const href = await phrase.nth(2).getAttribute('href')
  expect(href).toBe('#/clips/take-your-time?at=2640')
  await phrase.last().click()
  await expect(button(page, 'Replay')).toBeVisible({ timeout: 10000 })
  await expect(marked).toHaveCount(0)
  await phrase.nth(1).click()
  await active(page, 'audio')
  await expect(marked).toContainText('in a minute')
  await button(page, 'Pause').click()
  await page.goto('/' + href)
  await expect(marked).toContainText('in an hour')
  await expect(button(page, 'Play')).toBeVisible()
  await button(page, 'Play').click()
  await active(page)
  await button(page, 'Pause').click()
  expect(
    await page.locator('video').evaluate((v) => (v as HTMLVideoElement).currentTime),
  ).toBeGreaterThanOrEqual(2.63)
  await page.goto('/#/clips/rooftop')
  await expect(button(page, 'Reference captions')).toHaveCount(0)
  await expect(phrase).toHaveCount(0)
  await noOverflow(page)
})
