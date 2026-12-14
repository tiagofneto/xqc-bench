import { test, expect } from '@playwright/test'
import clips from '../data/clips.json' with { type: 'json' }
import features from '../data/features.json' with { type: 'json' }
import streams from '../data/streams.json' with { type: 'json' }

// The offline edition always plays the regular files.
test.use({ trace: 'off' })
for (const file of process.env.XQC_PLAY_FOLDER ? [] : streams) {
  test(file + ' · save-data playback', async ({ page }) => {
    test.setTimeout(65000)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
    })
    const [folder, filename] = file.split('/')
    const id = filename.slice(0, -4)
    const clip = clips.find((clip) => clip.id === id)!
    const seconds = (clip.endMs - clip.startMs) / 1000
    if (folder === 'featured') {
      await page.goto('#/')
      const index = features.findIndex((feature) => feature.id === id)
      for (let i = 0; i < index; i++)
        await page.getByRole('button', { name: 'Next featured clip' }).click()
    } else {
      await page.goto('#/clips/' + id)
    }
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    const player = page.locator('video[src="./streams/' + file + '"]')
    await expect(player).toHaveJSProperty('ended', true, { timeout: seconds * 1000 + 12000 })
    const heard = await player.evaluate((v: HTMLVideoElement) => ({
      muted: v.muted,
      rate: v.playbackRate,
      length: v.duration,
      position: v.currentTime,
      failure: v.error?.message,
    }))
    expect(heard.failure).toBeUndefined()
    expect(heard.muted).toBe(false)
    expect(heard.rate).toBe(1)
    expect(Math.abs(heard.length - seconds)).toBeLessThan(0.06)
    expect(Math.abs(heard.length - heard.position)).toBeLessThan(0.06)
  })
}
