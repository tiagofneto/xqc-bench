import { AudioLines } from 'lucide-react'
import type { personal } from '../core/challenge'
import { percent } from '../core/report'
import { ModelIcon } from './icons'

export function AgainstPanel({
  stats,
  size,
  label,
}: {
  stats: ReturnType<typeof personal>
  size: number
  label: string
}) {
  const { panel, rate, exact } = stats
  const people = [
    ...panel.map((r) => ({ name: r.model.name, model: r.model, rate: r.rate!, exact: r.exact })),
    { name: label, model: null, rate, exact },
  ].sort((a, b) => a.rate - b.rate)
  return (
    <div className="challenge-results">
      <table>
        <caption className="sr">
          Results on the same {size} {size === 1 ? 'clip' : 'clips'}, including{' '}
          {label.toLowerCase()}
        </caption>
        <thead>
          <tr className="small-row chart-labels">
            <th scope="col">
              <span aria-hidden>#</span>
              <span className="sr">Rank</span>
            </th>
            <th scope="col">Transcriber</th>
            <th scope="col">Exact clips</th>
            <th scope="col">WER</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr
              key={p.model?.id ?? 'you'}
              className={'small-row number ' + (!p.model ? 'mine' : '')}
            >
              <td>{1 + people.findIndex((other) => other.rate === p.rate)}</td>
              <th scope="row">
                <strong>
                  {p.model ? (
                    <ModelIcon model={p.model} size={19} />
                  ) : (
                    <AudioLines size={19} aria-hidden />
                  )}
                  {p.name}
                </strong>
              </th>
              <td>
                {p.exact} / {size}
              </td>
              <td>{percent(p.rate, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
