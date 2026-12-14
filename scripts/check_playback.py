# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy==2.4.6"]
# ///
"""Check browser video alignment against the original WAVs."""

import hashlib
import json
import os
import subprocess
import wave
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

ROOT = Path(__file__).resolve().parents[1]


def ffmpeg(path, *args):
    return subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-xerror",
            "-i",
            str(ROOT / path),
            "-map",
            "0:a:0",
            *args,
            "-",
        ]
    )


def correlation(actual, reference):
    # Padding gives the linear cross-correlation, including negative lags.
    n = 1 << (actual.size + reference.size - 1).bit_length()
    product = np.fft.rfft(actual, n) * np.fft.rfft(reference[::-1], n)
    peaks = np.fft.irfft(product, n)
    index = int(np.argmax(peaks))
    coefficient = peaks[index] / (np.linalg.norm(actual) * np.linalg.norm(reference))
    return index - reference.size + 1, coefficient


def check_clip(clip, path):
    key = clip["id"]
    wav = ROOT / f"data/audio/{key}.wav"
    if hashlib.sha256(wav.read_bytes()).hexdigest() != clip["sha256"]:
        raise ValueError(f"{key} input hash changed.")
    with wave.open(str(wav)) as reader:
        if (reader.getnchannels(), reader.getframerate(), reader.getsampwidth()) != (1, 16000, 2):
            raise ValueError(f"Unexpected WAV format for {key}.")
        reference = np.frombuffer(reader.readframes(reader.getnframes()), dtype="<i2").astype(float)

    # Decode both forms at the resolution seen by the models.
    pcm = ffmpeg(path, "-ac", "1", "-ar", "16000", "-f", "f32le")
    actual = np.frombuffer(pcm, dtype="<f4").astype(float)
    if actual.size != reference.size:
        raise ValueError(f"{path} has {actual.size} samples at 16 kHz, expected {reference.size}.")

    lag, _ = correlation(actual, reference)
    if lag != 0:
        raise ValueError(f"{path} peak lag is {lag} samples.")

    corr = np.corrcoef(actual, reference)[0, 1]
    if not corr >= 0.99:
        raise ValueError(f"{path} waveform correlation is {corr:.4f}.")
    return corr


def main():
    clips = json.loads((ROOT / "data/clips.json").read_text())
    features = json.loads((ROOT / "data/features.json").read_text())
    featured_ids = {f["id"] for f in features}
    results = {}
    for clip in clips:
        key = clip["id"]
        folders = ["media"] + (["featured"] if key in featured_ids else [])
        for folder in folders:
            path = f"public/{folder}/{key}.mp4"
            results[path] = check_clip(clip, path)
    lowest = min(results, key=results.get)
    print(f"Matched {len(results)} videos. Sample counts equal and peak lag zero at 16 kHz.")
    print(f"Lowest waveform correlation {results[lowest]:.6f} ({lowest}).")

    streams = json.loads((ROOT / "data/streams.json").read_text())
    for name in streams:
        tracks = [
            ffmpeg(f"{folder}/{name}", "-c:a", "copy", "-f", "adts")
            for folder in ("public", "streams")
        ]
        if not tracks[0] or tracks[0] != tracks[1]:
            raise ValueError(f"{name} audio differs in the lower-bitrate copy.")
    print(f"Identical AAC audio in all {len(streams)} lower-bitrate copies.")


if __name__ == "__main__":
    main()
