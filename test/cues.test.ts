import { test } from 'node:test'
import assert from 'node:assert/strict'
import cues from '../data/cues.json' with { type: 'json' }
import { clips } from '../scripts/dataset.ts'
import { atTime, clipPosition, trackFor } from '../src/core/cues.ts'

const raw: Record<string, (number | string)[][]> = cues
const example = clips.find((c) => c.id === 'cursive')!

test('phrases cover their exact reference with half-open timing intervals', () => {
  let total = 0
  for (const clip of clips) {
    const track = trackFor(clip, raw[clip.id])
    if (clip.reference === null) {
      assert.deepEqual(track, [])
      continue
    }
    for (const [i, [start, phrase]] of track.entries()) {
      assert.equal(atTime(track, start / 1000), i)
      assert.equal(atTime(track, (start - 1) / 1000), i - 1)
      assert.ok(phrase.trim() === phrase && phrase.length <= 56)
      total++
    }
  }
  assert.equal(total, 181)
})

test('links and captions stay inside the cut', () => {
  const data = raw[example.id]
  const stop = example.endMs - example.startMs
  for (const ms of [null, '', '.1', 'Infinity', '-1', '1e2', String(stop), '99999999'])
    assert.equal(clipPosition(example, ms), 0)
  assert.equal(clipPosition(example, '1520'), 1520)
  assert.throws(() => trackFor(example, []))
  assert.throws(() => trackFor(example, [[0, 'wrong words']]))
  for (const start of [0, -5, stop, 100.1, 'NaN'])
    assert.throws(() => trackFor(example, [data[0], [start, data[1][1]]]))
  assert.throws(() =>
    trackFor(
      clips.find((c) => !c.reference)!,
      data,
    ),
  )
})
