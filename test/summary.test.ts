import test from 'node:test'
import assert from 'node:assert/strict'
import { indexPredictions, leaderboard, wordCount } from '../src/core/summary.ts'
import { bootstrap, interval, pairedInterval } from '../src/core/bootstrap.ts'
import type { Clip, Model, Prediction, Snapshot } from '../src/core/types.ts'

function clip(id: string, reference: string | null, event = id): Clip {
  return {
    id,
    event,
    reference,
    title: id,
    category: 'Gaming',
    source: 's',
    startMs: 500,
    endMs: 3000,
    sha256: id,
    review: '',
    note: '',
    evidence: [],
  }
}
const clips = [
  clip('a', 'one two', 'same'),
  clip('b', 'hi', 'same'),
  clip('c', 'bye'),
  clip('d', null),
]
const models: Model[] = ['x', 'y', 'z', 'p'].map((id) => ({ id, name: id, author: 'test' }))
const entry = (model: string, cid: string, text: string): Prediction => ({
  model,
  clip: cid,
  sha256: cid,
  text,
  date: '2026-01-01',
  latencyMs: 1,
  cost: 0.01,
})
const sample: Snapshot = {
  schema: 1,
  requestHash: 'test',
  models,
  predictions: [
    entry('p', 'c', 'bye'),
    entry('x', 'a', 'two'),
    entry('x', 'b', 'hi'),
    entry('x', 'c', 'bye'),
    entry('x', 'd', 'invented'),
    entry('y', 'a', 'one two'),
    entry('y', 'b', ''),
    entry('y', 'c', 'bye'),
    entry('z', 'a', 'two'),
    entry('z', 'b', ''),
    entry('z', 'c', ''),
  ],
}
const index = indexPredictions(sample, clips)

test('offline scoring checks for mismatched, repeated and unknown results', () => {
  for (const bad of [
    sample.predictions[0],
    entry('new', 'a', ''),
    entry('x', 'missing', ''),
    { ...entry('p', 'b', 'hi'), sha256: 'other' },
  ])
    assert.throws(() =>
      indexPredictions({ ...sample, predictions: [...sample.predictions, bad] }, clips),
    )
  assert.throws(() => indexPredictions({ ...sample, models: [...models, models[1]] }, clips))
})

test('competition ranking keeps ties and discloses partial results', () => {
  const rows = leaderboard(models, index, clips)
  assert.deepEqual(
    rows.map((r) => r.model.id),
    ['x', 'y', 'z', 'p'],
  )
  assert.deepEqual(
    rows.map((r) => r.rank),
    [1, 1, 3, null],
  )
  assert.deepEqual(
    rows.map((r) => r.rate),
    [0.25, 0.25, 0.75, null],
  )
  assert.deepEqual(
    rows.map((r) => r.coverage),
    [3, 3, 3, 1],
  )
  assert.deepEqual(
    rows.map((r) => r.exact),
    [2, 2, 0, 1],
  )
  assert.equal(rows[0].cost, 0.04)
  assert.equal(wordCount(clips), 4)
  assert.equal(index.get('x')?.get('d')?.counts, null)
  assert.ok(leaderboard(models, index, [clips[3]]).every((r) => r.rate === null))
})

test('paired bootstrap draws related clips together', () => {
  const rows = leaderboard(models, index, clips)
  const config = { draws: 1000, seed: 42 }
  const rates = bootstrap(rows, clips, config)
  assert.deepEqual(bootstrap(rows, clips, config), rates)
  assert.equal(rates.has('p'), false)
  const x = rates.get('x')!
  const y = rates.get('y')!
  assert.deepEqual(x, y)
  assert.deepEqual([...new Set(x)].sort(), [0, 0.25, 1 / 3])
  assert.deepEqual(interval(x), [0, 1 / 3])
  assert.deepEqual(pairedInterval(x, y), [0, 0])
  assert.throws(() => bootstrap(rows, clips, { ...config, seed: 0 }))
})

test('machine-readable scorecards preserve ties, partial coverage and unscored items', async () => {
  const { report, scoreCsv } = await import('../src/core/report.ts')
  const rows = leaderboard(models, index, clips)
  const data = report(rows, clips, { draws: 1000, group: 'event', seed: 42 })
  assert.equal(data.referenceWords, 4)
  assert.equal(data.clips, 4)
  assert.equal(data.scored, 3)
  assert.equal(data.events, 2)
  assert.equal(data.comparisonModel, 'x')
  assert.deepEqual(data.results[1].difference95, [0, 0])
  assert.equal(data.results[3].wer, null)
  assert.equal(data.results[3].interval95, null)
  const csv = scoreCsv(data)
  assert.equal(csv.trim().split('\r\n').length, 1 + rows.length)
  assert.equal(csv.split('\r\n')[1].split(',')[2], '0.25')
  const challenge = [clips[3]]
  const unresolved = report(leaderboard(models, index, challenge), challenge, {
    draws: 50,
    group: 'event',
    seed: 42,
  })
  assert.ok(
    unresolved.results.every((r) => r.interval95 === null && r.wer === null && r.rank === null),
  )
})
