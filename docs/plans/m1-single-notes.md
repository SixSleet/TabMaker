# M1 Single notes from WAV: implementation plan

**Goal:** WAV in, notes (start time and pitch) out, for one-note-at-a-time playing.

**Done when:** pitch F1 ≥ 0.95 on both check sets, or evidence of what blocks it. See [../plan.md](../plan.md), [../design.md](../design.md).

## Rules

- Settings are chosen on GuitarSet players 00-02 only. Check sets are scored for the baseline and at the end.
- One change at a time, each with a `RESULTS.md` row, kept only if it helps. Regressions stay in the log.
- The metric and its tolerances don't change.
- Same code and WASM backend as the phone will use: no `ffmpeg`, no Node-only code in `core`.
- Synthetic sound only in unit tests.

## Tasks

1. **Data:** import IDMT licks; sets `tune`, `check`, `idmt` in `eval`; run tracks in parallel.
   Tests: string numbering, sets don't share a player, real annotations load.
2. **Sound to model input:** our own resampler to 22.05 kHz. Tests: a tone keeps pitch, level and time; nothing above the limit folds back.
3. **Model wrapper:** basic-pitch's network on WASM with our framing. Tests: matches the package's own output on the same sound; no
   leaked tensors; time stamps don't drift over a long take.
4. **Baseline:** stock decoder, scored on all three sets.
5. **Our decoder:** one note at a time, best path through the whole take. Then range limit, octave check, repeated notes, start
   times, each measured alone.
6. **Early warning for M3:** on IDMT's fret-by-fret runs, how well do open strings alone predict the other frets? Report only.
7. **Close:** score the check sets once, failure cases, PR, stop for review.

## Results

Pitch F1: right note within 50 ms. Full rows in [RESULTS.md](../../RESULTS.md).

| Set | basic-pitch, unmodified | M1 | Target 0.95 |
|---|---|---|---|
| IDMT licks, electric (642 notes) | 0.768 | **0.969** | Reached |
| GuitarSet check players, acoustic (4,702 notes) | 0.864 | **0.932** | **Not reached** |
| GuitarSet tuning players (4,035 notes) | 0.847 | 0.926 | |

The IDMT licks are the cleaner test, but a narrow one: the same few licks on three guitars, recorded straight from the guitar's
output. basic-pitch was trained on most of GuitarSet, so 0.932 is flattering. Neither says how the app does on your guitars.

### What blocks 0.95 on GuitarSet

Missed notes of the tuning players, grouped by what the labels say about them:

| Kind of note | Notes | Missed |
|---|---|---|
| Plain | 2,382 | 3.0% |
| Small step on one string, possibly a hammer-on or pull-off | 598 | 5.9% |
| Pitch moves more than 0.7 semitone inside the note: bend, slide, wide vibrato | 942 | 17.7% |
| Shorter than 90 ms | 39 | 35.9% |
| Two strings at once | 74 | 56.8% |

Notes with moving pitch are 23% of all notes and 51% of the misses. Bends and slides are out of scope for now, but the metric
still counts them. The metric is unchanged.

### Tried and dropped

All on the tuning players, starting from 0.923-0.929 depending on the other settings. Every route ended between 0.926 and 0.932.

| Idea | Gain | Why dropped |
|---|---|---|
| Glides: a bend continues the note | 0.000 | No effect once the sounding level was right |
| Attack loudness as evidence in the path search | up to 0.005 | Most of it came from other settings; a stricter sounding level gives 0.003 without extra code |
| Moving late notes back to the attack in the sound | 0.001-0.003 | Shrank to 4 notes in the final version; costs computing time |
| Listening twice, the second time at another pitch | 0.001 | Doubles the computing time |
| A small trained model weighing 19 clues, tested on unseen players | 0.001 | Same ceiling |
| Shortest note 93 ms instead of 81 ms | 0.002 | Would block fast playing, which the tuning set hardly contains |

Not needed: an octave check. One-note-at-a-time decoding already cut wrong-octave notes from 202 to 2.

## Early warning for M3: can six open strings tell strings apart?

**Yes, on this evidence.** Stiff strings make overtones run sharp, and theory says the effect grows by 2^(fret/6). It fits all 18 strings
of the three electrics closely. Given the right pitch and start time, and with no hand-position logic yet:

| Test | Calibration | Right string | Lowest-fret rule |
|---|---|---|---|
| Electrics, every fret of every string (345 notes) | Open strings only | **98.0%** | 29.6% |
| Same | Every fret | 98.6% | 29.6% |
| Electrics, licks (642 notes) | Open strings only | **97.2%** | 32.7% |
| Acoustic through a microphone, GuitarSet tuning players (3,966 notes) | All frets, same notes | 86.2% | 15.3% |

So `t00` should be enough calibration for M3. Three cautions:

- The electrics were recorded by cable. Your X6 goes through an amplifier, a room and an iPhone microphone.
- The acoustic row is optimistic, because it is calibrated on the notes it is scored on. GuitarSet has too few open strings to test `t00` alone.
- These are measurements from throwaway scripts, not in this repo. M3 builds the method test-first and measures it again.
