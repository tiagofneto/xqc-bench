import { parseArgs } from 'node:util'
import { clips } from './dataset.ts'
import { release } from './runs.ts'
import { observations, halves, paceCsv } from '../src/core/pace.ts'
import { indexPredictions } from '../src/core/summary.ts'
import { percent } from '../src/core/report.ts'
const { values } = parseArgs({ options: { model: { type: 'string' }, csv: { type: 'boolean' } } })
const snapshot = release()
const selected = snapshot.models.filter((m) => !values.model || values.model === m.id)
if (!selected.length)
  throw Error('Use an ID from data/models.json or omit --model for the full release.')
const points = observations(selected, indexPredictions(snapshot, clips), clips)
if (values.csv) process.stdout.write(paceCsv(points))
else {
  console.log('xQc Bench · Speech speed · ' + (values.model ?? selected.length + ' models'))
  const [slower, faster] = halves(points)
  for (const [label, summary] of [
    ['Slower', slower],
    ['Faster', faster],
  ] as const) {
    const { clips, words, errors, min, max, rate } = summary
    console.log(
      label +
        ' half · ' +
        Math.round(min) +
        '–' +
        Math.round(max) +
        ' wpm · ' +
        clips +
        ' clips · ' +
        words +
        ' words · ' +
        errors +
        ' errors · ' +
        percent(rate, 2) +
        ' WER',
    )
  }
  for (const [label, point] of [
    ['Fastest', points.at(-1)!],
    ['Highest WER', points.slice().sort((a, b) => b.rate - a.rate)[0]],
  ] as const)
    console.log(
      label +
        ' · ' +
        point.clip.title +
        ' · ' +
        Math.round(point.speed) +
        ' wpm · ' +
        percent(point.rate, 2) +
        ' WER · ' +
        point.exact +
        '/' +
        point.systems +
        ' exact',
    )
  console.log('WPM includes pauses. The halves are descriptive and have different content.')
}
