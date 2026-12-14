import { test, expect } from '@playwright/test'

// WebKit can briefly report zero during loadedmetadata after it accepted
// the initial position. A second seek then plays the first few ms twice.
for (const state of ['temporary zero', 'seek refused']) {
  test('play a phrase once with ' + state, async ({ page }) => {
    await page.addInitScript((refuse) => {
      const prototype = HTMLMediaElement.prototype
      const clock = Object.getOwnPropertyDescriptor(prototype, 'currentTime')!
      const loading = new WeakSet<HTMLMediaElement>()
      document.addEventListener(
        'loadedmetadata',
        (event) => {
          if (refuse) return
          const media = event.target as HTMLMediaElement
          loading.add(media)
          const slider = media
            .closest('.player')
            ?.querySelector<HTMLInputElement>('input[type=range]')
          let frames = 0
          const tick = () => {
            if (slider?.valueAsNumber === 0) media.dataset.reset = 'true'
            if (++frames < 6) requestAnimationFrame(tick)
            else loading.delete(media)
          }
          requestAnimationFrame(tick)
        },
        true,
      )
      Object.defineProperty(prototype, 'currentTime', {
        ...clock,
        get(this: HTMLMediaElement) {
          return loading.has(this) ? 0 : clock.get!.call(this)
        },
        set(this: HTMLMediaElement, time: number) {
          if (refuse && this.readyState === 0) {
            this.dataset.refused = 'true'
            throw new DOMException('No metadata', 'InvalidStateError')
          }
          this.dataset.seeks = (this.dataset.seeks || '') + time + ' '
          clock.set!.call(this, time)
        },
      })
    }, state === 'seek refused')
    for (const [hash, selector, index, seconds] of [
      ['/#/clips/vod-review', '.phrases a', 1, 1.8],
    ] as const) {
      await page.goto(hash)
      await page.locator(selector).nth(index).click()
      const player = page.locator('.player video, dialog[open] video')
      await expect
        .poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeGreaterThan(seconds + 0.05)
      if (state === 'seek refused') await expect(player).toHaveAttribute('data-refused', 'true')
      expect(await player.getAttribute('data-reset')).toBeNull()
      // A stalled clock can trigger a separate 1 ms advance. Count only
      // seeks to the selected word or chapter.
      const positions = (await player.getAttribute('data-seeks'))?.trim().split(' ').map(Number)
      expect(positions?.filter((time) => time === seconds)).toHaveLength(1)
    }
  })
}

for (const action of ['play', 'cancel']) {
  test(
    'choosing WAV first can ' + action + ' a phrase without requesting video',
    async ({ page }) => {
      const transfers = new Set<string>()
      page.on('request', (req) => {
        const path = new URL(req.url()).pathname
        if (/\.(mp4|wav)$/.test(path)) transfers.add(path)
      })
      let release!: () => void
      const hold = new Promise<void>((ready) => {
        release = ready
      })
      await page.route(/\.wav$/, async (route) => {
        await hold
        await route.continue()
      })
      await page.goto('/#/clips/incubator')
      const audio = page.locator('.player audio')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      try {
        await button('WAV').click()
        await expect(audio).toHaveAttribute('src', /incubator-.*\.wav$/)
        await expect.poll(() => transfers.size).toBe(1)
        await page.locator('.phrases a').nth(1).click()
        await expect(audio).toHaveJSProperty('paused', true)
        await expect(button('Cancel')).toBeVisible()
        if (action === 'cancel') await button('Cancel').click()
      } finally {
        release()
      }
      if (action === 'cancel') {
        await expect
          .poll(() =>
            audio.evaluate(
              (a: HTMLAudioElement) =>
                a.readyState >= a.HAVE_FUTURE_DATA && !a.seeking && a.currentTime > 2,
            ),
          )
          .toBeTruthy()
        await expect(audio).toHaveJSProperty('paused', true)
        expect(await audio.evaluate((a: HTMLAudioElement) => a.played.length)).toBe(0)
        await button('Play').click()
      }
      await expect
        .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
        .toBeGreaterThan(2.35)
      await expect(audio).toHaveJSProperty('paused', false)
      expect([...transfers]).toEqual([expect.stringMatching(/incubator-.*\.wav$/)])
    },
  )
}

test('choosing WAV first waits for a new phrase even when the audio is loaded', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this.seeking || this.currentTime < 4) this.dataset.early = 'true'
      return play.call(this)
    }
  })
  await page.goto('/#/clips/table-math')
  await page.getByRole('button', { name: 'WAV', exact: true }).click()
  const audio = page.locator('.player audio')
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.readyState)).toBeGreaterThan(0)
  await page.locator('.phrases a').nth(2).click()
  await expect
    .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(4.15)
  expect(await audio.getAttribute('data-early')).toBeNull()
})

test('a paused player finishes seeking before resuming at the selected word', async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this.paused && this.played.length && this.seeking) this.dataset.previousAudio = 'true'
      return play.call(this)
    }
  })
  await page.goto('/#/clips/dog-cam')
  const video = page.locator('.player video')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Play').click()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.35)
  await button('Pause').click()
  await expect(video).toHaveJSProperty('paused', true)
  expect(await video.evaluate((v: HTMLVideoElement) => v.played.length)).toBeGreaterThan(0)
  await page.locator('.phrases a').nth(2).click()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(4.7)
  expect(await video.getAttribute('data-previous-audio')).toBeNull()

  // Several selections can arrive before the first frame is ready.
  // Chromium can leave every later play waiting if the decoder receives
  // a new position while still processing the previous one.
  await button('Pause').click()
  await expect(video).toHaveJSProperty('paused', true)
  await video.evaluate((v: HTMLVideoElement) => {
    const clock = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!
    // Track requests for the words themselves, excluding the separate
    // 1 ms advance that can recover a stalled decoder.
    Object.defineProperty(v, 'currentTime', {
      ...clock,
      set(time: number) {
        if ([2.31, 4.6, 6.34].includes(time))
          v.dataset.positions = (v.dataset.positions ?? '') + time + ' '
        clock.set!.call(v, time)
      },
    })
    const words = document.querySelectorAll<HTMLAnchorElement>('.phrases a')
    for (const index of [1, 3, 2, 1, 3, 2]) words[index].click()
  })
  await expect(video).toHaveJSProperty('paused', false)
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(4.7)
  expect((await video.getAttribute('data-positions'))?.trim()).toBe('2.31 4.6')
  expect(await video.getAttribute('data-previous-audio')).toBeNull()
})

for (const [hash, cover] of [
  ['', '/featured/vod-review.webp'],
  ['#/clips/cursive?edits=1', '/covers/cursive.webp'],
  ['#/challenge/c0de6223', null],
] as const) {
  test('a fresh visit loads only the visible cover at /' + hash, async ({ page }) => {
    const requests: string[] = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (/\.(mp4|wav|webp|vtt)$/.test(url.pathname)) requests.push(url.pathname)
    })
    const poster = cover ? page.waitForResponse('**' + cover) : undefined
    await page.goto('/' + hash)
    const play = page.getByRole('button', { name: 'Play', exact: true })
    await expect(play).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    if (poster) {
      const response = await poster
      expect(response.status()).toBe(200)
      expect((await response.body()).length).toBeGreaterThan(0)
    }
    const stream = page.locator('.player :is(audio, video)')
    await expect(stream).not.toHaveAttribute('src')
    await expect(stream).toHaveJSProperty('currentSrc', '')
    await expect(stream).toHaveJSProperty('readyState', 0)
    expect(requests).toEqual(cover ? [cover] : [])
    await play.click()
    await expect
      .poll(() => stream.evaluate((m: HTMLMediaElement) => m.currentTime))
      .toBeGreaterThan(0.05)
    if (cover)
      await expect(stream).toHaveAttribute(
        'src',
        hash ? /media\/cursive\.mp4$/ : /featured\/vod-review\.mp4$/,
      )
    else await expect(stream).toHaveAttribute('src', /\.wav$/)
  })
}

test('a seek before the first play loads the paused frame and preserves the chosen settings', async ({
  page,
}) => {
  await page.goto('/#/clips/take-your-time')
  const video = page.locator('video')
  const seek = page.getByRole('slider', { name: 'Seek' })
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await page.getByRole('button', { name: /Speed 1×/ }).click()
  await expect(video).not.toHaveAttribute('src')
  await seek.press('ArrowRight')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(0.25, 1)
  await expect(video).toHaveJSProperty('paused', true)
  await expect(video).toHaveJSProperty('muted', true)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.35)
  await expect(video).toHaveJSProperty('playbackRate', 0.75)
  await expect(video).toHaveJSProperty('muted', true)
  await page.getByRole('button', { name: 'WAV', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const audio = page.locator('audio')
  await expect
    .poll(() => audio.evaluate((m: HTMLAudioElement) => m.currentTime))
    .toBeGreaterThan(0.5)
  await expect(audio).toHaveJSProperty('muted', true)
  await expect(audio).toHaveJSProperty('playbackRate', 0.75)
  await page.getByRole('button', { name: 'Unmute', exact: true }).click()
  await expect(audio).toHaveJSProperty('muted', false)
})

test('the first tab reaches the skip link and subsequent navigation focuses the new page', async ({
  page,
  browserName,
}) => {
  await page.goto('/')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(page.getByRole('heading', { name: /How well/ })).toBeVisible()
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  // WebKit can be configured to skip anchors when tabbing.
  if (browserName === 'webkit') await skip.focus()
  else await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  const main = page.getByRole('main')
  await expect(main).toBeFocused()
  await page.keyboard.press('Tab')
  const explore = page.getByRole('link', { name: 'Explore clips' })
  if (browserName === 'webkit') await explore.focus()
  await expect(explore).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#\/clips$/)
  await expect(main).toBeFocused()
})
