import { test, expect } from '@playwright/test'
import clips from '../data/clips.json' with { type: 'json' }
import features from '../data/features.json' with { type: 'json' }

// Decode from the same origin as the static deployment. Check both the shape
// of the stream and that a real frame becomes available for every clip.
test('all packaged video excerpts and images decode', async ({ page }) => {
  test.setTimeout(150000)
  await page.goto('/')
  const results = await page.evaluate(
    async ({ inputs, selected }) => {
      async function check(file: string) {
        const video = document.createElement('video')
        video.muted = true
        video.playsInline = true
        const result = await new Promise<{
          file: string
          width: number
          height: number
          duration: number
        }>((resolve, reject) => {
          const id = window.setTimeout(
            () => reject(new Error(file + ' did not load a frame')),
            12000,
          )
          video.onloadeddata = () => {
            clearTimeout(id)
            resolve({
              file,
              width: video.videoWidth,
              height: video.videoHeight,
              duration: video.duration,
            })
          }
          video.onerror = () => {
            clearTimeout(id)
            reject(new Error(file + ' could not be decoded'))
          }
          video.preload = 'auto'
          video.src = file
          video.load()
        })
        video.removeAttribute('src')
        video.load()
        return result
      }
      const items = [
        ...inputs.map((c) => 'media/' + c.id + '.mp4'),
        ...selected.map((c) => 'featured/' + c.id + '.mp4'),
      ]
      const data = []
      for (let i = 0; i < items.length; i += 3)
        data.push(...(await Promise.all(items.slice(i, i + 3).map(check))))
      for (const folder of ['thumbs', 'covers', 'featured']) {
        const sources = folder === 'featured' ? selected : inputs
        await Promise.all(
          sources.map(async ({ id }) => {
            const img = new Image()
            img.src = folder + '/' + id + '.webp'
            await img.decode()
            if (!img.naturalWidth || !img.naturalHeight) throw new Error('Empty image ' + img.src)
          }),
        )
      }
      return data
    },
    { inputs: clips.map((c) => ({ id: c.id })), selected: features.map((c) => ({ id: c.id })) },
  )
  expect(results).toHaveLength(clips.length + features.length)
  for (const [i, result] of results.entries()) {
    const clip =
      i < clips.length ? clips[i] : clips.find((c) => c.id === features[i - clips.length].id)!
    expect(
      Math.abs(result.duration - (clip.endMs - clip.startMs) / 1000),
      result.file,
    ).toBeLessThan(0.05)
    expect(result.width, result.file).toBeGreaterThan(300)
    expect(result.height, result.file).toBeGreaterThan(450)
  }
})
