"""Writes fixtures/mir_eval.json: random note lists with the match counts mir_eval gives them.

Run only to regenerate the fixture:  pip install mir_eval && python tools/make-metric-fixtures.py
The notes are synthetic random numbers, not music.
"""
import json
import pathlib
import random

import mir_eval
import numpy as np

OPEN = [64, 59, 55, 50, 45, 40]


def notes(rng, n, span):
    out = []
    for _ in range(n):
        string, fret = rng.randint(1, 6), rng.randint(0, 12)
        out.append({"onset": round(rng.uniform(0, span), 4), "pitch": OPEN[string - 1] + fret, "string": string, "fret": fret})
    return sorted(out, key=lambda x: x["onset"])


def disturb(rng, ref):
    est = []
    for note in ref:
        if rng.random() < 0.12:
            continue
        copy = dict(note, onset=round(max(0, note["onset"] + rng.gauss(0, 0.03)), 4))
        roll = rng.random()
        if roll < 0.10:
            copy["pitch"] = min(88, max(40, copy["pitch"] + rng.choice([-12, -1, 1, 12])))
        if roll < 0.30:  # string and fret must always produce the pitch
            places = [(s, copy["pitch"] - o) for s, o in enumerate(OPEN, 1) if 0 <= copy["pitch"] - o <= 24]
            copy["string"], copy["fret"] = rng.choice(places)
        est.append(copy)
        if rng.random() < 0.1:
            est.append(dict(copy, onset=round(copy["onset"] + 0.02, 4)))
    return sorted(est + notes(rng, rng.randint(0, 4), max([n["onset"] for n in ref], default=1)), key=lambda x: x["onset"])


def hits(ref, est, key):
    """mir_eval matches on frequency, so give each distinct key its own semitone."""
    if not ref or not est:
        return 0
    interval = lambda ns: np.array([[n["onset"], n["onset"] + 0.1] for n in ns])
    if key is None:
        return len(mir_eval.transcription.match_note_onsets(interval(ref), interval(est), onset_tolerance=0.05))
    hz = lambda ns: np.array([20 * 2 ** (key(n) / 12) for n in ns])
    return len(mir_eval.transcription.match_notes(interval(ref), hz(ref), interval(est), hz(est), onset_tolerance=0.05, pitch_tolerance=50, offset_ratio=None))


def case(ref, est):
    return {"ref": ref, "est": est, "hits": {
        "onset": hits(ref, est, None),
        "pitch": hits(ref, est, lambda n: n["pitch"]),
        "tab": hits(ref, est, lambda n: n["string"] * 30 + n["fret"]),
    }}


rng = random.Random(20261227)
cases = []
for i in range(200):
    n = rng.randint(1, 40)
    ref = notes(rng, n, n * rng.choice([0.03, 0.1, 0.4]))
    cases.append(case(ref, disturb(rng, ref)))
path = pathlib.Path(__file__).parent.parent / "fixtures" / "mir_eval.json"
path.write_text(json.dumps({"mir_eval": mir_eval.__version__, "cases": cases}, separators=(",", ":")) + "\n")
print(len(cases), "cases,", path.stat().st_size, "bytes")
