[![xQc Bench · How well can AI understand xQc? Ten models, 60 clips and 600 transcripts.](public/benchmark.png)](https://xqcbench.com/)

In a 3.72-second clip, xQc says “Uh, I speak cursive, yeah.” Whisper Large V3 hears “Icebreaker Xavier.” All ten models get “hieroglyphs” in the next sentence. None get “cursive.”

[Explore the recordings](https://xqcbench.com/#/clips) · [Read the protocol](docs/protocol.md)

## Results

We gave ten speech-to-text models the same 60 recordings. We scored 50 clips with 879 reference words from 39 stream events. Ten clips had unresolved wording. All references are AI-assisted and provisional.

| Rank | Model                  | Word error rate ↓ | 95% interval | Exact / 50 |
| ---: | :--------------------- | ----------------: | -----------: | ---------: |
|    1 | Scribe v2              |             4.89% |    3.1%–7.0% |         28 |
|    2 | Universal-3.6 Pro      |             6.71% |    4.2%–9.6% |         24 |
|    3 | MAI-Transcribe 2.5     |             7.39% |   5.0%–10.3% |         20 |
|    4 | GPT Transcribe         |             7.62% |   5.5%–10.4% |         21 |
|    5 | Qwen3 ASR 1.7B         |             8.30% |   6.2%–11.1% |         17 |
|    6 | MAI-Transcribe 2       |             8.53% |   6.2%–11.3% |         17 |
|    7 | GPT-4o Mini Transcribe |             9.90% |   7.2%–13.1% |         13 |
|    8 | Grok STT 2.0           |            11.38% |   7.5%–16.1% |         16 |
|    9 | Whisper Large V3       |            13.77% |  10.7%–17.2% |         11 |
|   10 | Whisper Large V3 Turbo |            14.11% |  11.0%–17.4% |         13 |

Scribe v2 made 43 word errors. Its lead over Universal-3.6 Pro was 1.82 percentage points. The paired 95% bootstrap interval for that lead spans zero (−1.60 to 5.21 points).

## Reproduce the scores

Use Node.js 24. The recordings and responses are included. These commands work without an API key.

```sh
npm ci
npm run verify
npm run score -- --release
npm run dev
```

Open the local address printed by Vite. Run `npm run check` to verify the data, run unit tests and build the site.

## Add a model

Run `npm run models` to list OpenRouter transcription IDs. Set `OPENROUTER_API_KEY` in `.env` and add one or more comma-separated IDs.

```dotenv
XQC_EXTRA_MODELS=deepgram/nova-3
```

```sh
npm run bench            # Preview missing requests
npm run bench -- --live  # Send them to OpenRouter
npm run score
```

Restart the dev server to see the new results. The runner reuses the 600 saved responses and caches additions in `.local/`. The default budget is $2 per run, including retries. The original run cost about $0.135.

---

Independent research project. Source credits and cut times are in `data/sources.json` and `data/clips.json`. The recordings and marks belong to their respective owners.
