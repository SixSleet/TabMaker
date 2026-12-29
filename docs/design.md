# TabMaker: design

Status: **approved 2026-12-27, data plan changed 2026-12-29** (sections 6 and 8).
Companion documents: [plan.md](plan.md) (milestones), [recordings.md](recordings.md) (what to record).

## 1. Intent

A phone app that records one guitarist, on their own two guitars, and writes correct TAB.
Success is measured, not judged by eye: **string+fret F1 ≥ 0.90 on your held-out single-note recordings**,
for each guitar separately.

- **Goals:** accuracy on your guitars and playing; everything on-device; free; offline after first load.
- **Non-goals for now:** camera tracking, bends, slides, rhythm notation, other people's guitars.
- **Would count as failure:** a good score reached by loosening the metric, tuning on the held-out
  set, or testing on synthetic audio.

## 2. What I found before designing

Checked on 2026-12-27 with throwaway scripts that are not in this repo. The M0 harness will re-measure
anything that matters. Audio numbers use 12 GuitarSet solo tracks (2 per player, 1,096 notes).

| Finding | Evidence | Effect on the design |
|---|---|---|
| Playability rules alone are not enough | Given the *correct* pitches of all 180 GuitarSet solos, a hand-weighted hand-position model put 50% of notes on the right string. "Always lowest fret" got 31%. | M2 cannot reach 0.90 alone. **M3 decides the project.** |
| Sound and playability together could be enough | *Simulated* string evidence that is right 61% of the time rose to 90% after adding playability; 73% rose to 94%. Simulated errors were independent; real ones cluster, so this is optimistic. | Combine both; choose neither alone. |
| Stock basic-pitch falls short | Onset+pitch F1 **0.82** (P 0.78, R 0.86). Of 267 wrong notes: 118 had no real onset nearby, 93 wrong pitch, 56 wrong octave. | String+fret F1 can't exceed pitch F1. M1 needs a better decoder, not just the package. |
| basic-pitch was trained on GuitarSet | Its paper lists 648 GuitarSet tracks for training, 72 for test. | GuitarSet **pitch/onset** scores are flattering. Your recordings are the only clean test of those. |
| The package fails on the WASM backend | `tf.signal.frame` creates a tensor with no dtype, which WASM rejects. With our own framing it runs, matches the CPU backend to 7e-6, at about 9× realtime on this machine. Pure-JS ran below realtime. | We use its model and note decoder, but own the wrapper. |
| The package leaks memory | 264 tensors left behind after 42 s of audio. | Our wrapper disposes them. Matters on phones. |
| Random train/test splits mislead | A 2026 browser string classifier scored 97% on a shuffled split but 87% on a recording session it had never seen. | Split by **recording session**, never by note. |

Published context: the best GuitarSet result I read for notes with the correct string is F1 0.51 (FretNet),
for a general model on unseen players, chords included. Calibrating to *your* guitar is what makes 0.90 plausible.
It is **not guaranteed**.

### The accuracy budget

    string+fret F1  ≈  pitch F1  ×  share of those notes on the right string
         0.90       ≈    0.95    ×  0.95

Both halves must reach about 95%.

## 3. Approaches considered

| | A. Modular pipeline **(recommended)** | B. One end-to-end network | C. Classic signal processing only |
|---|---|---|---|
| How | basic-pitch finds notes → calibrated string evidence → path search picks positions | Train a network that outputs string+fret directly (like FretNet), then fine-tune on you | Pitch tracker + onset detector, no neural network |
| For | Each stage is measured and fixed separately; calibration needs minutes of audio; extends to chords | Fewest hand-made rules | Small, fast, strong on clean single notes |
| Against | More parts | Needs far more labelled audio than you can record; published scores are well below target; failures are opaque | Single notes only, so M5 would need a rewrite |

**Recommendation: A.** I'd use C's pitch tracker *inside* A as a cross-check on octave errors.
B's small-network idea stays as the fallback if the simple M3 classifier plateaus.

### Could Claude do the listening, on your subscription?

No, for three independent reasons:

1. **It can't hear.** Current Claude models accept text and images, not audio.
2. **It isn't allowed.** Anthropic doesn't permit third-party apps to use Claude subscription logins.
   An app needs an API key, which is billed separately.
3. **It breaks your constraints:** offline, free, on-device.

Your subscription already covers this development work: building, running the harness and analysing failures.

## 4. How it works

    microphone (48 kHz, no phone processing)
       ├─► 22 kHz copy ─► basic-pitch ─► note decoder ─► notes: time + pitch
       └─► 48 kHz copy ─► string evidence per note ──────┐
                                                         ▼
                 tuning + your calibration ─► path search ─► TAB + confidence

**Note decoder (M1).** basic-pitch outputs, every 11.6 ms, a probability that each pitch is sounding or
starting. The stock decoder allows many notes at once. For single notes we search for the best *one-note-at-a-time*
path, limit it to pitches your tuning can produce, check octaves, and refine start times on the 48 kHz audio.
Each is a separate, measured change.

**Path search (M2).** The same pitch often exists in 3–5 places. This is a shortest-path problem: each
note's possible positions are nodes; edges cost hand movement, finger stretch and string skips. The Viterbi
algorithm (dynamic programming) finds the cheapest route through the whole phrase.

**String evidence (M3).** Same pitch, different string, slightly different sound:

- *Inharmonicity.* Real strings are stiff, so overtones run slightly sharp of exact multiples, by an amount set
  by thickness and vibrating length. For one string it follows a law: about 1.8× more for every 5 frets up.
  So a few calibrated frets predict the rest.
- *Overtone balance, attack and decay.* These separate wound from plain strings but also change with how hard
  and where you pick, which is why calibration includes soft and hard notes.

A small statistical classifier turns these into a probability per string. The path search adds it to the
movement cost, so clear sound overrides hand position and vice versa. It is small enough to train on your phone.

**Confidence.** The gap between best and second-best path marks doubtful notes, so M4 can highlight what to check.

## 5. Code structure

| Package | Contents | May depend on |
|---|---|---|
| `packages/core` | Pure TypeScript: tuning, signal processing, basic-pitch wrapper, path search, calibration, metrics, TAB format | tfjs, basic-pitch |
| `packages/cli` | Evaluation harness, calibration, GuitarSet import (Node) | core |
| `apps/web` | Angular PWA | core |

**Main rule: the CLI and the phone run the same `core` code on the same WASM backend, including the resampler.**
Otherwise the harness would score something you don't use.

Versions: Angular 22 with TypeScript 6.0 (Angular 22 rejects 7.x), tfjs 3.21 (required by basic-pitch), Vitest, npm workspaces.

**Tuning** is data (`[40,45,50,55,59,64]` = E A D G B E, plus fret count), passed in everywhere, never hard-coded. The number of
strings comes from that list. A **guitar profile** is a name, a tuning and a calibration.

**TAB files.** References are plain ASCII TAB you can type. The harness adds times in a JSON file beside it.
The app exports the same two formats, so a corrected take can become test data.

### PWA (M4)

- Raw samples through an AudioWorklet; not `MediaRecorder`, which compresses. Echo cancellation, noise
  suppression and auto-gain requested off.
- Analysis in a Web Worker **after you press stop**. The path search is better when it sees the whole phrase,
  so TAB is not live.
- Tap a note → other positions for the same pitch, most likely first; also change pitch, delete, add.
- Playback: your recording with a cursor on the TAB. Storage: IndexedDB. Export: `.txt`, `.json`, `.wav`.
- Service worker caches the app, model (0.9 MB) and WASM (0.4 MB). GitHub Pages is enough: the app needs no
  special server headers.

## 6. Measurement

### Metric (fixed)

| Score | A detected note counts when |
|---|---|
| Onset | it starts within ±50 ms of a reference note |
| Pitch | onset matches **and** it is the same semitone (±50 cents) |
| **String+fret** | pitch matches **and** string and fret are exactly right |

These are the standard tolerances from `mir_eval`, the field's reference library. Each reference note matches at most
one detected note, using optimal matching. Note length isn't scored. Our implementation is tested against
`mir_eval` output, and a test pins the tolerances. **Changing them needs your approval.**

Scores pool all notes, with a 95% confidence interval. At about 370 held-out notes that is roughly ±3 points,
so 0.91 is a pass but not proof of a true 0.90.

### Data sets

| Set | Used for |
|---|---|
| GuitarSet, players 00-02 | **All tuning.** Solo tracks with at most 5% double-stops: 42 tracks, 4,035 notes |
| GuitarSet, players 03-05 | Check only, same rule: 60 tracks, 4,702 notes. Acoustic |
| IDMT-SMT-Guitar licks | Check only. Three electrics, one a Les Paul with two humbuckers like the X6 |
| `cal` | Your guitar's calibration: `t00`, plus more only if needed |
| `holdout` | Your target score only |

"Check only" means no setting is chosen by looking at it. I report totals there and take failure cases from the tuning players.

- **GuitarSet** is CC BY 4.0: free to use with attribution. Two annotations have known timing errors; both are chord tracks, and the
  importer leaves them out. basic-pitch was trained on most of it, so its pitch scores there are flattering.
- **[IDMT-SMT-Guitar](https://zenodo.org/records/7544110)** is CC BY-NC-ND 4.0: free for non-commercial use, unmodified. We only
  measure with it. **Nothing in the app may be fitted on it.** basic-pitch's paper doesn't list it as training data, so it's
  the clean check of note detection.

Scripts download both to a git-ignored folder. Neither is ever committed.

### Holdout rules

- Runs **once per milestone**, behind an explicit flag. Every run is logged in `RESULTS.md`.
- Files are fingerprinted (SHA-256), so silent changes are detected.
- I report its totals but take failure cases from `dev`. Studying holdout errors would be tuning on it.
- The target score uses calibration A only. Calibration B is recorded on the same day as the holdout, so including it
  would flatter the result.
- If it leaks into tuning, I say so and we record a new one.

### Onset times in your recordings

You supply notes, not times. The harness proposes times by aligning your TAB to volume rises in the audio,
**without using basic-pitch**, so the system isn't marking its own work. I review each take and freeze times before scoring.
These labels are semi-automatic and `RESULTS.md` will say so.

### If 0.90 isn't reachable

You get evidence, not a softer metric: string-by-string confusion table; score with perfect pitch supplied and
with perfect strings supplied (shows which half fails); score against amount of calibration audio; and what the
best next step would cost.

### Left to implementation

Cost weights, filter sizes, exact tone features, confidence-interval method and screen layout. All are settled by
measurement or shown to you at the milestone review.

## 7. Risks

| Risk | Response |
|---|---|
| Phone processing removes the detail that identifies strings. Older iOS filtered high frequencies; WebKit's developers believe it's fixed when echo cancellation is off, unconfirmed. | One test clip before you record anything else |
| Electric tone varies: amp settings, pickup switch and tone knob all change the sound | Clean amp; one fixed setting per calibration. Changing it means recalibrating |
| Fast notes leave too little sound (the median note in GuitarSet solos lasts 0.2 s) | Shorter analysis window, lean on playability, report score by note length |
| Calibration goes stale as strings age | Two calibration sessions on different days measure this |
| Slow on your phone | Not measured yet; timed in M4 |

## 8. Decisions

- **Phone:** iPhone 14. **Guitars:** Sire X6 (6-string electric, two humbuckers) and a steel-string acoustic.
- **Few recordings (2026-12-29).** You record `t00` and one or two held-out takes per guitar, instead of about 20 minutes. The price is
  a wider margin on the final score, and calibration may need more than `t00`.
- **Acoustic first, then the X6.** The iPhone hears an acoustic directly, with no amp in between; GuitarSet is also
  acoustic; and the inharmonicity study found fewer string errors on acoustic than electric.
- **Each guitar has its own calibration, held-out set and 0.90 target.** Scores are never averaged, so a weak guitar
  can't hide behind a strong one. The app asks which guitar you're playing.
- **Hosting:** GitHub Pages from this repo, which you'll make public. No second app repo.
- **Recordings never enter this repo.** Making a repo public also publishes its whole history. They go in a separate
  **private** repo, `tabmaker-recordings`: free, about 230 MB for both guitars, against GitHub's 1 GB recommendation.
  Your own riffs' TAB and the note times go there too. CI fails if an audio file is ever added here.

## Sources

- basic-pitch: [paper](https://arxiv.org/abs/2203.09893), [npm package](https://www.npmjs.com/package/@spotify/basic-pitch) (Apache-2.0)
- [GuitarSet](https://zenodo.org/records/3371780) (CC BY 4.0): Xi, Bittner, Pauwels, Ye, Bello, ISMIR 2018
- [FretNet](https://arxiv.org/abs/2212.03023), string+fret results on GuitarSet
- [Fretiq](https://arxiv.org/abs/2607.18303), browser string classifier and the split problem
- [Hjerrild & Christensen 2019](https://vbn.aau.dk/ws/files/333801680/icassp_plucking_position_estimation.pdf), inharmonicity: 1.5% error on isolated notes
- [Sire X6](https://www.sire-usa.com/products/sire-larry-carlton-x6-6-string-headless) and [Andertons listing](https://www.andertons.co.uk/sire-x6-headless-6string-electric-guitar--transparent-black)
- GitHub: [Pages availability](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site), [repository size](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)
- [WebKit bug 192932](https://bugs.webkit.org/show_bug.cgi?id=192932), iOS microphone filtering
- Claude: [model inputs](https://platform.claude.com/docs/en/about-claude/models/overview), [subscription terms](https://code.claude.com/docs/en/legal-and-compliance)
