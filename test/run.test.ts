import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { clips, models, protocol, readWav, root } from '../scripts/dataset.ts'
import { asModel, catalog, client, type Reply } from '../scripts/openrouter.ts'
import {
  combine,
  empty,
  emptyRun,
  exposure,
  locked,
  readRun,
  release,
  remaining,
  runPath,
  saveJson,
  type Pair,
} from '../scripts/runs.ts'
import { dispatch, reserveUsd } from '../scripts/dispatch.ts'
import { planRun, previewCommand } from '../scripts/plan.ts'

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

test('unpriced responses and pending requests reserve budget across restarts', async () => {
  const base = defaults()
  const snapshots: number[] = []
  const result = await dispatch({
    ...base,
    concurrency: 6,
    budget: 2 * reserveUsd,
    send: async () => ({ ...ok, cost: null }),
    persist: (r) => snapshots.push(exposure(r)),
  })
  assert.equal(result.completed, 2)
  assert.match(result.halted, /Budget/)
  assert.equal(Math.max(...snapshots), 2 * reserveUsd)
  assert.equal(exposure(base.run), 2 * reserveUsd)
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

test('workers reuse an allowance as cheaper responses settle', async () => {
  for (const concurrency of [1, 2, 6]) {
    const base = defaults()
    let active = 0,
      maximum = 0
    const result = await dispatch({
      ...base,
      budget: 0.03,
      concurrency,
      send: async () => {
        maximum = Math.max(maximum, ++active)
        await new Promise<void>((r) => setImmediate(r))
        active--
        return { ...ok, cost: 0.001 }
      },
      persist: (run) => assert.ok(exposure(run) <= 0.03),
    })
    assert.equal(maximum, 1)
    assert.equal(result.completed, jobs.length)
    assert.equal(result.halted, '')
  }
})

test('queued workers stop on account, persistence or interrupt failures without leaking reservations', async () => {
  for (const mode of ['account', 'io', 'stop', 'overspend']) {
    const base = defaults()
    let stopped = false
    const work = dispatch({
      ...base,
      budget: 0.03,
      concurrency: 6,
      send: async () => {
        if (mode === 'account') return { http: 401, transient: false, cost: 0 }
        if (mode === 'stop') stopped = true
        return { ...ok, cost: mode === 'overspend' ? 0.04 : 0.003 }
      },
      stop: () => stopped,
      persist: (run) => {
        if (mode === 'io' && run.predictions.length) throw new Error('test write')
      },
    })
    if (mode === 'io') await assert.rejects(work, /test write/)
    else assert.ok((await work).halted)
    assert.equal(base.run.attempts.length, 1, mode)
    assert.equal(base.run.attempts[0].status, mode === 'account' ? 'failed' : 'ok')
  }
})

test('original data must be present and intact for any default extension plan', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'xqc-release-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'responses.json')
  const missing = () => release(file)
  const plan = () => planRun(emptyRun(), { add: 'deepgram/nova-3' }, {}, missing)
  assert.throws(plan, /Missing original/)
  const incomplete = release()
  incomplete.predictions.pop()
  saveJson(file, incomplete)
  assert.throws(plan, /checksum/)
  const isolated = planRun(emptyRun(), { fresh: 'redo', models: 'deepgram/nova-3' }, {}, missing)
  assert.equal(isolated.missing.length, clips.length)
})

test('a change in the frozen references or groups cannot silently affect a release score', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'xqc-frozen-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const check = () => release(undefined, tmp)
  const plan = () => planRun(emptyRun(), { add: 'deepgram/nova-3' }, {}, check)
  mkdirSync(join(tmp, 'data'))
  for (const name of ['clips', 'protocol', 'models', 'listening', 'sources']) {
    const file = 'data/' + name + '.json'
    assert.throws(check, (e) => e instanceof Error && e.message.includes(file))
    copyFileSync(join(root, file), join(tmp, file))
  }
  assert.equal(plan().missing.length, clips.length)
  for (const changed of [{ event: 'new-group' }, { reference: 'A new answer.' }]) {
    saveJson(join(tmp, 'data/clips.json'), [{ ...clips[0], ...changed }, ...clips.slice(1)])
    assert.throws(check, /clips\.json.*Restore/)
    assert.throws(plan, /clips\.json.*Restore/)
    const isolated = planRun(
      emptyRun(),
      { fresh: 'pilot', models: 'deepgram/nova-3', clip: clips[0].id },
      {},
      check,
    )
    assert.equal(isolated.missing.length, 1)
  }
})

test('one additional model reuses 600 responses and plans just 60 requests', () => {
  const flags = planRun(emptyRun(), { add: 'deepgram/nova-3' }, {})
  const env = planRun(emptyRun(), {}, { XQC_EXTRA_MODELS: 'deepgram/nova-3' })
  assert.deepEqual(flags, env)
  assert.equal(env.panel.length, 11)
  assert.equal(env.missing.length, clips.length)
  assert.ok(env.missing.every((p) => p.model.id === 'deepgram/nova-3'))
  assert.throws(() => planRun(emptyRun(), { models: '' }, {}), /No models/)
  assert.throws(() => planRun(emptyRun(), { clip: 'unknown' }, {}), /clip IDs/)
  assert.throws(() => planRun(emptyRun(), { budget: 'Infinity' }, {}), /Budget/)
  const configured = planRun(
    emptyRun(),
    { models: 'deepgram/nova-3', clip: 'swarm,rooftop' },
    {
      XQC_EXTRA_MODELS: 'something/else',
      XQC_MODELS: 'other/model',
    },
  )
  assert.equal(configured.missing.length, 2)
  assert.equal(
    previewCommand({}, configured.settings),
    'npm run bench -- --models deepgram/nova-3 --clip swarm,rooftop',
  )
})

test('named runs remember the target panel, clip selection and budget when resumed', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'xqc-resume-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const file = runPath('reader', folder)
  const initial = {
    fresh: 'reader',
    models: 'deepgram/nova-3',
    clip: 'swarm,cursive',
    budget: '0.08',
  }
  const run = emptyRun()
  const plan = planRun(run, initial, {})
  run.settings = plan.settings
  await dispatch({
    ...defaults(),
    run,
    jobs: plan.missing.slice(0, 1),
    budget: plan.settings.budget,
    persist: (r) => saveJson(file, r),
  })
  const previous = readRun(file)
  const resume = planRun(
    previous,
    { fresh: initial.fresh },
    { XQC_MODELS: 'other/slug', XQC_BUDGET_USD: '4' },
  )
  assert.deepEqual(resume.settings, plan.settings)
  assert.equal(resume.missing.length, 1)
  assert.equal(resume.missing[0].clip.id, 'swarm')
  assert.equal(previewCommand(initial, plan.settings), 'npm run bench -- --fresh reader')
  const lower = planRun(previous, { fresh: 'reader' }, { XQC_BUDGET_USD: '.05' })
  assert.equal(lower.settings.budget, 0.05)
  const extend = planRun(
    previous,
    { fresh: 'reader', add: 'other/model', clip: 'all', budget: '1' },
    {},
  )
  assert.equal(extend.settings.budget, 1)
  assert.equal(extend.inputs.length, clips.length)
  assert.equal(extend.panel.length, 2)
  assert.equal(extend.missing.length, 2 * clips.length - 1)
  const local = planRun(previous, { add: 'other/model' }, {})
  assert.equal(local.settings.budget, 0.08)
  assert.equal(local.missing.length, clips.length)
  assert.equal(local.panel.length, models.length + 1)
})
