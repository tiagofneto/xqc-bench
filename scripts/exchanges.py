"""Verify and, if missing, regenerate the optional context replays."""
import argparse
import json
import tempfile
from pathlib import Path

from media import ROOT, absolute_time, ffmpeg, sha256


def rebuild(sources, sessions):
    rows = json.loads((ROOT / "data/exchanges.json").read_text())
    target = ROOT / "public/exchanges"
    target.mkdir(exist_ok=True, parents=True)
    for name, row in rows.items():
        key = row["source"]
        source = sources / f"{key}.mp4"
        if "format" in row:
            ext = {"249-drc": "webm", "139": "m4a"}[row["format"]]
            source = sessions / f"{key}.{ext}"
        with tempfile.TemporaryDirectory(dir=ROOT, prefix=".media-") as work:
            wav = Path(work) / "exchange.wav"
            ffmpeg("-ss", absolute_time(row["startMs"]), "-i", source,
                   "-t", absolute_time(row["endMs"] - row["startMs"]),
                   "-vn", "-map", "0:a:0", "-ac", "1", "-ar", 16000,
                   "-c:a", "pcm_s16le", "-bitexact", wav)
            if sha256(wav) != row["sha256"]:
                raise ValueError(f"{name}: context WAV checksum differs, leaving current file alone")
            destination = target / f"{name}.wav"
            if not destination.exists() or sha256(destination) != row["sha256"]:
                wav.replace(destination)
            print(f"OK  {name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, default=ROOT / ".work/sources")
    parser.add_argument("--sessions", type=Path, default=ROOT / ".work/research/long")
    options = parser.parse_args()
    rebuild(options.sources, options.sessions)
