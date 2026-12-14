import { test, expect } from '@playwright/test'
import { choose } from './controls'

test('keyboard navigation previews choices and commits only on Enter or Space', async ({
  page,
}) => {
  await page.goto('/#/clips')
  const field = page.getByRole('combobox', { name: 'Category' })
  const list = page.getByRole('listbox', { name: 'Category' })
  const active = list.locator('[data-active]')
  await field.press('Enter')
  await expect(list).toBeVisible()
  await expect(field).toBeFocused()
  await expect(list.getByRole('option', { selected: true })).toHaveText('All categories')
  await field.press('ArrowDown')
  await expect(active).toHaveText('Coding')
  await expect(field).toHaveAttribute('aria-activedescendant', (await active.getAttribute('id'))!)
  await field.press('Escape')
  await expect(field).toBeFocused()
  await expect(list).toHaveCount(0)
  await expect(field).toHaveText('All categories')
  await field.press('Space')
  await page.keyboard.type('con')
  await expect(active).toHaveText('Conversation')
  await field.press('Enter')
  await expect(field).toHaveText('Conversation')
  await expect(page).toHaveURL(/category=Conversation/)
  await field.press('End')
  await expect(active).toHaveText('Gaming')
  await field.press('Home')
  await field.press('Space')
  await expect(field).toHaveText('All categories')
  await field.press('ArrowUp')
  await field.press('Tab')
  await expect(list).toHaveCount(0)
  await expect(field).not.toBeFocused()
})

test('filters keep their position and dismiss on outside interaction', async ({
  page,
  hasTouch,
}) => {
  await page.goto('/#/clips')
  await page.evaluate(() => document.fonts.ready)
  const search = page.getByRole('searchbox')
  const initial = await search.boundingBox()
  const sort = page.getByRole('combobox', { name: 'Sort clips' })
  const menu = page.getByRole('listbox')
  const chooseSort = menu.getByRole('option', { name: 'Highest error rate' })
  if (hasTouch) {
    await sort.tap()
    await chooseSort.tap()
  } else {
    await sort.click()
    await chooseSort.click()
  }
  await expect(sort).toHaveText('Highest error rate')
  await choose(page, 'Category', 'Gaming')
  expect(await search.boundingBox()).toEqual(initial)
  await sort.click()
  await expect(menu).toBeVisible()
  await page.locator('h1').click({ position: { x: 15, y: 15 } })
  await expect(menu).toHaveCount(0)
  await sort.click()
  await page.getByRole('combobox', { name: 'Category' }).click()
  await expect(menu).toHaveCount(1)
  await expect(menu).toHaveAccessibleName('Category')
})

test('the 50 recording choices stay in view at both ends of a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#/speed')
  const trigger = page.getByRole('combobox', { name: 'Recording', exact: true })
  const menu = page.getByRole('listbox')
  await trigger.evaluate((e) => e.scrollIntoView({ block: 'end' }))
  await trigger.click()
  await expect(menu.getByRole('option')).toHaveCount(50)
  await expect(menu).toHaveAttribute('data-side', 'above')
  for (const key of ['Home', 'End']) {
    await trigger.press(key)
    await expect(menu.locator('[data-active]')).toBeInViewport({ ratio: 0.99 })
  }
  await trigger.evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await expect(menu).toHaveAttribute('data-side', 'below')
  await expect(menu).toBeInViewport({ ratio: 0.99 })
  await trigger.press('Escape')
  await expect(menu).toHaveCount(0)
})

test('the underline follows the active section across navigation and resizes', async ({ page }) => {
  await page.setViewportSize({ width: 1260, height: 840 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('link')).toHaveText(['Leaderboard', 'Clips', 'Methodology'])
  const indicator = nav.locator('.nav-indicator')
  await page.evaluate(() => document.fonts.ready)
  async function aligned(section: string) {
    await expect(nav.locator('[aria-current=page]')).toHaveText(section)
    await expect
      .poll(() =>
        nav.evaluate((element) => {
          const marker = element.querySelector('.nav-indicator')!.getBoundingClientRect()
          const tab = element.querySelector('[aria-current]')!.getBoundingClientRect()
          return Math.max(Math.abs(marker.width - tab.width), Math.abs(marker.left - tab.left))
        }),
      )
      .toBeLessThan(1.05)
    await expect(indicator).toHaveCSS('opacity', '1')
  }
  await aligned('Leaderboard')
  await indicator.evaluate((el) => {
    el.addEventListener('transitionrun', (e) => {
      if ((e as TransitionEvent).propertyName === 'transform') el.setAttribute('data-moved', 'yes')
    })
  })
  await nav.getByText('Clips').click()
  await aligned('Clips')
  await expect(indicator).toHaveAttribute('data-moved', 'yes')
  await page.getByRole('link', { name: 'Speed vs. errors' }).click()
  await aligned('Clips')
  await nav.getByText('Methodology').click()
  await aligned('Methodology')
  await page.setViewportSize({ width: 768, height: 720 })
  await aligned('Methodology')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goBack()
  await aligned('Clips')
  await expect(indicator).toHaveCSS('transition-duration', '0s')
  await page.locator('.nav-actions a').click()
  await expect(indicator).toHaveCSS('opacity', '0')
  await expect(page.getByRole('textbox')).toBeVisible()
})

test('mobile navigation opens by keyboard, restores focus and closes on selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')
  const trigger = page.getByRole('button', { name: 'Open menu' })
  const nav = page.getByRole('navigation', { name: 'Main' })
  await trigger.press('Enter')
  await expect(nav.getByText('Leaderboard')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await nav.getByText('Clips').click()
  await expect(page.getByRole('heading', { name: 'Clips', exact: true })).toBeVisible()
  await expect(nav).toBeHidden()
  await trigger.click()
  await page.getByRole('searchbox').focus()
  await expect(nav).toBeHidden()
})
