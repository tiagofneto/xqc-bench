import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import data from '../data/clips.json' with { type: 'json' }
import panel from '../data/models.json' with { type: 'json' }
import settings from '../data/protocol.json' with { type: 'json' }
import type { Clip, Model } from '../src/core/types.ts'

export const root = resolve(import.meta.dirname, '..')
export const clips: Clip[] = data
export const models: Model[] = panel.models
export const protocol = settings
export const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

// Only things that can change the HTTP request enter this key. References,
// review notes and scoring rules can change without paying for inference again.
const { api, options, audio } = protocol
export const requestHash = sha256(JSON.stringify({ api, options, audio }))

export function readWav(clip: Clip) {
  if (!/^[a-z0-9-]+$/.test(clip.id)) throw new Error('Invalid clip ID.')
  const wav = readFileSync(join(root, 'data/audio', clip.id + '.wav'))
  if (sha256(wav) !== clip.sha256) throw new Error('Audio checksum mismatch for ' + clip.id)
  return wav
}
