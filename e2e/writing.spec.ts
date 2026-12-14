import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const fieldState = (page: Page) =>
  page.evaluate(() => {
    const t = document.activeElement
    return t instanceof HTMLTextAreaElement ? [t.value, t.selectionStart, t.selectionEnd] : null
  })

test('replay keeps the selection and shortcut only applies while writing', async ({
  page,
}, info) => {
  await page.goto('/#/challenge/c0de6223')
  const transcript = page.getByLabel('What did you hear?')
  const replay = button(page, 'Replay audio')
  const audio = page.locator('audio')
  await expect(replay).toHaveAttribute('aria-keyshortcuts', 'Alt+R')
  await transcript.fill('A partial transcript')
  await transcript.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(2, 9))
  const selection = ['A partial transcript', 2, 9]
  const ignored = await transcript.evaluate((t) => {
    const alt = { altKey: true, code: 'KeyR', key: 'r', cancelable: true, bubbles: true }
    return [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }].map(
      (m) => t.dispatchEvent(new KeyboardEvent('keydown', { ...alt, ...m })),
    )
  })
  expect(ignored).toEqual([true, true, true, true])
  await expect(audio).not.toHaveAttribute('src')
  if (info.project.use.hasTouch) await replay.tap()
  else await replay.click()
  await expect(button(page, 'Pause')).toBeVisible()
  expect(await fieldState(page)).toEqual(selection)
  await button(page, 'Pause').click()
  await button(page, 'Speed 1×. Change playback speed').click()
  await page.getByRole('slider', { name: 'Seek' }).fill('2')
  await transcript.focus()
  await transcript.evaluate((t: HTMLTextAreaElement) => t.setSelectionRange(2, 9))
  await page.keyboard.press('Alt+KeyR')
  await expect(button(page, 'Pause')).toBeVisible()
  await expect(audio).toHaveJSProperty('playbackRate', 0.75)
  expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeLessThan(1.7)
  expect(await fieldState(page)).toEqual(selection)
  await page.keyboard.type('complete')
  await expect(transcript).toHaveValue('A complete transcript')
  await button(page, 'Pause').click()
  await button(page, 'Check answer').click()
  await expect(replay).toHaveCount(0)
  await page.keyboard.press('Alt+KeyR')
  await expect(audio).toHaveJSProperty('paused', true)
  await button(page, 'Next clip').click()
  await expect(transcript).toHaveValue('')
  await transcript.press('Alt+KeyR')
  await expect(button(page, 'Pause')).toBeVisible()
  await expect(audio).toHaveJSProperty('playbackRate', 1)
})
