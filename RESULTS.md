# Results

Written by `npm run tab -- eval`. Rows are only ever added, regressions included.

- **Onset**: start time within 50 ms. **Pitch**: and the right semitone. **String+fret**: and the exact place on the neck.
- **Right string**: of the notes with correct pitch, the share on the correct string.
- **HOLDOUT** rows are the only ones that count towards the 0.90 target.
- `perfect` and `lowest-fret` are given the true notes; they check the harness and set a floor. They don't listen to audio.
- `align` is given the true notes in order and has to find their times. It measures the tool that proposes note times, not transcription.

| Date | Commit | Set | System | Notes | Onset P / R / F1 | Pitch P / R / F1 | **String+fret** P / R / F1 | F1 95% range | Right string | What changed |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-27 | 52932b3 | GuitarSet solo | perfect | 16861 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 1.000–1.000 | 1.000 | Harness check: the reference scored against itself |
| 2026-12-27 | 52932b3 | GuitarSet solo | lowest-fret | 16861 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 0.310 / 0.310 / 0.310 | 0.292–0.330 | 0.310 | Floor for string choice: true notes, always the lowest fret |
| 2026-12-27 | f69e5ca | GuitarSet solo | align | 16861 | 0.948 / 0.882 / 0.914 | 0.940 / 0.874 / 0.906 | 0.939 / 0.873 / 0.905 | 0.897–0.912 | 0.999 | Note-time tool: finds the times of known notes, double-stops included |
| 2026-12-29 | 8c06762 | GuitarSet tune | lowest-fret | 4035 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 0.167 / 0.167 / 0.167 | 0.139–0.197 | 0.167 | Floor for string choice on the M1 sets |
| 2026-12-29 | 8c06762 | GuitarSet check | lowest-fret | 4702 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 0.283 / 0.283 / 0.283 | 0.255–0.312 | 0.283 | Floor for string choice on the M1 sets |
| 2026-12-29 | 8c06762 | IDMT licks | lowest-fret | 642 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 0.327 / 0.327 / 0.327 | 0.247–0.415 | 0.327 | Floor for string choice on the M1 sets |
| 2026-12-29 | 225bea4 | GuitarSet tune | stock | 4035 | 0.813 / 0.902 / 0.855 | 0.805 / 0.893 / 0.847 | 0.133 / 0.148 / 0.140 | 0.117–0.165 | 0.165 | Baseline: basic-pitch, unmodified decoder |
| 2026-12-29 | 225bea4 | GuitarSet check | stock | 4702 | 0.853 / 0.895 / 0.873 | 0.844 / 0.886 / 0.864 | 0.242 / 0.254 / 0.248 | 0.222–0.273 | 0.287 | Baseline: basic-pitch, unmodified decoder |
| 2026-12-29 | 225bea4 | IDMT licks | stock | 642 | 0.626 / 0.992 / 0.768 | 0.626 / 0.992 / 0.768 | 0.204 / 0.322 / 0.250 | 0.185–0.314 | 0.325 | Baseline: basic-pitch, unmodified decoder |
| 2026-12-29 | 74d8edd | GuitarSet tune | single | 4035 | 0.941 / 0.937 / 0.939 | 0.925 / 0.921 / 0.923 | 0.146 / 0.146 / 0.146 | 0.122–0.172 | 0.158 | One note at a time: best path instead of thresholds; range limited to the tuning |
| 2026-12-29 | 28f3bf4 | GuitarSet tune | single | 4035 | 0.948 / 0.932 / 0.940 | 0.934 / 0.918 / 0.926 | 0.148 / 0.146 / 0.147 | 0.123–0.173 | 0.159 | Stricter sounding level |
| 2026-12-29 | 28f3bf4 | GuitarSet check | single | 4702 | 0.941 / 0.944 / 0.943 | 0.931 / 0.934 / 0.932 | 0.267 / 0.268 / 0.267 | 0.241–0.296 | 0.286 | End of M1: one note at a time, stricter sounding level |
| 2026-12-29 | 28f3bf4 | IDMT licks | single | 642 | 0.943 / 0.997 / 0.969 | 0.943 / 0.997 / 0.969 | 0.308 / 0.326 / 0.316 | 0.237–0.403 | 0.327 | End of M1: one note at a time, stricter sounding level |
