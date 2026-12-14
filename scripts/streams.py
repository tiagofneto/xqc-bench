"""Rebuild lower-bitrate streaming copies while preserving the original audio."""

import argparse
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from media import CLIPS, DATA, FEATURES, ROOT, WEB, absolute_time, ffmpeg, finish_video

FILES = json.loads((DATA / "streams.json").read_text(encoding="utf-8"))
BY_ID = {clip["id"]: clip for clip in CLIPS}


def compressed_audio(path):
    return subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", path, "-map", "0:a", "-c", "copy", "-f", "adts", "-"]
    )


def encode(name, sources, output):
    if not re.fullmatch(r"(media|featured)/[a-z0-9-]+\.mp4", name):
        raise ValueError("Invalid streaming MP4 path.")
    full = WEB / name
    dest = output / name
    if dest.resolve() == full:
        raise ValueError(f"Choose a separate output directory for {name}.")
    key = full.stem
    clip = BY_ID[key]
    start = absolute_time(clip["startMs"])
    seconds = absolute_time(clip["endMs"] - clip["startMs"])
    source = sources / (clip["source"] + ".mp4")
    wav = DATA / "audio" / (key + ".wav")
    if name.startswith("featured/"):
        x, y, w, h = FEATURES[key]["crop"]
        scale = f"crop={w}:{h}:{x}:{y},scale=768:488:flags=lanczos"
    else:
        scale = (
            "scale=w=960:h=540:force_original_aspect_ratio=decrease:"
            "force_divisible_by=2:flags=lanczos"
        )
    inputs = [
        "-ss",
        start,
        "-i",
        source,
        "-i",
        wav,
        "-t",
        seconds,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-vf",
        f"fps=30:start_time=0,{scale},setsar=1,format=yuv420p",
    ]
    audio = ["-c:a", "aac", "-ac", "1", "-ar", "48000", "-b:a", "96k"]
    maximum, buffer = "1250k", "770k"

    dest.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as temp:
        path = Path(temp) / "preview.mp4"
        ffmpeg(
            *inputs,
            "-map_metadata",
            "-1",
            "-map_chapters",
            "-1",
            "-c:v",
            "libx264",
            "-preset",
            "slow",
            # One encoder thread made repeated capped-bitrate builds
            # byte-identical with the same FFmpeg build and source files.
            "-threads",
            1,
            "-crf",
            19,
            "-maxrate",
            maximum,
            "-bufsize",
            buffer,
            "-x264-params",
            "vbv-init=0.6",
            "-g",
            30,
            *audio,
            path,
        )
        finish_video(path)
        if compressed_audio(path) != compressed_audio(full):
            raise ValueError(f"AAC changed in {name}. Check the source files and FFmpeg version.")
        if path.stat().st_size >= full.stat().st_size:
            raise ValueError(f"Expected a smaller encode of {name}.")
        path.replace(dest)
    print(f"{name} · {dest.stat().st_size / full.stat().st_size:.0%} of original bytes", flush=True)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path, default=ROOT / ".work/sources")
    cli.add_argument("--out", type=Path, default=ROOT / "streams")
    cli.add_argument("--only", choices=["featured", "media"])
    args = cli.parse_args()
    for file in FILES:
        if not args.only or file.startswith(args.only + "/"):
            encode(file, args.sources, args.out)
