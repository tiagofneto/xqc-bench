import { clips, models } from './dataset.ts'
import { asModel } from './openrouter.ts'
import { combine, empty, release, remaining, type Run, type RunSettings } from './runs.ts'

export type Selection = {
  fresh?: string
  models?: string
  add?: string
  clip?: string
  budget?: string
  'allow-unlisted'?: boolean
}

function list(arg?: string) {
  return (
    arg
      ?.split(',')
      .map((s) => s.trim())
      .filter(Boolean) ?? []
  )
}

/** Isolated targets travel with their run. A default extension always follows
 * current model flags and the environment. Both retain their spending guard. */
export function planRun(run: Run, options: Selection, env: NodeJS.ProcessEnv, original = release) {
  const prior = options.fresh ? run.settings : undefined
  const cap = run.settings?.budget
  const limit = env.XQC_BUDGET_USD === undefined ? (cap ?? 2) : Number(env.XQC_BUDGET_USD)
  const budget =
    options.budget !== undefined ? Number(options.budget) : Math.min(limit, cap ?? Infinity)
  if (!Number.isFinite(budget) || budget <= 0)
    throw new Error('Budget must be a positive number in USD.')

  const explicit = options.models !== undefined
  const base = explicit ? list(options.models) : (prior?.models ?? list(env.XQC_MODELS))
  if (explicit && !base.length) throw new Error('No models selected.')
  const ids = new Set([
    ...(base.length ? base : models.map((m) => m.id)),
    ...(!explicit && !prior ? list(env.XQC_EXTRA_MODELS) : []),
    ...list(options.add),
  ])
  const panel = [...ids].map((id) => asModel(id))
  const requested =
    options.clip === 'all'
      ? undefined
      : options.clip === undefined
        ? prior?.clips
        : list(options.clip)
  const selection = new Set(requested)
  const inputs = requested ? clips.filter((c) => selection.has(c.id)) : clips
  if (!inputs.length || (requested && inputs.length !== selection.size))
    throw new Error('Check clip IDs in data/clips.json.')
  const settings = { budget, models: [...ids], clips: inputs.map((c) => c.id) }
  const cache = combine(options.fresh ? empty() : original(), run)
  return { settings, panel, inputs, missing: remaining(panel, inputs, cache) }
}

// Print an offline continuation with explicit targets. --limit was per
// invocation. Only the user can opt back into charges with --live.
export function previewCommand(options: Selection, settings: RunSettings) {
  const parts = ['npm run bench --']
  if (options.fresh) parts.push('--fresh', options.fresh)
  else {
    parts.push('--models', settings.models.join(','))
    if (settings.clips.length !== clips.length) parts.push('--clip', settings.clips.join(','))
  }
  if (options['allow-unlisted']) parts.push('--allow-unlisted')
  return parts.join(' ')
}
