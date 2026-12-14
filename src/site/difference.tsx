import { Fragment } from 'react'
import { align, errors, type Counts } from '../core/wer'

export function Changes({ reference, text }: { reference: string; text: string }) {
  const { steps } = align(reference, text)
  return (
    <span className="changes">
      {steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          {step.kind === 'equal' ? (
            step.word
          ) : step.kind === 'insertion' ? (
            <ins className="extra" title="Extra word">
              <span className="sr">Extra word </span>
              {step.word}
            </ins>
          ) : step.kind === 'deletion' ? (
            <del className="missing" title="Missing word">
              <span className="sr">Missing word </span>
              {step.expected}
            </del>
          ) : (
            <span
              className="replacement"
              title={'Replaced “' + step.expected + '” with “' + step.word + '”'}
            >
              <span className="sr">Replaced </span>
              <del>{step.expected}</del> <span className="sr">with </span>
              <ins>{step.word}</ins>
            </span>
          )}
        </Fragment>
      ))}
    </span>
  )
}

export function Legend() {
  return (
    <div className="legend">
      <span>
        <i className="dot swapped" />
        Replaced
      </span>
      <span>
        <i className="dot missing" />
        Missing
      </span>
      <span>
        <i className="dot extra" />
        Extra
      </span>
    </div>
  )
}

export function CountLabel({ counts }: { counts: Counts }) {
  const n = errors(counts)
  return (
    <span>
      {n} {n === 1 ? 'error' : 'errors'}
    </span>
  )
}
