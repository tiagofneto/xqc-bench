import { test, expect, type Page } from '@playwright/test'
import { clips, protocol } from '../scripts/dataset'
import { draw, filmRound } from '../src/core/challenge'

const storageKey = 'xqc-bench/challenge/' + protocol.edition
const url = '/#/challenge/' + filmRound
const transcript = (page: Page) => page.getByLabel('What did you hear?')
const saved = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), storageKey)
const check = (page: Page) => page.getByRole('button', { name: 'Check answer' }).click()
const next = (page: Page) => page.getByRole('button', { name: 'Next clip' }).click()

test('a blind round survives a refresh, a detour and returning from a different clip', async ({
  page,
  context,
}) => {
  const selected = draw(clips, filmRound)
  await page.goto(url)
  const first = selected[0]
  await transcript(page).fill(first.reference)
  await check(page)
  await expect(page.getByText('Exact match', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Exact match', { exact: true })).toBeVisible()
  await next(page)
  await transcript(page).fill('private draft')
  await page.reload()
  await expect(transcript(page)).toHaveValue('private draft')
  await expect(page.getByText('Clip 2 of 5')).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('private draft')
  expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain('private draft')
  expect(page.url()).not.toContain('draft')
  const other = await context.newPage()
  await other.goto(page.url())
  await expect(transcript(other)).toHaveValue('')
  await expect(other.getByText('Clip 1 of 5')).toBeVisible()
  await other.close()
  await page.goto('/#/clips/cursive')
  await expect(page.getByRole('heading', { name: 'Speaking in cursive' })).toBeVisible()
  await page.getByRole('link', { name: 'Test yourself' }).click()
  await expect(page).toHaveURL(new RegExp(filmRound + '$'))
  await expect(transcript(page)).toHaveValue('private draft')
  for (const [i, c] of selected.entries()) {
    if (!i) continue
    await expect(page.locator('body')).not.toContainText(c.reference)
    await transcript(page).fill(c.reference)
    await check(page)
    await page.getByRole('button', { name: i === 4 ? 'See results' : 'Next clip' }).click()
  }
  await expect(page.locator('.mine')).toContainText('5 / 5')
  expect(await saved(page)).toBeNull()
  await page.reload()
  await expect(transcript(page)).toHaveValue('')
  await expect(page.getByText('Clip 1 of 5')).toBeVisible()
})

test('only the last edited round is kept, and Start over clears the saved draft and answers', async ({
  page,
}) => {
  await page.goto(url)
  await transcript(page).fill('a prior round')
  await page.goto('/#/challenge/FEEDCAFE')
  await expect(transcript(page)).toHaveValue('')
  await page.getByRole('button', { name: /Skip \(/ }).click()
  await next(page)
  await transcript(page).fill('second round')
  expect(await saved(page)).not.toContain('a prior round')
  await page.goBack()
  await expect(transcript(page)).toHaveValue('')
  await page.goForward()
  await expect(transcript(page)).toHaveValue('second round')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(transcript(page)).toHaveValue('')
  await expect(page.getByText('Clip 1 of 5')).toBeVisible()
  expect(await saved(page)).toBeNull()
  await transcript(page).fill('a new reading')
  await page.reload()
  await expect(transcript(page)).toHaveValue('a new reading')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(transcript(page)).toHaveValue('')
  expect(await saved(page)).toBeNull()
})

test('blocked storage keeps progress in memory and malformed data cannot skip clips', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.evaluate(
    ({ key, seed }) =>
      sessionStorage.setItem(
        key,
        JSON.stringify({ seed, question: 3, answers: ['a'], draft: 'unexpected' }),
      ),
    { key: storageKey, seed: filmRound },
  )
  await page.reload()
  await expect(page.getByText('Clip 1 of 5')).toBeVisible()
  await expect(transcript(page)).toHaveValue('')
  await page.evaluate(() =>
    Object.defineProperty(window, 'sessionStorage', {
      get: () => {
        throw new DOMException('Denied', 'SecurityError')
      },
    }),
  )
  await transcript(page).fill('in memory')
  await page.goto('/#/')
  await page.goBack()
  await expect(transcript(page)).toHaveValue('in memory')
  await check(page)
  await next(page)
  await expect(page.getByText('Clip 2 of 5')).toBeVisible()
  expect(errors).toEqual([])
})
