import { test, expect } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { existsSync } from 'node:fs'
if (existsSync('dist/overview/film.mp4')) {
  test('film loads on demand and pauses the player underneath', async ({ page }) => {
    const filmRequests: string[] = []
    page.on('request', (req) => {
      if (req.url().includes('/overview/')) filmRequests.push(req.url())
    })
    await page.goto('/')
    const trigger = page.getByRole('button', { name: 'Watch film 0:42' })
    const dialog = page.getByRole('dialog', { name: 'xQc Bench' })
    const feature = page.locator('.feature video')
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(feature).toHaveJSProperty('paused', false)
    expect(filmRequests).toEqual([])
    await trigger.click()
    await expect(dialog).toBeVisible()
    await expect(feature).toHaveJSProperty('paused', true)
    const video = dialog.locator('video')
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(0.1)
    await expect(video).toHaveJSProperty('duration', 42)
    await expect(video).toHaveJSProperty('videoWidth', 720)
    await dialog.getByRole('button', { name: 'Pause film' }).click()
    await expect(video).toHaveJSProperty('paused', true)
    await dialog.getByRole('button', { name: 'Mute film' }).click()
    await expect(video).toHaveJSProperty('muted', true)
    await dialog.getByRole('button', { name: 'English captions' }).click()
    await video.evaluate((v: HTMLVideoElement) => {
      v.currentTime = 16
    })
    await expect
      .poll(() =>
        video.evaluate((v: HTMLVideoElement) =>
          Array.from(v.textTracks[0].activeCues ?? []).map((c) => (c as VTTCue).text),
        ),
      )
      .toEqual(['wherever he can find them.'])
    await dialog.getByRole('slider', { name: 'Seek film' }).press('End')
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(42)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(page.locator('.film video')).toHaveCount(0)
    await trigger.click()
    await dialog.getByRole('link', { name: 'Test yourself' }).click()
    await expect(page).toHaveURL(/#\/challenge\/[a-f0-9]{8}$/)
    await expect(page.locator('video')).toHaveCount(0)
  })

  test('film and controls are visible on small screens without hiding the picture', async ({
    page,
    browserName,
  }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Watch film 0:42' }).click()
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toBeVisible()
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [390, 844],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height })
      const areas = await page.evaluate(() => {
        const box = document.querySelector('dialog')!
        const picture = box.querySelector('video')!.getBoundingClientRect()
        const controls = box.querySelector('.film-controls')!.getBoundingClientRect()
        return [
          box.scrollWidth - box.clientWidth,
          box.scrollHeight - box.clientHeight,
          picture.bottom - controls.top,
        ]
      })
      for (const value of areas)
        expect(value, JSON.stringify({ areas, width })).toBeLessThanOrEqual(1)
    }
    if (browserName === 'chromium') {
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(audit.violations.map((v) => [v.id, v.nodes[0].failureSummary])).toEqual([])
    }
  })
} else {
  test('the home page links directly to the protocol when the film is absent', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'How it works' }).click()
    await expect(page.getByRole('heading', { name: 'Methodology', exact: true })).toBeVisible()
  })
}
