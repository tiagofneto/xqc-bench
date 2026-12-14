import { existsSync, readFileSync, mkdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { clips, requestHash, root, sha256 } from './dataset.ts'
import metadata from '../results/run.json' with { type: 'json' }
import { indexPredictions } from '../src/core/summary.ts'
import type { Clip, Model, Snapshot } from '../src/core/types.ts'

export const releaseFile = join(root, 'results/responses.json')
export const localFolder = join(root, '.local/runs')
export const defaultRun = 'local'

export type Attempt = {
  clip: string
  model: string
  sha256: string
  date: string
  reserve: number
  status: 'pending' | 'ok' | 'failed'
  cost: number | null
  latencyMs?: number
  http?: number
  error?: string
}

export type RunSettings = { budget: number; models: string[]; clips: string[] }
export type Run = Snapshot & { attempts: Attempt[]; settings?: RunSettings }
export type Pair = { model: Model; clip: Clip }
export const empty = (): Snapshot => ({ schema: 1, requestHash, models: [], predictions: [] })
export const emptyRun = (): Run => ({ ...empty(), attempts: [] })

export function runPath(name: string, folder = localFolder) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(name))
    throw new Error('Use a simple alphanumeric run name with dashes or underscores.')
  return join(folder, name + '.json')
}

function parseSnapshot(data: Buffer, file: string, inputs = clips): Snapshot {
  const snapshot = JSON.parse(data.toString('utf8'))
  if (snapshot.schema !== 1 || snapshot.requestHash !== requestHash) {
    throw new Error('Different request configuration in ' + file + '. Use a new isolated run.')
  }
  indexPredictions(snapshot, inputs)
  return snapshot
}

export function readRun(path: string, inputs = clips): Run {
  if (!existsSync(path)) return emptyRun()
  const run = parseSnapshot(readFileSync(path), path, inputs) as Run
  if (!Array.isArray(run.attempts) || !Number.isFinite(exposure(run)))
    throw new Error('Invalid run ledger.')
  if (run.settings !== undefined) {
    const { budget, models, clips: saved } = run.settings
    if (
      !Number.isFinite(budget) ||
      budget <= 0 ||
      [models, saved].some(
        (ids) => !Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string'),
      )
    )
      throw new Error('Invalid saved run settings.')
  }
  return run
}

const frozen = [
  'data/clips.json',
  'data/protocol.json',
  'data/models.json',
  'data/listening.json',
  'data/sources.json',
] as const

// Integrity covers editorial choices as well as predictions. In particular,
// edits to an event ID or reference text would leave all audio hashes intact.
function checkInputs(base: string) {
  for (const file of frozen) {
    const path = join(base, file)
    if (!existsSync(path) || sha256(readFileSync(path)) !== metadata.sha256[file]) {
      throw new Error('The original input ' + file + ' is missing or changed. Restore it from Git.')
    }
  }
}

export function release(file = releaseFile, inputRoot = root): Snapshot {
  // A missing or truncated cache must never schedule the original 600 paid
  // requests when someone only asked to add a model.
  const restore = 'Restore results/responses.json from Git or use --fresh NAME for an isolated run.'
  if (!existsSync(file)) throw new Error('Missing original results. ' + restore)
  const data = readFileSync(file)
  if (sha256(data) !== metadata.sha256['results/responses.json'])
    throw new Error('Original results failed the checksum. ' + restore)
  checkInputs(inputRoot)
  return parseSnapshot(data, file)
}

export function combine(original: Snapshot, extra: Snapshot): Snapshot {
  if (original.requestHash !== extra.requestHash) throw new Error('Mismatched API settings.')
  const pinned = new Set(original.models.map((m) => m.id))
  const models = [...original.models, ...extra.models.filter((m) => !pinned.has(m.id))]
  const combined = {
    ...empty(),
    models,
    predictions: [...original.predictions, ...extra.predictions],
  }
  indexPredictions(combined, clips)
  return combined
}

export function loadResults(name?: string): Snapshot {
  if (!name) return combine(release(), readRun(runPath(defaultRun)))
  if (name === defaultRun)
    throw new Error('Omit --run to include local extensions with the release.')
  const file = runPath(name)
  if (!existsSync(file)) throw new Error('Run does not exist: ' + name)
  return readRun(file)
}

export function remaining(models: Model[], selection: Clip[], cache: Snapshot): Pair[] {
  const index = indexPredictions(cache, clips)
  return selection.flatMap((clip) =>
    models.flatMap((model) => (index.get(model.id)?.has(clip.id) ? [] : [{ model, clip }])),
  )
}

// A reported zero can coexist with upstream charges on a linked provider key.
// Keep a small allowance for short clips even when the response says zero.
export const zeroCostAllowance = 0.005

export function exposure(run: Run) {
  return run.attempts.reduce((sum, attempt) => {
    const amount = attempt.cost ?? attempt.reserve
    if (typeof amount !== 'number' || amount < 0) throw new Error('Invalid cost in ledger.')
    return sum + (amount === 0 ? zeroCostAllowance : amount)
  }, 0)
}

export function saveJson(path: string, obj: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true })
  renameSync(tmp, path)
}

// Keep parallel invocations from purchasing the same matrix twice. A killed
// process leaves a lock. Never discard it based only on elapsed time.
export async function locked<T>(path: string, fn: () => Promise<T>): Promise<T> {
  const file = path + '.lock'
  mkdirSync(dirname(path), { recursive: true })
  const owner = JSON.stringify({ host: hostname(), pid: process.pid })
  try {
    writeFileSync(file, owner, { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    throw new Error(
      'Run already locked. If a prior process died, verify the host and PID in ' +
        file +
        ' and remove just that lock.',
    )
  }
  try {
    return await fn()
  } finally {
    if (existsSync(file) && readFileSync(file, 'utf8') === owner) unlinkSync(file)
  }
}
