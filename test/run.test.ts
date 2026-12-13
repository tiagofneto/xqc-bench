import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { clips, models, protocol, readWav } from '../scripts/dataset.ts'
import { asModel, catalog, client, type Reply } from '../scripts/openrouter.ts'
import {
  combine,
  empty,
  emptyRun,
  exposure,
  locked,
  readRun,
  remaining,
  runPath,
  saveJson,
  type Pair,
} from '../scripts/runs.ts'
import { dispatch, reserveUsd } from '../scripts/dispatch.ts'

const inputs = clips.slice(0, 3)
const panel = models.slice(0, 2)
const jobs = remaining(panel, inputs, empty())
const sample = jobs[0]
const ok: Reply = { data: { text: 'Hello' }, cost: 0.003, http: 200, transient: false }
const defaults = () => ({
  run: emptyRun(),
  jobs,
  budget: 1,
  concurrency: 2,
  send: async () => ok,
  persist: () => {},
  sleep: async () => {},
})

test('paid requests contain the canonical bytes and neutral settings only', async () => {
  let calls = 0
  const send = client('test-sentinel', async (url, init) => {
    assert.equal(url, protocol.api)
    assert.equal(init?.method, 'POST')
    assert.equal(init?.redirect, 'error')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-sentinel')
    assert.deepEqual(JSON.parse(String(init?.body)), {
      input_audio: { data: readWav(sample.clip).toString('base64'), format: 'wav' },
      model: sample.model.id,
      language: 'en',
      response_format: 'json',
    })
    calls++
    return Response.json({ text: '  ', usage: { seconds: 4, cost: 0.001 }, private: 'NEVER_SAVE' })
  })
  const reply = await send(sample)
  assert.equal(calls, 1)
  assert.equal(reply.data?.text, '  ')
  assert.equal(reply.cost, 0.001)
  assert.equal(JSON.stringify(reply).includes('NEVER_SAVE'), false)
  assert.throws(() => client(''))
  assert.throws(() => readWav({ ...sample.clip, sha256: 'bad' }))
})

test('invalid results and account errors do not silently become empty transcripts', async () => {
  for (const [status, body, transient] of [
    [401, { error: 'private text' }, false],
    [400, { error: 'private text' }, false],
    [429, null, true],
    [200, { missing: true }, true],
    [503, null, true],
  ] as const) {
    const send = client('test-sentinel', async () => Response.json(body, { status }))
    const response = await send(sample)
    assert.equal(response.http, status)
    assert.equal(response.transient, transient)
    assert.equal(response.cost, null)
    assert.ok(!response.data && !JSON.stringify(response).includes('private'))
  }
  assert.equal(
    (await client('t', async () => Response.json({ text: '', usage: { cost: 0 } }))(sample)).data
      ?.text,
    '',
  )
  assert.equal(
    (
      await client('t', async () => {
        throw new Error('test')
      })(sample)
    ).error,
    'network',
  )
})

test('catalog maps new slugs and protects pinned labels', async () => {
  assert.throws(() => asModel('bad slug'))
  const sample = await catalog(async (url, init) => {
    assert.equal(url, protocol.api + '/models')
    assert.equal(init?.headers, undefined)
    return Response.json({
      data: [
        { id: panel[0].id, name: 'a/b' },
        { id: 'test/example', name: 'Lab: Test' },
      ],
    })
  })
  assert.deepEqual(sample, [panel[0], { id: 'test/example', author: 'Lab', name: 'Test' }])
})

test('pending requests reserve budget before dispatch including across restarts', async () => {
  const base = defaults()
  const snapshots: number[] = []
  const result = await dispatch({
    ...base,
    concurrency: 6,
    budget: 2 * reserveUsd,
    persist: (r) => snapshots.push(exposure(r)),
  })
  assert.equal(result.completed, 2)
  assert.match(result.halted, /Budget/)
  assert.equal(Math.max(...snapshots), 2 * reserveUsd)
  assert.equal(exposure(base.run), 0.006)
  const continuation = remaining(panel, inputs, base.run)
  assert.equal(continuation.length, 4)
  assert.deepEqual(continuation, jobs.slice(2))
  const finished = await dispatch({ ...base, jobs: continuation })
  assert.equal(finished.completed, 4)
  assert.equal(remaining(panel, inputs, base.run).length, 0)
  assert.equal(base.run.predictions.length, 6)
})

test('a failed attempt retains a conservative allowance, success is charged once', async () => {
  const base = defaults()
  let calls = 0
  const backoffs: number[] = []
  const result = await dispatch({
    ...base,
    jobs: [sample],
    send: async () =>
      ++calls === 1 ? { transient: true, http: 429, retryAfter: 4, cost: null } : ok,
    sleep: async (ms) => {
      backoffs.push(ms)
    },
  })
  assert.equal(calls, 2)
  assert.deepEqual(backoffs, [4000])
  assert.equal(result.completed, 1)
  assert.equal(base.run.predictions.length, 1)
  assert.equal(exposure(base.run), reserveUsd + 0.003)
  assert.deepEqual(
    base.run.attempts.map((a) => a.status),
    ['failed', 'ok'],
  )
  assert.throws(() => combine(base.run, base.run))
})

test('retry ceiling, model-specific failures and account errors', async () => {
  const base = defaults()
  const process = async ({ model }: Pair) =>
    model.id === panel[0].id ? { http: 502, cost: null, transient: true } : ok
  const result = await dispatch({ ...base, concurrency: 1, send: process })
  assert.deepEqual(result.failed, [panel[0].id])
  assert.equal(base.run.attempts.filter((a) => a.status === 'failed').length, 3)
  assert.equal(base.run.predictions.length, 3)
  const account = defaults()
  const stop = await dispatch({
    ...account,
    concurrency: 1,
    send: async () => ({ http: 402, cost: null, transient: false }),
  })
  assert.equal(account.run.attempts.length, 1)
  assert.match(stop.halted, /402/)
})

test('atomic cache, lock, bad paths and mismatched settings', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'xqc-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const path = runPath('new', folder)
  assert.throws(() => runPath('../file', folder))
  assert.deepEqual(readRun(path), emptyRun())
  await locked(path, async () => {
    assert.ok(existsSync(path + '.lock'))
    await assert.rejects(
      locked(path, async () => {}),
      /locked/,
    )
    const base = defaults()
    await dispatch({ ...base, persist: (r) => saveJson(path, r) })
    const restored = readRun(path)
    assert.equal(remaining(panel, inputs, restored).length, 0)
    saveJson(path, { ...base.run, requestHash: 'different' })
    assert.throws(() => readRun(path), /configuration/)
  })
  assert.ok(!existsSync(path + '.lock'))
})

test('the first purchased response is saved even if another worker fails', async () => {
  const base = defaults()
  await assert.rejects(
    dispatch({
      ...base,
      send: async (pair) => {
        if (pair === jobs[0]) throw new Error('disk')
        return ok
      },
    }),
    /disk/,
  )
  assert.equal(base.run.predictions.length, 1)
  assert.equal(exposure(base.run), reserveUsd + 0.003)
})

test('zero-dollar responses retain an allowance for upstream BYOK costs', async () => {
  const base = defaults()
  await dispatch({ ...base, send: async () => ({ ...ok, cost: 0 }) })
  assert.equal(base.run.predictions[0].cost, 0)
  assert.ok(exposure(base.run) > 0 && exposure(base.run) < jobs.length * reserveUsd)
})
