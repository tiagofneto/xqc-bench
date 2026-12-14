import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { clips, readWav, root } from './scripts/dataset.ts'
import { loadResults, release } from './scripts/runs.ts'

import { waveform } from './scripts/waveform.ts'
import { exchanges } from './scripts/exchanges.ts'
import { pack } from './src/site/pack.ts'
import streams from './data/streams.json' with { type: 'json' }

// The app is a static reader. It never imports CLI modules, touches a key,
// sends a transcription request or receives the private cache/attempt ledger.
function datasetPlugin(portable: boolean): Plugin {
  const virtual = 'virtual:bench'
  return {
    name: 'xqc-data',
    generateBundle() {
      if (portable) return
      for (const file of streams) {
        if (!/^(media|featured)\/[a-z0-9-]+\.mp4$/.test(file)) throw new Error('Invalid MP4 path.')
        const fileName = 'streams/' + file
        this.emitFile({ type: 'asset', fileName, source: readFileSync(resolve(root, fileName)) })
      }
    },
    resolveId(id) {
      if (id === virtual) return '\0' + id
    },
    load(id) {
      if (id !== '\0' + virtual) return
      const current = process.env.XQC_RELEASE_ONLY === '1' ? release() : loadResults()
      const peaks = Object.fromEntries(clips.map((c) => [c.id, waveform(readWav(c))]))
      const folder = resolve(root, 'public/overview')
      const overview = ['film.mp4', 'compact.mp4', 'poster.webp', 'captions.vtt'].every((file) =>
        existsSync(resolve(folder, file)),
      )
        ? 'data:text/vtt;charset=utf-8;base64,' +
          readFileSync(resolve(folder, 'captions.vtt')).toString('base64')
        : null
      return (
        'export default ' +
        JSON.stringify({
          packed: pack(current, clips),
          exchanges: exchanges(),
          peaks,
          overview,
        })
      )
    },
  }
}

// Classic deferred scripts and local media work from file: without a local
// server. A single IIFE also avoids browser restrictions on module imports.
function offlinePage(): Plugin {
  return {
    name: 'offline-page',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const page = html
          .replace(/<script type="module"([^>]*)>/g, '<script defer$1>')
          .replace(/ crossorigin(?=[ >])/g, '')
        if (!page.includes('<script defer') || page.includes('modulepreload'))
          throw new Error('Expected a standalone script entry.')
        return page
      },
    },
  }
}

export default defineConfig(({ command, mode }) => {
  const portable = command === 'build' && mode === 'portable'
  return {
    base: './',
    envDir: false,
    plugins: [react(), datasetPlugin(portable), portable && offlinePage()],
    server: {
      host: '127.0.0.1',
      fs: {
        strict: true,
        deny: [
          '**/.env',
          '**/.env.*',
          '**/*.{pem,crt,key}',
          '**/.git/**',
          '**/.work/**',
          '**/.local/**',
          '**/.venv/**',
        ],
      },
      watch: { ignored: ['**/.work/**', '**/.venv/**', '**/.local/**', '**/portable/**'] },
    },
    preview: { host: '127.0.0.1' },
    build: {
      outDir: portable ? 'portable' : 'dist',
      modulePreload: portable ? false : undefined,
      chunkSizeWarningLimit: portable ? 1280 : 500,
      target: 'es2022',
      assetsInlineLimit: 4096,
      rolldownOptions: {
        output: portable
          ? { format: 'iife', codeSplitting: false }
          : {
              codeSplitting: {
                groups: [
                  { name: 'benchmark', test: /virtual:bench|[\\/]data[\\/].*\.json/ },
                  { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
                ],
              },
            },
      },
    },
  }
})
