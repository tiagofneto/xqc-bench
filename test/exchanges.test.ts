import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { clips, readWav, root } from '../scripts/dataset.ts'
import { exchanges } from '../scripts/exchanges.ts'
import { release } from '../scripts/runs.ts'
import videos from '../data/sources.json' with { type: 'json' }

function cosine(ref: Buffer, recording: Buffer, offset: number) {
  let xx = 0,
    yy = 0,
    xy = 0
  for (let i = 44; i < ref.length; i += 2) {
    const x = ref.readInt16LE(i)
    const y = recording.readInt16LE(i + 2 * offset)
    xx += x * x
    yy += y * y
    xy += x * y
  }
  return xy / Math.sqrt(xx * yy)
}

test('all withheld clips and ten scored examples have aligned context outside paid requests', () => {
  const rows = exchanges()
  const folder = join(root, 'public/exchanges')
  assert.deepEqual(
    readdirSync(folder).sort(),
    Object.keys(rows)
      .map((id) => id + '.wav')
      .sort(),
  )
  const withheld = clips.filter((c) => c.reference === null)
  assert.equal(Object.keys(rows).length, 20)
  for (const clip of withheld) assert.ok(rows[clip.id], clip.id)
  const outputDigests = new Set(release().predictions.map((p) => p.sha256))
  const alternate = []
  for (const [id, row] of Object.entries(rows)) {
    const clip = clips.find((c) => c.id === id)!
    const ref = readWav(clip)
    const wav = readFileSync(join(folder, id + '.wav'))
    assert.equal(outputDigests.has(row.sha256), false)
    assert.equal(wav.readUInt32LE(24), 16000)
    assert.equal(wav.readUInt16LE(22), 1)
    assert.equal(wav.readUInt16LE(34), 16)
    assert.equal(row.samples.length, 240)
    assert.ok(row.note.trim())
    const same = row.source === clip.source
    if (same) {
      assert.equal(videos[row.source as keyof typeof videos].platform, 'YouTube')
      assert.equal(row.matchSample, (clip.startMs - row.startMs) * 16)
    } else {
      alternate.push(clip.id)
      assert.equal(clip.reference, null)
      assert.match(row.source, /^[a-zA-Z0-9_-]{11}$/)
    }
    const peak = cosine(ref, wav, row.matchSample)
    assert.ok(peak > (same ? 0.99999 : 0.6), id)
    for (const shift of [-100, -20, -5, -1, 1, 5, 20, 100]) {
      assert.ok(cosine(ref, wav, row.matchSample + shift) < peak, id)
    }
  }
  assert.deepEqual(alternate.sort(), ['bottom-string', 'moon-runes', 'the-city'])
})
