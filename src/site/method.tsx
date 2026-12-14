import { useState } from 'react'
import { Play, Pause } from 'lucide-react'
import { wordCount } from '../core/summary'
import { align, errors, wer } from '../core/wer'
import { percent } from '../core/report'
import panel from '../../data/models.json'
import { clips, eligible, unresolved, index, sources, protocol } from './data'
import { Select } from './shared'
import { Changes, Legend } from './difference'
import { usePreview } from './preview'

const events = new Set(eligible.map((c) => c.event)).size
const stats = [
  [clips.length, 'Recordings'],
  [eligible.length, 'Scored clips'],
  [wordCount(eligible), 'Reference words'],
  [events, 'Stream events'],
] as const

const example = clips.find((c) => c.id === 'theseus')!
const reference = example.reference!
const options = panel.models.map((m) => ({ value: m.id, label: m.name }))

function WorkedExample() {
  const [selected, setSelected] = useState('openai/gpt-transcribe')
  const text = index.get(selected)!.get(example.id)!.prediction.text
  const { counts } = align(reference, text)
  const audio = usePreview()
  const Toggle = audio.active ? Pause : Play
  return (
    <section className="worked" aria-labelledby="example-heading">
      <div className="worked-heading">
        <h3 id="example-heading">Worked example</h3>
        <button type="button" className="clip-link" onClick={() => audio.toggle(example)}>
          <Toggle size={13} fill="currentColor" aria-hidden />
          {audio.active ? 'Pause' : 'Play clip'}
        </button>
      </div>
      {audio.error && <p role="alert">{audio.error}</p>}
      <div>
        <strong>Reference</strong>
        <p>{reference}</p>
      </div>
      <div>
        <Select label="Example model" options={options} value={selected} onChange={setSelected} />
        <p>{text}</p>
      </div>
      <div>
        <strong>Normalized word edits</strong>
        <p>
          <Changes reference={reference} text={text} />
        </p>
        <Legend />
      </div>
      <p className="example-result number" aria-live="polite">
        {errors(counts)} {errors(counts) === 1 ? 'error' : 'errors'} ÷ {counts.referenceWords} words
        = {percent(wer(counts))} WER
      </p>
    </section>
  )
}

export default function Methodology() {
  return (
    <article className="wrap page methods">
      <header className="method-head">
        <h1>Methodology</h1>
        <p>
          We measure how closely a model transcribes xQc’s speech, down to the fillers, restarts and
          repeated words.
        </p>
        <dl className="method-stats">
          {stats.map(([value, name]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd className="number">{value}</dd>
            </div>
          ))}
        </dl>
      </header>

      <section>
        <h2>Recordings</h2>
        <p>
          We selected {clips.length} English clips from {Object.keys(sources).length} uploads
          covering gaming, commentary, conversation and coding. The sample deliberately includes
          fast speech, background noise and unusual vocabulary.
        </p>
      </section>
      <section>
        <h2>Reference transcripts</h2>
        <p>
          Before running the models, an AI editor checked each recording against the surrounding
          dialogue and any available viewer transcripts. At least one separate AI session had to
          hear the same words from audio alone.
        </p>
        <p>
          We scored {eligible.length} clips and excluded {unresolved.length} with unresolved
          wording. The references are provisional and have no human sign-off.
        </p>
      </section>
      <section>
        <h2>Model inputs</h2>
        <p>
          We selected the ten most requested transcription models on OpenRouter for the week ending
          December 11, 2026. Each received the same 16 kHz mono WAV files, one at a time, with
          English specified and no prompt, video or prior dialogue.
        </p>
      </section>
      <section>
        <h2>Word error rate</h2>
        <p>
          We lowercase both transcripts, strip punctuation and expand numbers. For each clip we
          count the fewest substitutions, deletions and insertions needed to turn the reference into
          the model’s transcript.
        </p>
        <div
          className="formula"
          role="math"
          aria-label="Word error rate equals substitutions plus deletions plus insertions, divided by reference words, times one hundred percent"
        >
          <span>WER =</span>
          <span className="fraction">
            <span>Substitutions + deletions + insertions</span>
            <span>Reference words</span>
          </span>
          <span>× 100%</span>
        </div>
        <p>
          We sum errors and reference words across clips before dividing. A lower rate is better. An
          exact clip has zero errors after normalization.
        </p>
        <WorkedExample />
      </section>
      <section>
        <h2>Uncertainty</h2>
        <p>
          Clips from one conversation can share noise and vocabulary. We use a bootstrap that
          resamples the {events} stream events with replacement{' '}
          {protocol.resampling.draws.toLocaleString('en-US')} times, keeping related clips together.
          The middle 95% of those scores gives each model’s range.
        </p>
        <p>
          Head-to-head comparisons use the same draws for both models. If the difference spans zero,
          the data are consistent with a tie. These results cover one speaker and this sample of
          clips.
        </p>
      </section>
    </article>
  )
}
