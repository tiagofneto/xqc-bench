import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, LockKeyhole, RotateCcw } from 'lucide-react'
import { draw, personal, roundLength, isSeed } from '../core/challenge'
import { percent } from '../core/report'
import { words } from '../core/normalize'
import { errors, wer } from '../core/wer'
import type { ScoredClip } from '../core/summary'
import { clipLink, clips, index, models } from './data'
import { CopyButton } from './shared'
import { Changes, CountLabel, Legend } from './difference'
import { Player, type PlayHandle } from './player'
import { TranscriptLabel, type WritingPlayer } from './replay-control'
import { answerLimit, recordRound, savedRound, type Progress } from './round-progress'
import { AgainstPanel } from './against-panel'

function newRound() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] || 1
  return '#/challenge/' + n.toString(16).padStart(8, '0')
}

export function continueOrStart() {
  const saved = savedRound()
  return saved ? '#/challenge/' + saved.seed : newRound()
}

function CopyRound({ seed }: { seed: string }) {
  return location.protocol === 'file:' ? (
    <CopyButton text={seed.toLowerCase()} label="Copy round code" />
  ) : (
    <CopyButton
      label="Copy challenge link"
      text={new URL('#/challenge/' + seed.toLowerCase(), location.origin + location.pathname).href}
    />
  )
}

function EnterRound({ seed }: { seed: string }) {
  const [value, setValue] = useState('')
  const code = value.toLowerCase().trim()
  const same = code === seed.toLowerCase()
  return (
    <details className="enter-round">
      <summary>Have a round code?</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (isSeed(code) && !same) location.hash = '#/challenge/' + code
        }}
      >
        <label htmlFor="round-code">Round code</label>
        <div>
          <input
            id="round-code"
            type="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="8 characters"
            aria-describedby="code-feedback"
            maxLength={16}
          />
          <button type="submit" className="button outline" disabled={!isSeed(code) || same}>
            Open round
          </button>
        </div>
        <p className="round-note" id="code-feedback" role="status">
          {same
            ? 'This round is already open.'
            : code && !isSeed(code)
              ? 'Enter an eight-character code using 0–9 and A–F.'
              : 'A code opens the same five clips in the same order.'}
        </p>
      </form>
    </details>
  )
}

function progress(i: number) {
  return (
    <div className="stages" aria-hidden>
      {Array.from({ length: roundLength }, (_, step) => (
        <span key={step} className={step < i ? 'done' : step === i ? 'now' : ''} />
      ))}
    </div>
  )
}

function Prompt({
  player,
  text,
  write,
  submit,
}: {
  player: WritingPlayer
  text: string
  write: (text: string) => void
  submit: (text: string) => void
}) {
  const valid = words(text).length > 0
  return (
    <form
      className="answer"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) submit(text)
      }}
    >
      <TranscriptLabel field="transcript" player={player}>
        What did you hear?
      </TranscriptLabel>
      <textarea
        id="transcript"
        value={text}
        onChange={(e) => write(e.target.value)}
        autoComplete="off"
        autoCorrect="off"
        maxLength={answerLimit}
        placeholder="Type your transcript…"
        rows={4}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && valid) {
            e.preventDefault()
            submit(text)
          }
        }}
      />
      <div className="answer-buttons">
        <button type="button" className="text-button" onClick={() => submit('')}>
          Skip <span>(all words missed)</span>
        </button>
        <button type="submit" className="button primary" disabled={!valid}>
          Check answer <ArrowRight size={16} />
        </button>
      </div>
    </form>
  )
}

function Reveal({
  clip,
  text,
  next,
  last,
}: {
  clip: ScoredClip
  text: string
  next: () => void
  last: boolean
}) {
  const { counts, rate, panel, rank, tied } = personal([clip], [text], models, index)
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <section className="answer reveal">
      <h2 tabIndex={-1} ref={ref}>
        {!errors(counts) ? (
          <>
            <Check size={17} /> Exact match
          </>
        ) : (
          <>
            <CountLabel counts={counts} /> in {counts.referenceWords} words · {percent(rate)} WER
          </>
        )}
      </h2>
      <p>
        {tied ? 'Tied at rank ' : 'Rank '}
        {rank} of {panel.length + 1} on this clip, including you.
      </p>
      <h3>AI-assisted reference</h3>
      <p>{clip.reference}</p>
      <h3>Your words after normalization</h3>
      <p>
        <Changes reference={clip.reference} text={text} />
      </p>
      {errors(counts) > 0 && <Legend />}
      <div className="answer-buttons">
        <a className="text-button" href={clipLink(clip)} target="_blank" rel="noopener noreferrer">
          Compare models <ArrowUpRight size={15} />
        </a>
        <button type="button" className="button primary" onClick={next}>
          {last ? 'See results' : 'Next clip'}
          <ArrowRight size={16} />
        </button>
      </div>
    </section>
  )
}

function Finish({
  selection,
  answers,
  seed,
}: {
  selection: ScoredClip[]
  answers: string[]
  seed: string
}) {
  const stats = personal(selection, answers, models, index)
  const { outcomes, counts, panel, rank, tied } = stats
  const total = panel.length + 1
  return (
    <div className="finish">
      <h1>Your results</h1>
      <p className="challenge-intro">
        You {tied ? 'tied for' : 'ranked'}{' '}
        <strong>
          #{rank} of {total}
        </strong>{' '}
        on these {selection.length} clips. You made {errors(counts)} word{' '}
        {errors(counts) === 1 ? 'error' : 'errors'} across {counts.referenceWords} words.
      </p>
      <div className="challenge-toolbar">
        <a className="button primary" href={newRound()}>
          <RotateCcw size={15} /> Try another set
        </a>
        <CopyRound seed={seed} />
      </div>
      <AgainstPanel stats={stats} size={selection.length} label="You" />
      <p className="round-note">
        This round allows replays and slower playback. Each model had one pass at the original
        speed. See the <a href="#/">full benchmark</a> for all scored clips.
      </p>
      <h2>Review your answers</h2>
      {selection.map((clip, i) => (
        <details key={clip.id} className="drawer answer-review">
          <summary>
            {clip.title}
            <span>{percent(wer(outcomes[i]))}</span>
          </summary>
          <p>{answers[i] || 'Skipped'}</p>
          <p>
            <Changes reference={clip.reference} text={answers[i]} />
          </p>
          <a href={clipLink(clip)} target="_blank" rel="noopener noreferrer" className="clip-link">
            Play and compare <ArrowUpRight size={14} />
          </a>
        </details>
      ))}
    </div>
  )
}

export function Challenge({ seed }: { seed: string }) {
  const [selection] = useState(() => draw(clips, seed))
  function empty(): Progress {
    return { seed: seed.toLowerCase(), question: 0, answers: [], draft: '' }
  }
  const [round, setRound] = useState<Progress>(() => {
    const saved = savedRound()
    return saved?.seed === seed.toLowerCase() ? saved : empty()
  })
  const { answers, question, draft } = round
  const [resumed, showResume] = useState(answers.length > 0 || draft !== '')
  const player = useRef<PlayHandle>(null)
  const clip = selection[question]
  const participants = models.filter((m) => selection.every((c) => index.get(m.id)?.has(c.id)))
  function keep(newState: Progress) {
    setRound(newState)
    recordRound(newState)
  }
  function advance(restart = false) {
    showResume(false)
    keep(restart ? empty() : { ...round, question: question + 1 })
    window.scrollTo(0, 0)
    document.getElementById('main')?.focus({ preventScroll: true })
  }
  return (
    <div className="wrap page challenge">
      {!clip ? (
        <Finish selection={selection} answers={answers} seed={seed} />
      ) : (
        <>
          <h1>Test yourself</h1>
          <p className="challenge-intro">
            Transcribe five clips and compare your score with {participants.length} models. Keep
            fillers and repetitions. Capitalization and punctuation don’t count.
          </p>
          <div className="round" key={clip.id + (resumed ? 'resumed' : '')}>
            <div className="round-title">
              <span>
                Clip {question + 1} of {selection.length}
              </span>
              {progress(question)}
            </div>
            <Player clip={clip} mode="blind" ref={player} />
            {answers.length <= question ? (
              <Prompt
                player={player}
                text={draft}
                write={(draft) => keep({ ...round, draft })}
                submit={(text) => keep({ ...round, answers: [...answers, text], draft: '' })}
              />
            ) : (
              <Reveal
                clip={clip}
                text={answers[question]}
                next={() => advance()}
                last={question === selection.length - 1}
              />
            )}
          </div>
          <div className="challenge-foot">
            <p>
              <LockKeyhole size={14} />
              {resumed ? (
                <>
                  Resumed in this tab.{' '}
                  <button className="restart-round" type="button" onClick={() => advance(true)}>
                    Start over
                  </button>
                </>
              ) : (
                'Your answers stay in this tab.'
              )}
            </p>
            <CopyRound seed={seed} />
          </div>
          <p className="round-note">
            Scores use AI-assisted references and word error rate. Lower is better. Clips may
            contain profanity.
          </p>
          {location.protocol === 'file:' && question === 0 && answers.length === 0 && (
            <EnterRound seed={seed} />
          )}
        </>
      )}
    </div>
  )
}
