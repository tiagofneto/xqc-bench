import { parseArgs } from 'node:util'
import { clips, protocol } from './dataset.ts'
import { loadResults, release } from './runs.ts'
import { indexPredictions, leaderboard } from '../src/core/summary.ts'
import { percent, report, scoreCsv } from '../src/core/report.ts'

const help = `
npm run score                                  Release + local extensions
npm run score -- --release                     Frozen release only
npm run score -- --run replay-1                Isolated run
npm run score -- --agreement                   High-confidence references
npm run score -- --category Coding             Single category
npm run score -- --clip six-consoles            Single clip
npm run --silent score -- --json > scores.json
npm run --silent score -- --csv > scores.csv
`

function main() {
  const { values: v } = parseArgs({
    options: {
      release: { type: 'boolean' },
      run: { type: 'string' },
      agreement: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      category: { type: 'string' },
      clip: { type: 'string' },
      json: { type: 'boolean' },
      csv: { type: 'boolean' },
    },
  })
  if (v.help) {
    console.log(help)
    return
  }
  if (v.json && v.csv) throw new Error('Choose a single format.')
  if (v.release && v.run) throw new Error('Choose either --release or --run.')
  const snapshot = v.release ? release() : loadResults(v.run)
  if (!snapshot.models.length) throw new Error('No responses available in this run.')
  const selection = clips.filter(
    (c) =>
      (!v.agreement || c.review === 'Agreement') &&
      (!v.category || c.category.toLowerCase() === v.category.toLowerCase()) &&
      (!v.clip || c.id === v.clip),
  )
  if (!selection.length) throw new Error('No matching clips.')
  const index = indexPredictions(snapshot, clips)
  const result = report(
    leaderboard(snapshot.models, index, selection),
    selection,
    protocol.resampling,
  )
  if (v.json) return console.log(JSON.stringify(result, null, 2))
  if (v.csv) {
    process.stdout.write(scoreCsv(result))
    return
  }
  console.log(
    `xQc Bench v${protocol.edition}  ·  ${result.scored} scored / ${result.clips} selected  ·  ${result.referenceWords} words  ·  ${result.events} events`,
  )
  const lines = result.results.map((r) =>
    [
      r.rank ?? '–',
      r.name,
      r.wer === null ? '–' : percent(r.wer, 2),
      r.interval95 && result.events > 1 ? r.interval95.map((n) => percent(n)).join('–') : '–',
      r.exactClips,
      r.substitutions,
      r.deletions,
      r.insertions,
      r.scoredResponses + '/' + result.scored,
    ].map(String),
  )
  const table = [
    ['#', 'Model', 'WER', '95% range', 'Exact', 'Sub', 'Del', 'Ins', 'Coverage'],
    ...lines,
  ]
  const widths = table[0].map((_, i) => Math.max(...table.map((line) => line[i].length)))
  for (const line of table)
    console.log(
      line
        .map((text, i) => (i === 1 ? text.padEnd(widths[i]) : text.padStart(widths[i])))
        .join('  '),
    )
  if (result.scored)
    console.log('Lower WER is better. Only complete coverage is ranked. See docs/protocol.md.')
  else console.log('Unresolved audio has no reference. No scores or ranks.')
}

try {
  main()
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Scoring failed.')
  process.exitCode = 1
}
