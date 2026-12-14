import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clips } from '../scripts/dataset.ts'
import { release } from '../scripts/runs.ts'
import { indexPredictions, leaderboard } from '../src/core/summary.ts'
import type { Snapshot } from '../src/core/types.ts'
import { pack, unpack } from '../src/site/pack.ts'

function roundTrip(original: Snapshot) {
  const packed = pack(original, clips)
  const json = JSON.stringify(packed)
  const { models, index, transcriptCount } = unpack(JSON.parse(json), clips)
  assert.deepEqual(models, original.models)
  assert.equal(transcriptCount, original.predictions.length)
  assert.doesNotMatch(
    json,
    /"(requestHash|date|latencyMs|provider|cost|inputTokens|outputTokens)":/,
  )
  assert.deepEqual(
    packed.results.map(([model, clip, text]) => ({ model, clip, text })),
    original.predictions.map(({ model, clip, text }) => ({ model, clip, text })),
  )
  const scored = indexPredictions(original, clips)
  const scores = (lookup: typeof index) =>
    leaderboard(models, lookup, clips).map(({ model, counts, rate, rank, exact, coverage }) => ({
      model,
      counts,
      rate,
      rank,
      exact,
      coverage,
    }))
  assert.deepEqual(scores(index), scores(scored))
  for (const p of original.predictions) {
    const entry = index.get(p.model)!.get(p.clip)!
    assert.deepEqual(entry.prediction, { text: p.text, cost: null })
    assert.deepEqual(entry.counts, scored.get(p.model)!.get(p.clip)!.counts)
    assert.equal(
      entry.clip,
      clips.find((clip) => clip.id === p.clip),
    )
  }
}

test('the static reader preserves every transcript, word edit count and unscored row', () => {
  roundTrip(release())
})

test('packing preserves response order and partial coverage, including silent responses', () => {
  const base = release()
  const extra = { id: 'test/partial', name: 'Partial', author: 'Test' }
  const trial = {
    ...base.predictions.find((p) => p.clip === 'swarm')!,
    model: extra.id,
    text: '',
    cost: null,
  }
  const current = {
    ...base,
    models: [extra, ...base.models],
    predictions: [trial, ...base.predictions.slice().reverse()],
  }
  roundTrip(current)
  assert.throws(
    () => pack({ ...current, predictions: [...current.predictions, trial] }, clips),
    /Duplicate/,
  )
  assert.throws(
    () => pack({ ...current, predictions: [{ ...trial, sha256: 'other' }] }, clips),
    /Wrong input/,
  )
  const privateRun = { ...current, attempts: [{ sensitive: true }] }
  assert.deepEqual(pack(privateRun, clips), pack(current, clips))
})
