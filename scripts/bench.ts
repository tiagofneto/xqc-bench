import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { clips, models, readWav, root } from './dataset.ts'
import { duration } from '../src/core/types.ts'
import { asModel, catalog, client } from './openrouter.ts'
import {
  combine,
  defaultRun,
  empty,
  exposure,
  locked,
  readRun,
  release,
  remaining,
  runPath,
  saveJson,
} from './runs.ts'
import { dispatch, reserveUsd } from './dispatch.ts'

const help = `
npm run models                              List public OpenRouter STT models
npm run bench                               Plan only, offline
npm run bench -- --add deepgram/nova-3       Plan an extra model, reuse published results
npm run bench -- --add deepgram/nova-3 --live  Send uncached pairs
npm run bench -- --fresh replay-1 --live     Isolated replay, resume by repeating the name

  --live                  Opt into paid transcription
  --add ID,ID             Include more transcription slugs (XQC_EXTRA_MODELS)
  --models ID,ID          Override model list (XQC_MODELS)
  --clip ID,ID            Restrict to selected clip IDs
  --limit N               At most N missing model/clip pairs
  --fresh NAME            Separate cache, no published results
  --budget USD            Cumulative run guard (XQC_BUDGET_USD, default 2)
  --concurrency N         1–8 concurrent requests (default 2)
  --allow-unlisted        Skip the catalog check for a private model
`
function list(arg?: string) {
  return (
    arg
      ?.split(',')
      .map((s) => s.trim())
      .filter(Boolean) ?? []
  )
}
function positive(arg: string | undefined, fallback: number) {
  if (arg === undefined) return fallback
  const n = Number(arg)
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('Expected a positive integer.')
  return n
}
const usd = (n: number) => '$' + n.toFixed(6)

async function main() {
  if (process.argv[2] === 'models') {
    const available = await catalog()
    const ids = new Set(models.map((m) => m.id))
    for (const m of available) console.log(ids.has(m.id) ? '*' : ' ', m.id.padEnd(59), m.name)
    console.log(available.length + ' public transcription models. * = original xQc Bench panel.')
    return
  }
  const { values: v } = parseArgs({
    options: {
      live: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      add: { type: 'string' },
      models: { type: 'string' },
      clip: { type: 'string' },
      limit: { type: 'string' },
      fresh: { type: 'string' },
      budget: { type: 'string' },
      concurrency: { type: 'string' },
      'allow-unlisted': { type: 'boolean' },
    },
  })
  if (v.help) {
    console.log(help)
    return
  }
  const envFile = join(root, '.env')
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  const budget = Number(v.budget ?? process.env.XQC_BUDGET_USD ?? 2)
  const concurrency = positive(v.concurrency, 2)
  const limit = positive(v.limit, Infinity)
  if (concurrency > 8) throw new Error('Use at most 8 concurrent requests.')
  if (!Number.isFinite(budget) || budget <= 0)
    throw new Error('Budget must be a positive number in USD.')
  const base = list(v.models ?? process.env.XQC_MODELS)
  if (v.models !== undefined && !base.length) throw new Error('No models selected.')
  const ids = new Set([
    ...(base.length ? base : models.map((m) => m.id)),
    ...(v.models === undefined ? list(process.env.XQC_EXTRA_MODELS) : []),
    ...list(v.add),
  ])
  const panel = [...ids].map((id) => asModel(id))
  const selection = new Set(list(v.clip))
  const inputs = v.clip === undefined ? clips : clips.filter((c) => selection.has(c.id))
  if (!inputs.length || (v.clip !== undefined && inputs.length !== selection.size))
    throw new Error('Check clip IDs in data/clips.json.')
  if (v.fresh === defaultRun) throw new Error('Choose a run name other than “local”.')
  const name = v.fresh ?? defaultRun
  const path = runPath(name)

  async function plan() {
    const run = readRun(path)
    const cache = combine(v.fresh ? empty() : release(), run)
    const missing = remaining(panel, inputs, cache)
    const jobs = missing.slice(0, limit)
    const seconds = jobs.reduce((sum, j) => sum + duration(j.clip), 0)
    console.log(
      'Run ' +
        name +
        ' · ' +
        panel.length +
        (panel.length === 1 ? ' model × ' : ' models × ') +
        inputs.length +
        (inputs.length === 1 ? ' clip · ' : ' clips · ') +
        (panel.length * inputs.length - missing.length) +
        ' cached',
    )
    console.log(
      jobs.length +
        ' pairs planned (' +
        seconds.toFixed(2) +
        ' audio seconds) · ' +
        usd(exposure(run)) +
        ' charged or reserved of ' +
        usd(budget),
    )
    const counts = new Map<string, number>()
    for (const job of jobs) counts.set(job.model.id, (counts.get(job.model.id) ?? 0) + 1)
    for (const [id, n] of counts) console.log('  ' + id + ' × ' + n)
    if (!jobs.length) {
      console.log('Nothing to send.')
      return
    }
    if (!v.live) {
      console.log('Dry run. To submit audio to OpenRouter and incur charges, add --live.')
      return
    }

    // Validate every planned input and model before any paid call.
    if (exposure(run) + reserveUsd > budget + 1e-12)
      throw new Error('Insufficient budget for the next request.')
    for (const clip of new Set(jobs.map((j) => j.clip))) readWav(clip)
    const send = client(process.env.OPENROUTER_API_KEY ?? '')
    if (!v['allow-unlisted']) {
      const known = new Map((await catalog()).map((m) => [m.id, m]))
      for (const job of jobs) {
        const info = known.get(job.model.id)
        if (!info)
          throw new Error(
            job.model.id + ' is missing from the public STT catalog. Check npm run models.',
          )
        job.model = info
      }
    }
    let stopped = false
    const interrupt = () => {
      stopped = true
      console.error('Stopping after in-flight requests finish…')
    }
    process.on('SIGINT', interrupt)
    process.on('SIGTERM', interrupt)
    try {
      const result = await dispatch({
        run,
        jobs,
        budget,
        concurrency,
        send,
        stop: () => stopped,
        persist: (data) => saveJson(path, data),
        progress(a, n) {
          if (a.error) console.error(a.model + ' / ' + a.clip + ' · ' + a.error)
          else if (jobs.length <= 20 || n % 10 === 0 || n === jobs.length)
            console.log(
              n +
                '/' +
                jobs.length +
                ' · ' +
                a.model +
                ' / ' +
                a.clip +
                ' · ' +
                a.latencyMs +
                ' ms · ' +
                usd(exposure(run)) +
                ' charged or reserved',
            )
        },
      })
      const billed = run.attempts.reduce((sum, a) => sum + (a.cost ?? 0), 0)
      const unknown = run.attempts.filter((a) => a.cost === null).length
      console.log(
        'Saved ' +
          run.predictions.length +
          ' local responses · ' +
          usd(billed) +
          ' reported · ' +
          unknown +
          ' unpriced attempts',
      )
      if (run.attempts.some((a) => a.cost === 0))
        console.log('Some responses reported $0. Check any linked provider billing separately.')
      console.log('Score with npm run score' + (v.fresh ? ' -- --run ' + name : ''))
      if (result.failed.length)
        console.error('Stopped dispatching for ' + result.failed.join(', ') + '.')
      if (result.halted) console.error(result.halted)
      if (result.completed !== jobs.length || result.halted) process.exitCode = 1
    } finally {
      process.off('SIGINT', interrupt)
      process.off('SIGTERM', interrupt)
    }
  }
  if (v.live) await locked(path, plan)
  else await plan()
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'Benchmark failed.')
  process.exitCode = 1
})
