import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clips } from '../scripts/dataset.ts'
import { release } from '../scripts/runs.ts'
import { indexPredictions, leaderboard } from '../src/core/summary.ts'
import type { Snapshot } from '../src/core/types.ts'
import { pack, unpack } from '../src/site/pack.ts'

function roundTrip(original: Snapshot) {
  const packed = pack(original, clips)
  const { snapshot, index } = unpack(JSON.parse(JSON.stringify(packed)), clips)
  assert.deepEqual(snapshot, original)
  const scored = indexPredictions(original, clips)
  assert.deepEqual(index, scored)
  assert.deepEqual(
    leaderboard(snapshot.models, index, clips),
    leaderboard(original.models, scored, clips),
  )
  for (const p of snapshot.predictions) {
    const entry = index.get(p.model)!.get(p.clip)!
    assert.equal(entry.prediction, p)
    assert.equal(
      entry.clip,
      clips.find((clip) => clip.id === p.clip),
    )
  }
}

test('the static reader restores every response, word edit count and unscored row', () => {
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
