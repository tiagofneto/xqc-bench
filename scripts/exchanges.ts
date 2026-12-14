import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import data from '../data/exchanges.json' with { type: 'json' }
import { clips, root, sha256 } from './dataset.ts'
import { waveform } from './waveform.ts'

// The supplemental recordings are kept outside the benchmark manifest.
// The WAV checksum and aligned sample boundaries are checked on each build.
export function exchanges() {
  return Object.fromEntries(
    Object.entries(data).map(([id, row]) => {
      const clip = clips.find((c) => c.id === id)
      const total = (row.endMs - row.startMs) / 1000
      if (
        !clip ||
        total <= 0 ||
        !Number.isSafeInteger(row.matchSample) ||
        row.matchSample < 0 ||
        row.matchSample + (clip.endMs - clip.startMs) * 16 > (row.endMs - row.startMs) * 16
      )
        throw new Error('Invalid matching segment for ' + id)
      const bytes = readFileSync(join(root, 'public', 'exchanges', id + '.wav'))
      if (bytes.length !== 44 + (row.endMs - row.startMs) * 32 || sha256(bytes) !== row.sha256)
        throw new Error('Invalid context WAV for ' + id)
      return [id, { ...row, samples: waveform(bytes) }]
    }),
  )
}
