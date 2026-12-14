import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draw, personal, isSeed, roundLength } from '../src/core/challenge.ts'
import { compare } from '../src/core/compare.ts'
import { indexPredictions, leaderboard, scored } from '../src/core/summary.ts'
import { errors } from '../src/core/wer.ts'
import { waveform } from '../scripts/waveform.ts'
import { clips, models, protocol, readWav } from '../scripts/dataset.ts'
import { release } from '../scripts/runs.ts'

const inputs = clips.filter(scored)
const index = indexPredictions(release(), clips)
const config = protocol.resampling

test('shared listening tests cover five distinct events and all four categories', () => {
  const played = new Set<string>()
  for (let n = 1; n < 101; n++) {
    const seed = (Math.imul(n, 0x92fbadc9) >>> 0).toString(16).padStart(8, '0')
    assert.ok(isSeed(seed))
    const selection = draw(clips, seed)
    assert.deepEqual(selection, draw(clips, seed))
    assert.equal(selection.length, roundLength)
    assert.equal(new Set(selection.map((s) => s.event)).size, roundLength)
    assert.equal(new Set(selection.map((s) => s.category)).size, 4)
    for (const c of selection) {
      assert.ok(c.reference)
      played.add(c.id)
    }
  }
  assert.ok(played.size >= 45)
  for (const seed of ['00000000', 'a', 'abcdefgh', '1'.repeat(9)])
    assert.throws(() => draw(clips, seed))
})

test('personal scoring is identical to model scoring on the same recordings', () => {
  const selection = draw(clips, 'feedcafe')
  const rows = leaderboard(models, index, selection)
  for (const row of rows) {
    const sample = personal(
      selection,
      row.entries.map((e) => e.prediction.text),
      models,
      index,
    )
    assert.equal(sample.rate, row.rate)
    assert.equal(sample.rank, row.rank)
    assert.equal(sample.exact, row.exact)
    assert.deepEqual(sample.counts, row.counts)
    assert.ok(sample.tied >= 1)
  }
  const exact = personal(
    selection,
    selection.map((c) => c.reference),
    models,
    index,
  )
  assert.equal(exact.rank, 1)
  assert.equal(exact.exact, roundLength)
  assert.equal(errors(exact.counts), 0)
  assert.equal(
    personal(
      selection,
      selection.map(() => ''),
      models,
      index,
    ).rate,
    1,
  )
  assert.throws(() => personal(selection, [], models, index))
})

test('paired comparisons change sign and swap wins when reversed', () => {
  const [a, b] = leaderboard(models, index, inputs)
  const ab = compare(a, b, inputs, config)
  const ba = compare(b, a, inputs, config)
  assert.equal(ab.pairs.length, inputs.length)
  assert.equal(ab.wins + ab.losses + ab.ties, inputs.length)
  assert.equal(ab.wins, ba.losses)
  assert.equal(ab.losses, ba.wins)
  assert.equal(ab.ties, ba.ties)
  assert.equal(ab.rateGap!, -ba.rateGap!)
  assert.ok(Math.abs(ab.gapInterval![0] + ba.gapInterval![1]) < 1e-10)
  assert.ok(Math.abs(ab.gapInterval![1] + ba.gapInterval![0]) < 1e-10)
  assert.throws(() => compare(a, a, inputs, config))
})

test('waveforms reflect the input samples including a silent interval', () => {
  for (const clip of clips) {
    const bins = waveform(readWav(clip))
    assert.equal(bins.length, 240)
    assert.equal(Math.max(...bins), 100)
    assert.ok(bins.every((x) => Number.isInteger(x) && x >= 0))
  }
  const wav = Buffer.alloc(64)
  for (let n = 0; n < 5; n++) wav.writeInt16LE(-30000, 44 + n * 2)
  assert.deepEqual(waveform(wav, 2), [100, 0])
  assert.throws(() => waveform(wav, 0))
})
