# xQc Bench · protocol 1.0

**How much of xQc's speech survives verbatim transcription?** We compare speech-to-text systems on the same short recordings. One speaker, one language, one deliberately difficult selection. A score describes these recordings under the rules below.

The input, references, eligible clips, model panel and scoring implementation were fixed before running the systems. The unit of observation is a single excerpt. There is no model-specific prompt, prior conversation, caption, video frame or speaker name in the request.

## Selection

We looked through public highlights, compilations and community discussions for distinctive moments involving fast speech, restarts, difficult vocabulary, overlapping noise and ordinary conversation. The set includes a few slower recordings and recent voice-directed programming sessions. We favored intact phrases over cuts at a uniform duration. No denoising, pitch correction, time stretching or source separation was applied to the scoring audio.

| Selection | Clips | Purpose |
| --- | ---: | --- |
| Agreement | 38 | Reference and every blind pass agree, all blind passes high confidence |
| Reviewed | 12 | At least one matching reading, with lower confidence or a difference on another pass |
| Unresolved | 10 | Disputed wording. Display transcripts only |

The first two rows make up the primary set of **50 clips, 39 event groups, 317.398 seconds and 879 normalized words**. There are 16 commentary, 14 gaming, 10 conversation and 10 coding clips in that set. An event groups related excerpts, such as consecutive remarks in the same conversation. A compilation can contain several events.

The entire collection spans 38 uploads. [Sources](../data/sources.json) records upload dates and view counts where available as observed on 12 December 2026. A compilation's views belong to the upload. We make no claim to a complete list of xQc's most viewed moments. Public excerpts could be present in training data. [Hugging Face and Hume](https://huggingface.co/blog/asr-benchmark-optimization) demonstrate why prior exposure matters for speech benchmarks.

## How we decided what was said

**All references are provisional and AI-assisted. They have no human sign-off.** None of the systems under test contributed an answer to the key. An AI editor listened at ordinary and reduced speeds, checked the surrounding exchange and consulted context such as chat, visible names and community transcripts where useful. Other AI sessions heard audio with opaque IDs, without the editor's text, title or source video. These are separate passes, with potentially shared biases.

Every scored line has at least one matching blind reading. For this screen we ignored case, punctuation, apostrophes and spacing, treating hyphens as spaces. The raw [blind readings](../data/listening.json) retain disagreements and self-reported confidence. Confidence is qualitative. A question mark can flag a gap in a reading. The blind checks help catch mistakes but agreement alone can still be wrong.

We preserve whole words, restarts, fillers, profanity and repetitions, omitting incomplete syllables and incidental voices. For example, the reference for `hairlines` keeps the unexpected “degrees” while `condensation` uses the word “air” from the definition on screen. Context can help identify a word. It cannot settle an unclear recording by itself. With `controller`, the displayed score and the spoken number may differ. It has no reference. The [manifest](../data/clips.json) includes a note for each decision and links to community evidence where available.

**Sensitivity check.** Recalculate on the 38 agreement clips alone. Excluding all 12 reviewed clips is a simple way to see how much the result relies on the less certain lines. Keep unresolved material out of all scored subsets.

For potential corrections, record the clip ID, precise location, proposed wording and supporting evidence. Review the WAV without seeing model responses. Preserve the original manifest and scorecard with their release. A correction belongs in a new edition, rescored for every system from the saved responses. If an audio cut changes, collect new responses for it.

## Systems and request

The [panel](../data/models.json) uses the ten most requested transcription systems on [OpenRouter's weekly transcription ranking](https://openrouter.ai/rankings/transcription) through **11 December 2026**. Ordering adapted from OpenRouter, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Popularity determined eligibility. The live chart changes.

Wispr Flow was absent from the OpenRouter transcription catalog we checked. A dictation app can also [rewrite speech](https://docs.wisprflow.ai/articles/4283510616-Auto-Cleanup%3A-control-how-much-Flow-edits-your-dictation). We report results by API model ID and make no inference about the performance of apps built with speech recognition.

For each model and each of the 60 excerpts, send the exact [WAV](../data/audio) to the [OpenRouter transcription endpoint](https://openrouter.ai/docs/guides/overview/multimodal/stt). Use mono 16 kHz signed 16-bit PCM, English language hint, JSON response and default routing. See the [request settings](../data/protocol.json). Keep the first successful string, including an empty one. Retry only transient failures under the spend guard. A missing response leaves a gap. A model needs results on every scored item of a given selection to be ranked on it.

Keep raw text, the audio SHA-256, model ID, request configuration hash, run time, round-trip latency and any reported cost. Hosted models, routing and prices can change. A new API run can produce different answers. Offline scoring of fixed answers must be deterministic.

## Scoring

We follow the per-utterance [word error rate](https://huggingface.co/spaces/evaluate-metric/wer/blob/main/wer.py) approach and pool counts as in [Earnings-22, §3.1](https://arxiv.org/pdf/2203.15591). For each clip, compute a minimum edit path between the normalized reference and output with unit-cost substitutions, deletions and insertions. Match ties first, then prefer substitution, deletion, insertion in that order while walking backward. Ties can change the breakdown for the same total.

```text
         Σ (substituted + deleted + inserted words)
WER  =  ──────────────────────────────────────────── × 100%
               Σ words in the reference
```

Lower is better. One error on two words and one on eight gives 2/10, or **20%**. Edits cannot cross clip boundaries. An empty transcript deletes every word. Extra words can take WER over 100%. “Exact” counts whole clips with zero edits after normalization. Rank uses the unrounded pooled rates with shared places on ties. The next rank after two equal first places is third.

[Normalization choices affect results](https://www.isca-archive.org/interspeech_2026/srivastav26_interspeech.pdf). The same short, versioned [normalizer](../src/core/normalize.ts) runs on both texts.

1. Apply Unicode NFKC, lowercase and remove apostrophes. Join dotted Latin initials (`A.I.` → `ai`). Keep contractions as single words (`I'm` → `im`, distinct from `i am`).
2. Expand a degree sign immediately after a digit to `degrees`. Join comma-separated thousands. Split on separators other than letters, combining marks and numbers. Hyphens split words. Brackets disappear but retain the words inside.
3. Render standalone integers up to 9999 in English without “and”. For 1100–1999 with final two digits of 10 or more, read the number in pairs (`1994` → `nineteen ninety four`). Preserve leading-zero identifiers, larger numbers and alphanumeric tokens.
4. Keep fillers, repetition, slang, accents and spelling differences. The metric rewards literal transcription. A faithful paraphrase or a cleaned-up dictation can score poorly.

## Uncertainty

Resample 39 events with replacement for each of 10,000 draws, keeping an event's excerpts together every time it appears. Recompute the pooled rate for each draw. Use the same draws for each system, including for paired differences, and take linearly interpolated 2.5th and 97.5th percentiles. Event order follows first occurrence in the manifest. The [implementation](../src/core/bootstrap.ts) uses xorshift32 with seed 20261212. Subsets use their own number of groups.

This is a measure of sensitivity to the event mix. It cannot account for selection bias, uncertain references, correlated material across events, training exposure or run-to-run variance. Small score differences are particularly fragile. See [Liu & Peng on blockwise resampling](https://www.isca-archive.org/interspeech_2020/liu20c_interspeech.html) and [Liu et al. on paired evaluations](https://www.isca-archive.org/interspeech_2024/liu24c_interspeech.pdf).

## Design precedents

[ESB](https://arxiv.org/abs/2210.13352) uses common preprocessing across speech tasks. [Earnings-22](https://arxiv.org/abs/2203.15591) describes separate transcription and review by people. Here we retain the separation and explicitly disclose the use of AI reviewers. [HELM](https://arxiv.org/abs/2211.09110) makes shared inputs, settings and model outputs inspectable. That is why this repository keeps the original response text alongside both the answer key and the scoring code.
