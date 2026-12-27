import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { bootstrapF1, type Counts, prf, type Score } from '@tabmaker/core';

export interface ResultRow {
  date: string;
  commit: string;
  set: string;
  system: string;
  score: Score;
  note: string;
}

const HEADER = `| Date | Commit | Set | System | Notes | Onset P / R / F1 | Pitch P / R / F1 | **String+fret** P / R / F1 | F1 95% range | Right string | What changed |
|---|---|---|---|---|---|---|---|---|---|---|
`;

const INTRO = `# Results

Written by \`npm run tab -- eval\`. Rows are only ever added, regressions included.

- **Onset**: start time within 50 ms. **Pitch**: and the right semitone. **String+fret**: and the exact place on the neck.
- **Right string**: of the notes with correct pitch, the share on the correct string.
- **HOLDOUT** rows are the only ones that count towards the 0.90 target.
- \`perfect\` and \`lowest-fret\` are given the true notes; they check the harness and set a floor. They don't listen to audio.
- \`align\` is given the true notes in order and has to find their times. It measures the tool that proposes note times, not transcription.

`;

const text = (counts: Counts) => Object.values(prf(counts)).map(v => v.toFixed(3)).join(' / ');

export function describeScore(score: Score) {
  const { low, high } = bootstrapF1(score.tabBlocks);
  return {
    notes: score.tab.ref,
    onset: text(score.onset),
    pitch: text(score.pitch),
    tab: text(score.tab),
    range: `${low.toFixed(3)}–${high.toFixed(3)}`,
    stringAccuracy: score.pitch.hits ? (score.tab.hits / score.pitch.hits).toFixed(3) : 'n/a',
  };
}

export function appendResult(path: string, { date, commit, set, system, score, note }: ResultRow): void {
  if (!existsSync(path)) writeFileSync(path, INTRO + HEADER);
  else if (!readFileSync(path, 'utf8').includes(HEADER)) appendFileSync(path, `\n${HEADER}`);
  const d = describeScore(score);
  const cells = [date, commit, set, system, d.notes, d.onset, d.pitch, d.tab, d.range, d.stringAccuracy, note];
  appendFileSync(path, `| ${cells.map(c => String(c).replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |\n`);
}
