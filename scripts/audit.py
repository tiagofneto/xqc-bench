# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = [
#   "jiwer==4.0.0",
#   "rapidfuzz==3.14.3",
#   "click==8.3.1",
# ]
# ///
"""Cross-check the saved edition with JiWER and a separate Python implementation."""

from __future__ import annotations

import hashlib
import json
import math
import unicodedata
import statistics
import re
import subprocess
from datetime import datetime, timedelta
from pathlib import Path
from typing import NamedTuple

from jiwer import process_words

ROOT = Path(__file__).resolve().parents[1]


SMALL = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
]
TENS = ["-", "-", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
APOSTROPHES = str.maketrans("", "", "'ʼ‘’")


def under_hundred(n):
    if n < 20:
        return SMALL[n]
    tens, units = divmod(n, 10)
    return TENS[tens] + (" " + SMALL[units] if units else "")


def spoken(token):
    if not re.fullmatch(r"0|[1-9][0-9]{0,3}", token):
        return token
    number = int(token)
    pair, tens = divmod(number, 100)
    if 11 <= pair < 20 and tens >= 10:
        return under_hundred(pair) + " " + under_hundred(tens)
    if not pair:
        return under_hundred(tens)
    parts = []
    for value, label in ((pair // 10, "thousand"), (pair % 10, "hundred")):
        if value:
            parts.extend([SMALL[value], label])
    if tens:
        parts.append(under_hundred(tens))
    return " ".join(parts)


def normalize(text):
    text = unicodedata.normalize("NFKC", text).lower().translate(APOSTROPHES)
    text = re.sub(
        r"\b[a-z](?:\.[a-z])+\b\.?",
        lambda match: match[0].replace(".", ""),
        text,
        flags=re.ASCII,
    )
    text = re.sub(r"(?<=[0-9])°", " degrees ", text)
    text = re.sub(
        r"\b[0-9]{1,3}(?:,[0-9]{3})+\b",
        lambda match: match[0].replace(",", ""),
        text,
        flags=re.ASCII,
    )
    chars = (c if unicodedata.category(c)[0] in "LMN" else " " for c in text)
    return " ".join(spoken(token) for token in "".join(chars).split())


def draws_config(rows, settings):
    # The JS implementation sums in sample order. Generate equivalent event
    # multiplicities, then multiply them by the per-event totals in Python.
    state = settings["seed"]
    for _ in range(settings["draws"]):
        frequencies = [0] * len(rows)
        for _ in rows:
            state ^= (state << 13) & 0xFFFFFFFF
            state ^= state >> 17
            state ^= (state << 5) & 0xFFFFFFFF
            frequencies[(state * len(rows)) >> 32] += 1
        yield frequencies


def bounds(samples):
    quantiles = statistics.quantiles(samples, n=40, method="inclusive")
    return quantiles[0], quantiles[-1]


def load(filename):
    return json.loads((ROOT / filename).read_text(encoding="utf-8"))


def require(condition, label):
    if not condition:
        raise ValueError(f"Audit failed at {label}")


class Observation(NamedTuple):
    words: str
    edits: int | None


def observe(snapshot, entry, clips, systems, expected, request_hash):
    require(snapshot["requestHash"] == request_hash and snapshot["schema"] == 1, "request")
    require(snapshot["models"] == systems, "model panel")
    responses = snapshot["predictions"]
    require(len(responses) == entry["successful"], "count of responses")
    require(sum(not r["text"].strip() for r in responses) == entry["blankResponses"], "blanks")
    attempts = responses + entry.get("failures", [])
    require(len(attempts) == entry["attempts"], "number of attempts")
    sent = [datetime.fromisoformat(r["date"]) for r in attempts]
    finished = [t + timedelta(milliseconds=r["latencyMs"] or 0) for t, r in zip(sent, attempts)]
    require(min(sent) == datetime.fromisoformat(entry["startedAt"]), "earliest call")
    require(max(finished) == datetime.fromisoformat(entry["completedAt"]), "latest response")

    observations = {}
    for r in responses:
        key = r["model"], r["clip"]
        require(key not in observations, f"duplicate {key}")
        require(clips[r["clip"]]["sha256"] == r["sha256"], f"audio input {key}")
        text = normalize(r["text"])
        ref = expected.get(r["clip"])
        edits = None
        if ref is not None:
            alignment = process_words(ref, text)
            edits = alignment.substitutions + alignment.deletions + alignment.insertions
        observations[key] = Observation(text, edits)
    require(set(observations) == {(m["id"], cid) for m in systems for cid in clips}, "coverage")
    return observations


def js_observations():
    # Compare intermediate values only after the independent calculations.
    source = """
    import {clips} from './scripts/dataset.ts'
    import {release} from './scripts/runs.ts'
    import {indexPredictions} from './src/core/summary.ts'
    import {words} from './src/core/normalize.ts'
    import {errors} from './src/core/wer.ts'
    const expected=clips.map(c=>c.reference===null?null:words(c.reference).join(' '))
    const sample=release()
    const index=indexPredictions(sample,clips)
    const actual=sample.predictions.map(p=>{
      const c=index.get(p.model).get(p.clip).counts
      return [p.model,p.clip,words(p.text).join(' '),c?errors(c):null]
    })
    console.log(JSON.stringify({expected,actual}))
    """
    return json.loads(
        subprocess.check_output(
            ["node", "--input-type=module", "-e", source], cwd=ROOT, encoding="utf-8"
        )
    )


def close(a, b):
    # The scorecard carries fractions rounded to 10 decimal places.
    return math.isclose(a, b, rel_tol=0.0, abs_tol=5.1e-11)


def main():
    metadata = load("results/run.json")
    for path, digest in metadata["sha256"].items():
        require(hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == digest, path)
    clips = load("data/clips.json")
    models = load("data/models.json")["models"]
    systems = [m["id"] for m in models]
    report = load("results/scorecard.json")
    protocol = load("data/protocol.json")
    config = protocol["resampling"]
    request = {key: protocol[key] for key in ["api", "options", "audio"]}
    request_hash = hashlib.sha256(json.dumps(request, separators=(",", ":")).encode()).hexdigest()
    require(report["resampling"] == config, "resampling parameters")

    scored = [c for c in clips if c["reference"] is not None]
    groups = list(dict.fromkeys(c["event"] for c in scored))
    require(len(groups) == report["events"], "event count")
    ids = {c["id"]: c for c in clips}
    for c in clips:
        raw = (ROOT / "data/audio" / (c["id"] + ".wav")).read_bytes()
        require(hashlib.sha256(raw).hexdigest() == c["sha256"], c["id"])

    expected = {c["id"]: normalize(c["reference"]) for c in scored}
    lengths = [len(expected[c["id"]].split()) for c in scored]
    event_lengths = [sum(n for n, c in zip(lengths, scored) if c["event"] == g) for g in groups]
    denominator = sum(event_lengths)
    require(denominator == report["referenceWords"], "reference length")
    original = observe(
        load("results/responses.json"), metadata, ids, models, expected, request_hash
    )
    totals, event_edits = {}, {}
    for system in systems:
        per_clip = [original[system, cid].edits for cid in expected]
        totals[system] = (sum(per_clip), per_clip.count(0))
        event_edits[system] = [
            sum(d for d, c in zip(per_clip, scored) if c["event"] == g) for g in groups
        ]

    samples = {system: [] for system in systems}
    for frequencies in draws_config(groups, config):
        words = sum(map(int.__mul__, frequencies, event_lengths))
        for system in systems:
            count = sum(map(int.__mul__, frequencies, event_edits[system]))
            samples[system].append(count / words)

    rows = report["results"]
    leader = min(systems, key=lambda s: (totals[s][0], s))
    require(report["comparisonModel"] == leader, "comparison model")
    require([r["model"] for r in rows] == sorted(systems, key=lambda s: (totals[s][0], s)), "order")
    for row in rows:
        system = row["model"]
        errors, exact = totals[system]
        rank = 1 + sum(e < errors for e, _ in totals.values())
        require(row["rank"] == rank and row["exactClips"] == exact, f"rank or exact {system}")
        require(row["errors"] == errors and close(row["wer"], errors / denominator), system)
        rate = bounds(samples[system])
        delta = bounds([a - b for a, b in zip(samples[system], samples[leader])])
        require(all(map(close, rate, row["interval95"])), f"rate interval {system}")
        require(all(map(close, delta, row["difference95"])), f"paired interval {system}")
        print(f"{rank:>2}. {row['name']:<25} {errors:3}/{denominator}  {errors / denominator:6.2%}")

    js = js_observations()
    require(js["expected"] == [expected.get(c["id"]) for c in clips], "reference normalization")
    for (key, result), control in zip(original.items(), js["actual"], strict=True):
        require([*key, result.words, result.edits] == control, f"clip {key}")

    print(
        f"Matched {len(clips)} WAVs, {len(original)} transcripts and "
        f"{len(scored) * len(systems)} edit distances."
    )
    print(f"Matched every score and {2 * len(systems)} bootstrap intervals.")


if __name__ == "__main__":
    main()
