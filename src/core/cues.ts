import type { Clip } from './types.ts'

export type Cue = readonly [fromMs: number, phrase: string]
export type Track = readonly Cue[]

export function atTime(track: Track, seconds: number) {
  // Millisecond boundaries belong to the incoming phrase.
  const tick = Math.floor(seconds * 1000 + 1e-6)
  return track.findLastIndex(([start]) => start <= tick)
}

export function clipPosition(clip: Clip, value: string | null) {
  const ms = value && /^\d{1,8}$/.test(value) ? Number(value) : 0
  return ms < clip.endMs - clip.startMs ? ms : 0
}

export function trackFor(clip: Clip, raw?: (string | number)[][]): Track {
  if (!clip.reference && !raw) return []
  if (!raw?.length || raw[0][0] !== 0 || !clip.reference)
    throw Error('Unexpected track for ' + clip.id)
  let previous = -1
  const track = raw.map(([start, text]): Cue => {
    if (
      typeof start !== 'number' ||
      !Number.isInteger(start) ||
      start <= previous ||
      start >= clip.endMs - clip.startMs ||
      typeof text !== 'string' ||
      !text.trim()
    )
      throw Error('Invalid cue in ' + clip.id)
    previous = start
    return [start, text]
  })
  if (track.map(([, text]) => text).join(' ') !== clip.reference)
    throw Error('Captions disagree with the reference for ' + clip.id)
  return track
}
