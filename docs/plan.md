# TabMaker: milestone plan

Status: **approved 2026-12-27.** See [design.md](design.md) for the reasoning. Current detail: [M0](plans/m0-harness.md).

Every milestone: own branch and PR, tests first, small commits. `RESULTS.md` gets a row after every change that can
affect accuracy, including regressions. Each ends with scores and failure cases, then I stop for your review.

## M0: Evaluation harness

| Build | Done when |
|---|---|
| Recorder page on GitHub Pages | Your iPhone test clips pass a check for clipping, filtering and auto-gain |
| Metrics: onset, pitch, string+fret | Match `mir_eval` on fixed cases, including extra, missing and doubled notes |
| ASCII TAB reader, tuning model | Reads all seven scripts in `recordings.md`; clear errors on bad input |
| GuitarSet download and import | All 360 annotations load; known-bad ones flagged; audio git-ignored |
| Time alignment for your recordings | Times reviewed per take; note-count mismatches reported, not guessed |
| `eval` command and `RESULTS.md` writer | Perfect input scores 1.0; holdout refused without its flag |

**From you:** make this repo public and turn Pages on (I can't do either from here), create the private recordings repo,
the two test clips, then day 1 on the acoustic.

## M1: Single notes from WAV

1. Stock basic-pitch through our wrapper: the baseline row.
2. One measured change at a time: one-note-at-a-time decoding, tuning range limit, octave check, onset refinement,
   repeated notes.
3. **Early warning for M3:** measure how well your calibration notes separate by string. Report only, nothing built on it.

**Done when:** pitch F1 ≥ 0.95 on `dev`, or evidence of what blocks it. String+fret is reported with the lowest-fret
rule as a floor.

## M2: String and fret from playability

1. Path search with hand position, stretch and string-skip costs.
2. Fit the weights on GuitarSet players; test on players left out. Then check on `dev`.
3. Report string accuracy with perfect pitch supplied, to isolate this stage.

**Done when:** it clearly beats the lowest-fret rule on left-out players and on `dev`. I expect it to stay **below 0.90**.

## M3: Calibration

1. Measure inharmonicity and tone per note; test the maths on synthetic strings, labelled as synthetic.
2. Fit on calibration session A, check on session B.
3. Join with the path search; fit the balance on `dev`.
4. Only if it plateaus: a small network pre-trained on GuitarSet.

**Done when:** string+fret F1 ≥ 0.90 on `holdout` using calibration A only, or the evidence pack from design section 6.

**From you:** day 2 on the acoustic.

### Then the Sire X6

Same recordings, same steps, its own calibration and scores. Its holdout is also used once. **Done when:** ≥ 0.90 on its own
`holdout`, or its own evidence pack. Record it only after the acoustic results are in, in case they change what I ask for.

## M4: PWA

1. Record → analyse → TAB. 2. Playback with cursor. 3. Tap to correct. 4. Save and export.
5. Guitar profiles and calibration screen. 6. Install and offline.

**Done when:** the same WAV gives the same TAB in CLI and browser (automated test); works in airplane mode after first
load; analysis time measured on your phone.

**From you:** try it on your phone. I can test in Chromium here, not in Safari on your iPhone 14.

## M5: Chords

Several notes at once, one per string, reachable by one hand. Benchmarked on GuitarSet's chord tracks. It gets its own
short design, target and recordings when we get there.
