# Running xQc Bench

Use Node.js 24 or newer. The scoring and API commands run directly in Node with no third-party runtime, shell-specific utilities or Python. The website and its tests use the locked npm dependencies.

## Reproduce the published scores offline

Run these from the root of a clean checkout. No key or external service is involved.

```sh
node scripts/verify.ts
node scripts/score.ts --release
node scripts/score.ts --release --agreement
node scripts/score.ts --release --clip take-your-time
node scripts/score.ts --release --category Coding
```

[Run metadata](../results/run.json) contains the input commit and file checksums. Verification checks the audio bytes, manifest, listening evidence, coverage and recalculated [scorecard](../results/scorecard.json), including the resampled intervals. [Responses](../results/responses.json) stores each returned transcript unchanged, including whitespace and a valid empty response on the unscored `rooftop` clip. No request headers or provider account details are needed.

For package scripts and the UI, first run `npm ci`. To export numeric results, use one of the following.

```sh
npm run --silent score -- --release --json > scores.json
npm run --silent score -- --release --csv > scores.csv
```

WER and interval bounds in both files are **fractions**. Multiply by 100 for percentages. `difference95` is the interval for a row's rate minus the leading row's rate on the same resampled events. The CLI shows counts for completed items and withholds rank and WER for incomplete systems. `reportedCostUsd` sums reported costs on the selected inputs, including any unscored audio.

## Add a model

```sh
npm run models
npm run bench -- --add deepgram/nova-3
```

The first command reads the public [OpenRouter transcription catalog](https://openrouter.ai/api/v1/audio/transcriptions/models). The second prints a local plan and sends nothing. With the original results, one new system adds 60 requests, not 660.

To execute, set `OPENROUTER_API_KEY` in a local `.env` file using [.env.example](../.env.example) as a template. Never use a browser-exposed variable for a secret. **Only `--live` submits audio and may incur charges.**

```sh
npm run bench -- --add deepgram/nova-3 --live
npm run score
npm run dev
```

Or set a comma-separated default once in `.env`.

```dotenv
XQC_EXTRA_MODELS=deepgram/nova-3,google/gemini-3.5-transcribe
XQC_BUDGET_USD=2
```

Then run `npm run bench` to preview and `npm run bench -- --live` to submit the missing pairs. The website reads completed local additions on startup. Restart the dev server or rebuild the site after a run. Responses in this default local cache are included with the release in local builds. Use a clean checkout for a release-only build.

Use `XQC_MODELS` to replace the default submission list. An explicit `--models ID,ID` ignores both model variables. `--add` extends the resulting list. These switches select **requests**. The default scorecard still shows all the completed models in the release and local cache.

Private or BYOK-only slugs can be absent from the public list. If you have verified access to a synchronous transcription model, add `--allow-unlisted` to skip catalog validation. All models must support the same endpoint, WAV input, English hint and JSON response. A batch or chat API needs a different protocol.

## Repeat inference in isolation

```sh
# Plan a new full run, separate from the published results.
npm run bench -- --fresh replay-1
# Pay for one pair and inspect the response first.
npm run bench -- --fresh replay-1 --limit 1 --live
# Continue the same cache, then score it alone.
npm run bench -- --fresh replay-1 --live
npm run score -- --run replay-1
```

The same name resumes the same run. A new name starts empty. Use `--clip ID,ID` or `--models ID,ID` to restrict the job. `--limit` counts missing pairs in manifest order. The first release run used two concurrent requests for the first clip and three for the remainder. The default is two. Network timing includes provider queues and routing.

## Costs and failure handling

- The default cache is `.local/runs/local.json`. Isolated runs use `.local/runs/<name>.json`. Files stay out of version control. The cache matches model ID, clip ID, WAV hash and API configuration. It never writes to the released files.
- Each dispatch writes an allowance to an atomic local ledger first. The default guard is **$2 per run name**, including previous attempts. Adjust it with `--budget USD` or `XQC_BUDGET_USD`. The client reserves $0.02 per pending or unpriced attempt on this short corpus. After a response it uses the reported cost, retaining a $0.005 allowance on a reported zero because a linked provider may charge separately.
- A client allowance cannot impose a hard billing limit. Use a cost-limited key and check any [linked provider](https://openrouter.ai/docs/guides/overview/auth/byok) billing. The original run's [metadata](../results/run.json) separates OpenRouter usage from separately reported upstream usage. The 120 zero-cost responses do not establish free pricing.
- A timeout, malformed success, 429 or selected server errors allow up to two retries with backoff per invocation. Persistent errors stop new work for that model. Authorization and credit failures stop the queue. An empty string is a completed transcription.
- Interrupt once to let in-flight requests settle. If the machine stopped mid-request, a pending entry keeps its allowance because billing is uncertain. Check the host and PID before removing a stale `.lock` file. A retry of a request lost before its response reached disk may cost money again.

See [the protocol](protocol.md) for what a score measures and [media provenance](media.md) for the video and audio pipeline.
