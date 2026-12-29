# TabMaker: milestone plan

Status: **approved 2026-12-27, changed 2026-12-29 to need far fewer recordings.** See [design.md](design.md) for the reasoning.
Detail: [M0](plans/m0-harness.md) (merged), [M1](plans/m1-single-notes.md) (in review).

**The change:** public recordings now replace yours for building and tuning. You record only `t00` before M3 and one or two short takes
per guitar at the end. The 0.90 target still counts **only on your own playing**; a score on public data never stands in for it.

Every milestone: own branch and PR, tests first, small commits. `RESULTS.md` gets a row after every change that can
affect accuracy, including regressions. Each ends with scores and failure cases, then I stop for your review.

## M0: Evaluation harness

| Build | Done when |
|---|---|
| Recorder page on GitHub Pages | Online. The check of your iPhone test clips moved to M3 |
| Metrics: onset, pitch, string+fret | Match `mir_eval` on fixed cases, including extra, missing and doubled notes |
| ASCII TAB reader, tuning model | Reads all seven scripts in `recordings.md`; clear errors on bad input |
| GuitarSet download and import | All 360 annotations load; known-bad ones flagged; audio git-ignored |
| Time alignment for your recordings | Times reviewed per take; note-count mismatches reported, not guessed |
| `eval` command and `RESULTS.md` writer | Perfect input scores 1.0; holdout refused without its flag |

## M1: Single notes from WAV

1. Stock basic-pitch through our wrapper: the baseline row.
2. One measured change at a time: one-note-at-a-time decoding, tuning range limit, octave check, onset refinement,
   repeated notes. Tuned on GuitarSet players 00-02 only.
3. **Early warning for M3:** on three public electric guitars, does calibrating on open strings alone tell strings apart?
   Report only, nothing built on it.

**Result:** 0.969 on the electric licks, 0.932 on GuitarSet's check players. Bends and slides block the second. Open strings alone
pick the right string for 97% of the notes in the licks. [Details](plans/m1-single-notes.md#results)

**Done when:** pitch F1 ≥ 0.95 on GuitarSet players 03-05 and on the IDMT electric licks, or evidence of what blocks it. String+fret is
reported with the lowest-fret rule as a floor.

## M2: String and fret from playability

1. Path search with hand position, stretch and string-skip costs.
2. Fit the weights on GuitarSet players; test on players left out. Then check on the IDMT licks.
3. Report string accuracy with perfect pitch supplied, to isolate this stage.

**Done when:** it clearly beats the lowest-fret rule on left-out players and on the IDMT licks. I expect it to stay **below 0.90**.

## M3: Calibration

1. Measure inharmonicity and tone per note; test the maths on synthetic strings, labelled as synthetic.
2. On the three IDMT guitars: score against the amount of calibration, from six open strings up to every fret. This decides how
   little you have to record.
3. Join with the path search.
4. Only if it plateaus: a small network pre-trained on GuitarSet.

**From you:** `t00` on each guitar (six open strings, about 20 seconds). If step 2 shows that isn't enough, I show you the numbers and
ask for the smallest calibration that is.

**Done when:** string+fret F1 ≥ 0.90 on **your** held-out takes, separately for the acoustic and the X6, or the evidence pack from design
section 6. One take of about 60 notes puts ±8 points around a score of 0.90; two put ±5. The report says so, and you decide
whether to record more.

## M4: PWA

1. Record → analyse → TAB. 2. Playback with cursor. 3. Tap to correct. 4. Save and export.
5. Guitar profiles and calibration screen. 6. Install and offline.

**Done when:** the same WAV gives the same TAB in CLI and browser (automated test); works in airplane mode after first
load; analysis time measured on your phone.

**From you:** try it on your phone. I can test in Chromium here, not in Safari on your iPhone 14.

## M5: Chords

Several notes at once, one per string, reachable by one hand. Benchmarked on GuitarSet's chord tracks. It gets its own
short design, target and recordings when we get there.
