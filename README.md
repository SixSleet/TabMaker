# TabMaker

Listens to a guitar and writes TAB. It will be a web app for the phone that works offline and does everything on the device.

**Status: milestone 0.** The evaluation harness and the recorder page work. Nothing transcribes audio yet.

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
npm run tab -- guitarset  # download the benchmark (about 350 MB, not committed)
```

## Layout

| Folder | What |
|---|---|
| `packages/core` | Tuning, TAB, metrics, sound basics. Runs the same on the phone and in the harness |
| `packages/cli` | The evaluation harness |
| `apps/recorder` | The page that records takes and checks them |
| `evaluation/scripts` | TAB to play for the recordings |

Recordings are never committed here; they live in a separate private repo. The benchmark is
[GuitarSet](https://zenodo.org/records/3371780) (CC BY 4.0) by Q. Xi, R. Bittner, J. Pauwels, X. Ye and J. P. Bello.
