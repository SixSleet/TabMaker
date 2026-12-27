# M0 Evaluation Harness: implementation plan

> **For agentic workers:** implement task by task with superpowers:executing-plans (native execution). Steps are tests first.

**Goal:** score any transcriber against reference TAB, on GuitarSet and on the owner's recordings, and give the owner a page to record with.

**Architecture:** `packages/core` holds pure TypeScript (tuning, TAB, metrics, WAV, FFT). `packages/cli` holds Node-only harness code.
`apps/recorder` is a static page that captures raw microphone samples. Node runs the TypeScript directly, with no build step.

**Tech stack:** Node ≥ 22.22, TypeScript 6.0, Vitest 5, Vite, Playwright (already on the machine) for the recorder.

**Spec:** [../design.md](../design.md)

## Global constraints

- Onset tolerance ±50 ms; pitch = same semitone; string and fret exact; optimal one-to-one matching. A test pins these values.
- Tuning is data; standard is `[40,45,50,55,59,64]`, low to high. String 1 is the highest string.
- **No audio is ever committed.** This repo will be public. Recordings live in a separate private repo, read from
  `TABMAKER_RECORDINGS` or `../tabmaker-recordings`. GuitarSet goes in the git-ignored `data/`.
- Synthetic audio appears only in unit tests, and is named as synthetic.
- Holdout: explicit milestone flag, one run per guitar per milestone, fingerprinted, logged.
- Must work on Windows and Linux: no shell tools such as `unzip` or `ffmpeg` in shipped code.

## Review focus

1. TAB typed by hand with uneven line lengths, bar lines, titles and blank lines: read correctly, or fail naming the line and column.
2. Two-digit frets (`12`) versus adjacent frets typed without a dash (`57`): the second is an error, not fret 57.
3. A WAV that isn't 48 kHz/16-bit/mono (44.1, 24-bit, float, stereo): decoded correctly. Truncated or non-WAV: clear error.
4. A take where the note count doesn't match the TAB: reported for review, never silently aligned.
5. iPhone denies the microphone, or suspends audio when the screen locks: the page says so and never saves a silent file as good.

## Tasks

### 1. Workspace, tuning and TAB text
Files: root `package.json`, `tsconfig.json`, `packages/core/src/{tuning,tab}.ts` + tests, `evaluation/scripts/*.txt`.

Produces: `Tuning {name, openMidi, maxFret}`, `STANDARD_TUNING`, `pitchOf(t, string, fret)`, `positionsFor(t, midi): Position[]`,
`parseTab(text, t): Position[]`, `formatTab(positions, t, perLine=16): string`, `class TabError`.

Tests: all seven scripts give 61, 60, 64, 86, 63, 60 and 64 notes; format→parse returns the input; `recordings.md` contains each script
verbatim; review focus 1 and 2; two notes in one column, bends and slides are rejected; wrong string order is rejected.

### 2. Metrics
Files: `packages/core/src/metrics.ts` + tests, `tools/make-metric-fixtures.py`, `fixtures/mir_eval.json`.

Produces: `Note {onset, pitch, string, fret}`, `scoreNotes(ref, est): Score` with `onset`, `pitch`, `tab` counts, `total(scores)`,
`prf(counts)`, `bootstrapF1(blocks, seed)`.

Tests: 200 random cases plus edge cases equal `mir_eval` counts; perfect = 1; empty input = 0, not NaN; a doubled note costs
precision; greedy matching would fail one fixture; tolerance constants pinned.

### 3. WAV and signal basics
Files: `packages/core/src/{wav,fft}.ts` + tests. Produces: `decodeWav(bytes): {sampleRate, samples, comment?}`, `encodeWav(samples, rate, comment?)`,
`magnitudes(frame)`. Tests: review focus 3; round trip within one 16-bit step; comment survives; sine lands in the right bin.

### 4. GuitarSet
Files: `packages/cli/src/{zip,jams,guitarset}.ts` + tests. Produces: `readZipIndex(source)`, `readZipEntry(source, entry)` (CRC checked), `parseJams(json): Note[]`,
`loadGuitarSet(dir, {part}): Item[]`. Downloads annotations and the 180 solo microphone tracks by HTTP range, not the full 657 MB.

Tests: zip built in the test, stored and deflated, corrupt byte rejected; JAMS string 0 is low E; the two mistimed chord tracks are excluded with a reason;
integration (skipped when data is absent): 360 annotations load.

### 5. `eval`, results log and holdout guard
Files: `packages/cli/src/{main,systems,results,holdout,dataset}.ts` + tests. Systems: `perfect` (copies the reference), `lowest-fret` (true pitch and
time, lowest fret), `json:<dir>` (scores another program's output).

Tests: perfect scores 1.0 everywhere; `RESULTS.md` row appended, never rewritten; holdout refused without `--milestone`, on a second run, on a changed file, and
with unreviewed times.

### 6. Time alignment
Files: `packages/cli/src/align.ts` + tests. Produces: `proposeTimes(samples, rate, positions, tuning): Alignment` with `onsets[]` (null where a note was not found) and `problems[]`.
Method: spectral-rise onset candidates, then dynamic programming that assigns the TAB's notes in order, scored by candidate strength and how strongly
the expected pitch sounds after it. Doesn't use basic-pitch.

Tests: synthetic plucks within 10 ms; missing and extra note reported (review focus 4). Real check: recover GuitarSet solo times from note order alone and report the error.

### 7. Clip check and recorder page
Files: `packages/core/src/clip-check.ts`, `apps/recorder/*`, tests, Playwright end-to-end test.

Page: choose guitar and take, see the TAB, record, hear it, see problems, save as `<guitar>-<take>.wav`. Requests echo cancellation, noise suppression and
auto-gain off, and stores what the browser actually granted inside the WAV.

Tests: clip check flags clipping, silence, a low-pass filter, a noise gate and flat decay; end-to-end in Chromium with a synthetic
microphone; review focus 5.

### 8. CI and Pages
Files: `.github/workflows/{ci,pages}.yml`, `README.md`. CI: types, tests, and a check that no audio file is tracked. Pages deploys the recorder from `main`, and
skips itself while the repo is private.
