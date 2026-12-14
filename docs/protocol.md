# xQc Bench · Protocol 1.0

**Question.** How accurately do speech recognition models transcribe short excerpts of xQc speaking English? We fixed the recordings, references, model panel and scoring rules before collecting predictions on 13 December 2026.

## Sample and references

We selected 60 non-overlapping excerpts from 38 uploads. The sample emphasizes rapid speech, unexpected vocabulary and background noise across gaming, commentary, conversation and coding. Several cuts can come from the same stream event.

An AI editor used the recording, surrounding dialogue and available viewer transcripts to propose a reference. Separate AI sessions heard audio alone with opaque clip IDs. We compared those readings before seeing any candidate output, ignoring case, punctuation and extra spaces.

| Initial screen | Clips | Rule                                                        |
| :------------- | ----: | :---------------------------------------------------------- |
| Agreement      |    38 | All blind readings match with high confidence               |
| Reviewed       |    12 | At least one match, with a disagreement or lower confidence |
| Unresolved     |    10 | No settled reference. Excluded from scoring                 |

These judgments have no human sign-off. The AI sessions may share biases. Inspect `data/listening.json` alongside `data/clips.json` or run `npm run score -- --agreement` for the high-confidence subset.

## Inference

We used the ten most requested models in [OpenRouter’s transcription ranking](https://openrouter.ai/rankings/transcription) for the week ending 11 December 2026 (CC BY 4.0). Each request contained one 16 kHz, 16-bit mono PCM WAV and an English language hint. We requested JSON with default routing, without a prompt, video or prior dialogue.

We retained the first successful response, including empty strings. All 600 requests succeeded on the first attempt. `results/run.json` records timing, costs and file hashes. `results/responses.json` preserves the returned text. A new API run can differ as hosted models change.

## Scoring

We normalize both texts with `en-verbatim-v1` in `src/core/normalize.ts`. We apply Unicode NFKC, lowercase, remove apostrophes, join dotted initials and split at punctuation. We expand degree signs after digits and integers through 9999, preserving leading zeros. We keep fillers, restarts and repeated words.

We find the minimum word edits separately for each clip, then pool the counts.

```text
WER = 100 × (substitutions + deletions + insertions) / reference words
```

A blank answer deletes every reference word. Insertions can push WER above 100%. A clip is exact if it has zero edits. We rank complete runs by unrounded WER. Tied systems receive the same rank. The scored sample contains 879 words in 317.398 seconds.

## Uncertainty

We draw 39 events with replacement 10,000 times, keeping each event’s clips together. Events follow manifest order. We use xorshift32 with seed 20261212 and recompute pooled WER for each draw. We use identical draws for paired differences and report the interpolated 2.5th and 97.5th percentiles.

Intervals describe sensitivity to the mix of events. They cannot capture reference errors, prior exposure to the recordings or variation between API runs. Conclusions are limited to these clips from one speaker.

## Independent checks

From the repository root, use `uv` to cross-check the scorecard with JiWER and a separate bootstrap implementation. The second check uses FFmpeg to compare video soundtracks with the benchmark WAVs.

```sh
uv run --python 3.11 scripts/audit.py
uv run --python 3.11 scripts/check_playback.py
```

For browser tests, run `npm run build`, `npx playwright install chromium` and `npm run test:e2e`. Set `XQC_PLAY_ALL=1` to play each recording to completion.
