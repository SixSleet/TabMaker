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
