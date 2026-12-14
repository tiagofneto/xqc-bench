"""Recreate benchmark inputs or site excerpts from local source recordings."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
WEB = ROOT / 'public'
CLIPS = json.loads((DATA / 'clips.json').read_text())
FOCUS = json.loads((DATA / 'framing.json').read_text())


FEATURES = {f['id']: f for f in json.loads((DATA / 'features.json').read_text())}


def feature_preview(tmp, src, wav, start, duration, key):
    # Tighter camera view only on the homepage. The full excerpt is one click away.
    spec = FEATURES[key]
    x, y, w, h = spec['crop']
    dst = WEB / 'featured'
    dst.mkdir(parents=True, exist_ok=True)
    crop = f'crop={w}:{h}:{x}:{y},scale=768:488:flags=lanczos,setsar=1'
    video, still = tmp / 'preview.mp4', tmp / 'frame.webp'
    ffmpeg('-ss', start, '-i', src, '-i', wav, '-t', duration,
           '-map', '0:v:0', '-map', '1:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
           '-vf', f'fps=30:start_time=0,{crop},format=yuv420p',
           '-c:v', 'libx264', '-preset', 'fast', '-threads', 3, '-crf', 19, '-g', 30,
           '-c:a', 'aac', '-ac', 1, '-ar', 48000, '-b:a', '96k', video)
    finish_video(video)
    ffmpeg('-ss', f'{float(start)+spec["second"]:.4f}', '-i', src, '-vf', crop, '-frames:v', 1,
           '-an', '-c:v', 'libwebp', '-quality', 92, still)
    for result in (video, still):
        result.replace(dst / (key + result.suffix))


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ffmpeg(*args):
    subprocess.run(
        ['ffmpeg', '-hide_banner', '-nostdin', '-loglevel', 'error', '-y', *map(str, args)],
        check=True,
    )


def finish_video(video: Path):
    # A single CRF encode can leave the MP4 average bitrate at zero. This
    # stalled WebKit even with the whole clip buffered. Stream copy fills
    # the field from the finished tracks and keeps the index at the start.
    indexed = video.with_suffix('.indexed.mp4')
    ffmpeg('-i', video, '-map', 0, '-c', 'copy', '-movflags', '+faststart',
           '-movie_timescale', 48000, indexed)
    indexed.replace(video)


def absolute_time(ms: int) -> str:
    return f'{ms/1000:.3f}'


def prepare(clip, sources: Path, *, web: bool):
    key = clip['id']
    src = sources / f'{clip["source"]}.mp4'
    wav = DATA / 'audio' / f'{key}.wav'
    start = absolute_time(clip['startMs'])
    duration = absolute_time(clip['endMs'] - clip['startMs'])
    with tempfile.TemporaryDirectory(dir=ROOT, prefix='.media-') as folder:
        tmp = Path(folder)
        # Compare before replacing. Different uploads or decoders may change PCM samples.
        candidate = tmp / 'input.wav'
        ffmpeg('-ss', start, '-i', src, '-t', duration, '-vn', '-map', '0:a:0',
               '-ac', 1, '-ar', 16000, '-c:a', 'pcm_s16le', '-bitexact', candidate)
        if sha256(candidate) != clip['sha256']:
            raise ValueError(f'{key}: audio checksum differs, leaving all files untouched for this clip')
        wav.parent.mkdir(parents=True, exist_ok=True)
        if not wav.exists() or sha256(wav) != clip['sha256']:
            candidate.replace(wav)
        if not web:
            return

        if key in FEATURES:
            feature_preview(tmp, src, wav, start, duration, key)

        # Only the WAV above is sent for inference. AAC here serves browser playback.
        # The cut can fall between source frames. Pad the first picture to time zero
        # so the audio and video tracks start together even on a fractional seek.
        video = tmp / 'play.mp4'
        ffmpeg('-ss', start, '-i', src, '-i', wav, '-t', duration,
               '-map', '0:v:0', '-map', '1:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
               '-vf', 'fps=30:start_time=0,scale=w=960:h=540:force_original_aspect_ratio=decrease:'
               'force_divisible_by=2:flags=lanczos,setsar=1,format=yuv420p',
               '-c:v', 'libx264', '-preset', 'fast', '-threads', 3, '-crf', 22,
               '-maxrate', '2400k', '-bufsize', '4800k', '-g', 30,
               '-c:a', 'aac', '-ac', 1, '-ar', 48000, '-b:a', '96k', video)
        finish_video(video)
        poster = tmp / 'cover.webp'
        thumb = tmp / 'thumb.webp'
        spec = FOCUS[key]
        at = clip['startMs'] / 1000 + spec['at'] * float(duration)
        frame = ['-ss', f'{at:.4f}', '-i', src, '-frames:v', 1, '-an']
        ffmpeg(*frame, '-vf', 'scale=960:540:force_original_aspect_ratio=decrease:flags=lanczos',
               '-c:v', 'libwebp', '-quality', 85, poster)
        scale = f'min(iw\\,ih*{spec["size"]})'
        crop = f'crop=w={scale}:h={scale}:x=iw*{spec["x"]}-ow/2:y=ih*{spec["y"]}-oh/2'
        ffmpeg(*frame, '-vf', f'{crop},scale=256:256:flags=lanczos,setsar=1',
               '-c:v', 'libwebp', '-quality', 87, thumb)
        for out, directory in [(video, 'media'), (poster, 'covers'), (thumb, 'thumbs')]:
            if out.stat().st_size == 0:
                raise ValueError(f'{key}: empty {out.name}')
            dest = WEB / directory / (key + out.suffix)
            dest.parent.mkdir(parents=True, exist_ok=True)
            out.replace(dest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sources', type=Path, default=ROOT / '.work/sources',
                        help='Directory containing <source id>.mp4')
    parser.add_argument('--clip', action='append', help='Limit to these IDs, repeatable')
    parser.add_argument('--web', action='store_true', help='Also encode previews, posters and thumbnails')
    args = parser.parse_args()
    if not shutil.which('ffmpeg'):
        parser.error('Add ffmpeg to PATH to prepare excerpts.')
    if args.clip and (set(args.clip) - {c['id'] for c in CLIPS}):
        parser.error('Unknown clip ID')
    for clip in CLIPS:
        if not args.clip or clip['id'] in args.clip:
            prepare(clip, args.sources, web=args.web)
            print(f'OK  {clip["id"]}', flush=True)


if __name__ == '__main__':
    main()
