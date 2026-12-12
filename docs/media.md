# Media and provenance

The packaged WAVs are the actual benchmark inputs. You can rescore or repeat the requests without a video download or a media tool.

- [Clips](../data/clips.json) maps stable IDs to a source ID, inclusive start and exclusive end in milliseconds, WAV SHA-256, event, category, reference status, note and evidence.
- [Sources](../data/sources.json) maps source IDs to the upload, channel, date, format and available view count. Dates refer to the upload. The original stream may be older.
- [Listening passes](../data/listening.json) are audio-only checks with opaque IDs during review. They are keyed by final clip ID here for inspection.
- [Framing](../data/framing.json) controls the square previews. `x` and `y` select the center relative to image width and height, `size` the side relative to height, and `at` the fractional clip time.
- [Web video](../public/media) is confined to the same excerpt, encoded at 30 fps in H.264 with AAC from the scoring WAV. Browser playback can introduce compression or rounding to a frame. Use [the WAVs](../data/audio) for sample-accurate work.

## Rebuilding the inputs

If you have the original recordings, put each at `.work/sources/<source-id>.mp4`. Originals and downloader logs are excluded from version control. Use the ID in the manifest even when a platform uses a different URL slug. The recorded format in the sources file may help locate a matching rendition. Online formats and even upload contents can change.

With Python 3.10+ and FFmpeg on PATH, run the following from the repository root. The original build used FFmpeg 9.0.2 with libx264 and libwebp. The script uses only the Python standard library.

```sh
# Verify one cut from its source and recreate the WAV if missing.
python3 scripts/media.py --clip six-consoles
# Verify every WAV and regenerate all browser excerpts, posters and thumbnails.
python3 scripts/media.py --sources .work/sources --web
npm run verify
```

The extraction seeks in the source timeline, keeps the first audio stream, downmixes to mono, resamples to 16 kHz and writes bit-exact PCM signed 16-bit little-endian WAV. No levels, pitch or speaking rate are changed. Each cut must match its stored hash before the script writes it. Different source formats or decoders can give different samples. Keep the included inputs to replicate this edition.

## Use

The excerpts include uncensored speech and third-party material. The links document provenance. This project has no affiliation with xQc, the channels that posted the clips, OpenRouter or the model vendors. Rights in recordings, music, software shown on screen and trademarks remain with their respective owners. There is no blanket license for redistribution of media in this repository. Check permissions before publishing. The private project contains only the short cuts, their derivatives and references to the original uploads.
