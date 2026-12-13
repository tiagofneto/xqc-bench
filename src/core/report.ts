import { bootstrap, interval, pairedInterval } from './bootstrap.ts'
import { errors } from './wer.ts'
import { scored, wordCount, type Row } from './summary.ts'
import { duration, type Clip } from './types.ts'

export const percent = (n: number, digits = 1) => (n * 100).toFixed(digits) + '%'
const round = (n: number, dp = 10) => Number(n.toFixed(dp))
const pair = ([a, b]: [number, number]) => [round(a), round(b)] as const

export function report(
  rows: Row[],
  selection: Clip[],
  resampling: { draws: number; seed: number; group: string },
) {
  const eligible = selection.filter(scored)
  const rates = bootstrap(rows, selection, resampling)
  const best = rows[0]?.model.id
  const baseline = rates.get(best)
  return {
    clips: selection.length,
    scored: eligible.length,
    seconds: round(
      eligible.reduce((t, c) => t + duration(c), 0),
      3,
    ),
    referenceWords: wordCount(eligible),
    events: new Set(eligible.map((c) => c.event)).size,
    metric: 'corpus-wer',
    units: 'fraction',
    resampling,
    comparisonModel: baseline ? best : null,
    results: rows.map((r) => {
      const draws = rates.get(r.model.id)
      return {
        rank: r.rank,
        model: r.model.id,
        name: r.model.name,
        responses: r.entries.length,
        scoredResponses: r.coverage,
        wer: r.rate === null ? null : round(r.rate),
        interval95: draws ? pair(interval(draws)) : null,
        difference95: draws && baseline ? pair(pairedInterval(draws, baseline)) : null,
        exactClips: r.exact,
        errors: errors(r.counts),
        ...r.counts,
        reportedCostUsd: r.cost === null ? null : round(r.cost),
      }
    }),
  }
}

export type Report = ReturnType<typeof report>

// Numeric columns and model IDs only. Raw transcripts are provided as JSON
// to avoid treating arbitrary model-generated text as spreadsheet formulas.
export function scoreCsv(report: Report) {
  const header = [
    'rank',
    'model',
    'wer',
    'low_95',
    'high_95',
    'exact_clips',
    'errors',
    'substitutions',
    'deletions',
    'insertions',
    'reference_words',
    'scored_responses',
    'scored_clips',
    'responses',
    'total_clips',
    'reported_cost_usd',
  ]
  const rows = report.results.map((r) => [
    r.rank,
    r.model,
    r.wer,
    r.interval95?.[0],
    r.interval95?.[1],
    r.exactClips,
    r.errors,
    r.substitutions,
    r.deletions,
    r.insertions,
    r.referenceWords,
    r.scoredResponses,
    report.scored,
    r.responses,
    report.clips,
    r.reportedCostUsd,
  ])
  return (
    [header, ...rows]
      .map((row) =>
        row
          .map((cell) => {
            if (typeof cell !== 'string') return cell ?? ''
            const escaped = /^[\s=+@-]/.test(cell) ? "'" + cell : cell
            return '"' + escaped.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n') + '\r\n'
  )
}
