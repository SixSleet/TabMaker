# TabMaker

Listens to a guitar and writes TAB. It will be a web app for the phone that works offline and does everything on the device.

**Status: milestone 1.** It finds single notes in a WAV file: when, and which pitch. Choosing the string and fret comes next.

- [Design](docs/design.md), [milestones](docs/plan.md), [what to record](docs/recordings.md)
- [Results](RESULTS.md): every measurement, regressions included

## Run it

Needs Node 22.22.3 or later.

```
npm install
npm test                  # unit tests
npm run typecheck
npm run e2e               # recorder page in Chromium; first time: npx playwright install chromium
npm run recorder          # recorder page on this computer
npm run tab -- help       # evaluation commands
npm run tab -- guitarset  # download the acoustic benchmark (about 350 MB, not committed)
npm run tab -- idmt       # download the electric benchmark (about 390 MB, not committed)
```

## Layout

| Folder | What |
|---|---|
| `packages/core` | Tuning, TAB, metrics, note detection. Runs the same on the phone and in the harness |
| `packages/cli` | The evaluation harness |
| `apps/recorder` | The page that records takes and checks them |
| `evaluation/scripts` | TAB to play for the recordings |

Recordings are never committed here; they live in a separate private repo.

## Credits

- [basic-pitch](https://github.com/spotify/basic-pitch-ts) by Spotify (Apache-2.0): the neural network that hears pitches.
- [GuitarSet](https://zenodo.org/records/3371780) (CC BY 4.0) by Q. Xi, R. Bittner, J. Pauwels, X. Ye and J. P. Bello: acoustic benchmark.
- [IDMT-SMT-Guitar](https://zenodo.org/records/7544110) (CC BY-NC-ND 4.0) by C. Kehling, A. Männchen and A. Eppler: electric benchmark. Used
  only to measure; nothing in the app is fitted on it.
