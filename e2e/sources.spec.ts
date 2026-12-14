import { test, expect } from '@playwright/test'
import clips from '../data/clips.json' with { type: 'json' }
import sources from '../data/sources.json' with { type: 'json' }

function timestamp(ms: number) {
  const part = new Date(ms).toISOString()
  return Math.floor(ms / 60000) + ':' + part.slice(17, 23)
}

test('every excerpt credits the source and gives the exact cut times', async ({ page }) => {
  test.setTimeout(90_000)
  const credit = page.locator('.original-source')
  for (const clip of clips) {
    const source = sources[clip.source as keyof typeof sources]
    const url = new URL(source.url)
    if (source.platform === 'YouTube')
      url.searchParams.set('t', Math.floor(clip.startMs / 1000) + 's')
    await page.goto('/#/clips/' + clip.id)
    await expect(page.locator('h1')).toHaveText(clip.title)
    await expect(credit.getByRole('link', { name: /Original video/ })).toHaveAttribute(
      'href',
      url.href,
    )
    await expect(credit).toContainText(source.channel)
    await expect(credit).toContainText(timestamp(clip.startMs) + '–' + timestamp(clip.endMs))
  }
})
