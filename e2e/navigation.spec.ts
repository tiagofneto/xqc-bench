import { choose } from './controls'
import { test, expect } from '@playwright/test'

test('back and forward preserve a clip list position, focus and transcript display', async ({
  page,
}) => {
  await page.goto('/#/clips')
  const order = page.getByLabel('Sort clips')
  await choose(page, 'Sort clips', 'Shortest first')
  const first = page.locator('a.library-entry[href^="#/clips/take-your-time?"]')
  await expect(first).toHaveCount(1)
  await page.evaluate(() => document.fonts.ready)
  await first.focus()
  await first.evaluate((a) => a.scrollIntoView({ block: 'center' }))
  const y = await page.evaluate(() => window.scrollY)
  expect(y).toBeGreaterThan(900)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Take your time' })).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const edits = page.getByRole('button', { name: 'Word edits' })
  await edits.click()
  await expect(page).toHaveURL(/sort=length&edits=1$/)
  await expect(page.locator('.phrases a').nth(1)).toHaveAttribute('href', /edits=1&at=1590$/)
  await page.getByRole('link', { name: 'Next clip' }).click()
  await expect(page).toHaveURL(/#\/clips\/viewership\?sort=length&edits=1$/)
  await expect(edits).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Take your time' })).toBeVisible()
  await expect(edits).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(order).toHaveText('Shortest first')
  await expect(first).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(y, -1)
  await page.goForward()
  await expect(edits).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Text', exact: true }).click()
  await expect(page).toHaveURL(/take-your-time\?sort=length$/)
})

test('filters and sorting survive a visit to a comparison, a reload and a fresh link', async ({
  page,
}) => {
  await page.goto('/')
  const filter = page.getByLabel('Scored clips')
  await choose(page, 'Scored clips', 'Coding')
  await page.getByRole('button', { name: 'Word error rate', exact: true }).click()
  await expect(page).toHaveURL(/#\/\?set=Coding&dir=desc$/)
  await expect(page.locator('thead .rate-col')).toHaveAttribute('aria-sort', 'descending')
  const first = page.locator('tbody a').first()
  const name = await first.textContent()
  const row = page.locator('a[href="#/models/elevenlabs/scribe-v2?set=Coding"]')
  await row.click()
  await expect(filter).toHaveText('Coding')
  await choose(page, 'Compare with', 'Whisper Large V3 Turbo')
  await choose(page, 'Clip order', 'Largest edit gap')
  await expect(page).toHaveURL(/&order=gap$/)
  await page.locator('.paired li a').first().click()
  await expect(page.locator('.pinned')).toHaveCount(2)
  await page.goBack()
  await expect(page.getByLabel('Clip order')).toHaveText('Largest edit gap')
  await expect(page.getByLabel('Compare with')).toHaveText('Whisper Large V3 Turbo')
  await expect(filter).toHaveText('Coding')
  await page.goBack()
  await expect(first).toHaveText(name!)
  await expect(page.locator('thead .rate-col')).toHaveAttribute('aria-sort', 'descending')
  await expect(filter).toHaveText('Coding')
  await page.reload()
  await expect(filter).toHaveText('Coding')
  await expect(first).toHaveText(name!)
  await page.getByRole('link', { name: 'xQc Bench home' }).first().click()
  await expect(filter).toHaveText('All scored clips')
  await expect(page.locator('thead .rate-col')).toHaveAttribute('aria-sort', 'ascending')
})

test('opening the initial library hash after an in-place filter change resets the list', async ({
  page,
}) => {
  await page.goto('/#/clips')
  const q = page.getByRole('searchbox')
  await q.fill('barcelona')
  await expect(page.locator('.library-list li')).toHaveCount(1)
  if (await page.getByRole('button', { name: 'Open menu' }).isVisible())
    await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('navigation').getByRole('link', { name: 'Clips' }).click()
  await expect(q).toHaveValue('')
  await expect(page.locator('.library-list li')).toHaveCount(60)
  await page.goBack()
  await expect(q).toHaveValue('barcelona')
})

test('a temporary browser limit on history updates does not interrupt the selection', async ({
  page,
}) => {
  const issues: string[] = []
  page.on('pageerror', (error) => issues.push(error.message))
  await page.goto('/#/clips')
  const order = page.getByLabel('Sort clips')
  await expect(order).toBeVisible()
  await page.evaluate(() => {
    let left = 2
    const replace = history.replaceState.bind(history)
    history.replaceState = (...args) => {
      if (left-- > 0) throw new DOMException('Rate limit', 'SecurityError')
      return replace(...args)
    }
  })
  await choose(page, 'Sort clips', 'Shortest first')
  await expect(order).toHaveText('Shortest first')
  await expect(page).toHaveURL(/sort=length/)
  await expect(order).toHaveText('Shortest first')
  expect(issues).toEqual([])
})

test('Back keeps an edit when its retry fires between navigation and hashchange', async ({
  page,
}) => {
  await page.goto('/#/clips')
  const order = page.getByLabel('Sort clips')
  await expect(order).toBeVisible()
  await order.click()
  const queued = await page
    .getByRole('option', { name: 'Shortest first' })
    .evaluate((row: HTMLElement) => {
      // Defer one write as if the browser were rate limiting it. Trigger
      // its retry after the URL changes, before the app sees hashchange.
      const save = history.replaceState
      const schedule = window.setTimeout
      let retry: (() => void) | undefined
      history.replaceState = () => {
        history.replaceState = save
        window.setTimeout = ((fn: () => void) => {
          retry = fn
          window.setTimeout = schedule
          return 0
        }) as typeof window.setTimeout
        throw new DOMException('Rate limit', 'SecurityError')
      }
      row.click()
      location.hash = '#/methodology'
      retry?.()
      return Boolean(retry)
    })
  expect(queued).toBe(true)
  await expect(page.locator('main h1')).toHaveText('Methodology')
  await page.goBack()
  await expect(order).toHaveText('Shortest first')
  await expect(page).toHaveURL(/sort=length$/)
})
