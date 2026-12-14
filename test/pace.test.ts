import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clips, models } from '../scripts/dataset.ts'
import { release } from '../scripts/runs.ts'
import { indexPredictions } from '../src/core/summary.ts'
import { completeSystems, observations, pooled, halves, paceCsv } from '../src/core/pace.ts'
import card from '../results/scorecard.json' with { type: 'json' }

const full = release()
const index = indexPredictions(full, clips)
const data = observations(models, index, clips)

test('the chart reports full-clip speed and mean WER across the same panel', () => {
  assert.equal(data.length, 50)
  assert.ok(data.every((p) => p.clip.reference !== null && p.systems === models.length))
  const fastest = data.at(-1)!
  assert.equal(fastest.clip.id, 'take-your-time')
  assert.equal(fastest.words, 47)
  assert.equal(Math.round(fastest.speed), 454)
  assert.equal(fastest.exact, 2)
  assert.equal(fastest.rate, 49 / 470)
  const worst = data.find((p) => p.rate === Math.max(...data.map((x) => x.rate)))!
  assert.equal(worst.clip.id, 'incubator')
  assert.equal(worst.exact, 1)
  assert.equal(worst.rate, 31 / 70)
  const [a, b] = halves(data)
  assert.equal(a.clips, 25)
  assert.equal(b.clips, 25)
  assert.ok(a.max < b.min)
  assert.equal(a.rate, 318 / 3670)
  assert.equal(b.rate, 496 / 5120)
  assert.equal(a.words + b.words, card.referenceWords)
  assert.equal(
    a.errors + b.errors,
    card.results.reduce((n, r) => n + r.errors, 0),
  )
})

test('each model view pools back to the release, including zero-error clips', () => {
  for (const entry of card.results) {
    const single = observations(
      models.filter((m) => m.id === entry.model),
      index,
      clips,
    )
    assert.equal(pooled(single).rate, entry.errors / entry.referenceWords)
    assert.equal(single.filter((p) => p.rate === 0).length, entry.exactClips)
    assert.ok(single.every((p) => p.systems === 1))
  }
  assert.equal(paceCsv(data).trim().split('\r\n').length, 51)
})

test('incomplete systems are excluded from every point, even when some predictions exist', () => {
  const edited = {
    ...full,
    predictions: full.predictions.filter((p) => p.clip !== 'incubator' || p.model !== models[0].id),
  }
  const partial = indexPredictions(edited, clips)
  assert.deepEqual(completeSystems(models, partial, clips), models.slice(1))
  assert.ok(observations(models, partial, clips).every((p) => p.systems === models.length - 1))
  assert.throws(() => observations([models[0]], partial, clips))
})
