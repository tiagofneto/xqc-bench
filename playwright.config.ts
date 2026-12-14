import { defineConfig } from '@playwright/test'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const fullPlayback = process.env.XQC_PLAY_ALL === '1'
const folder = fullPlayback && process.env.XQC_PLAY_FOLDER
const entry = folder && resolve(folder, 'index.html')
if (entry && !statSync(entry, { throwIfNoEntry: false })?.isFile())
  throw new Error('XQC_PLAY_FOLDER should point to the extracted folder containing index.html.')
const baseURL = entry ? pathToFileURL(entry).href : 'http://127.0.0.1:4189'
export default defineConfig({
  testDir: 'e2e',
  testMatch: fullPlayback ? '**/*.playback.ts' : '**/*.spec.ts',
  timeout: 45000,
  expect: { timeout: 6000 },
  reporter: 'list',
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL,
    offline: !!entry,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  webServer: entry
    ? undefined
    : {
        command: 'npm run preview -- --port 4189 --strictPort --bypass-lock',
        url: baseURL,
        timeout: 20000,
        reuseExistingServer: false,
      },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', viewport: { width: 1366, height: 850 } } },
    {
      name: 'mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    ...(process.env.XQC_ALL_BROWSERS === '1'
      ? [
          {
            name: 'webkit',
            use: {
              browserName: 'webkit' as const,
              viewport: { width: 390, height: 844 },
              hasTouch: true,
              isMobile: true,
            },
          },
          {
            name: 'firefox',
            use: { browserName: 'firefox' as const, viewport: { width: 1366, height: 850 } },
          },
        ]
      : []),
  ],
})
