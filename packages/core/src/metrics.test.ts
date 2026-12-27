import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { bootstrapF1, type Note, ONSET_TOLERANCE_S, prf, scoreNotes, total } from './metrics.ts';

const n = (onset: number, string = 1, fret = 0, pitch = 64 + fret): Note => ({ onset, pitch, string, fret });
const fixture = JSON.parse(readFileSync(new URL('../../../fixtures/mir_eval.json', import.meta.url), 'utf8')) as {
  cases: { ref: Note[]; est: Note[]; hits: { onset: number; pitch: number; tab: number } }[];
};

test('the onset tolerance is 50 ms; changing it needs the owner to agree', () => {
  expect(ONSET_TOLERANCE_S).toBe(0.05);
});

test('agrees with mir_eval on every fixture', () => {
  expect(fixture.cases).toHaveLength(200);
  for (const { ref, est, hits } of fixture.cases) {
    const score = scoreNotes(ref, est);
    expect({ onset: score.onset.hits, pitch: score.pitch.hits, tab: score.tab.hits }).toEqual(hits);
    expect([score.tab.ref, score.tab.est]).toEqual([ref.length, est.length]);
  }
});

test('a perfect transcription scores 1 on everything', () => {
  const ref = [n(0), n(0.5, 2, 3, 62), n(1, 6, 0, 40)];
  const score = scoreNotes(ref, ref);
  for (const part of [score.onset, score.pitch, score.tab]) expect(prf(part)).toEqual({ precision: 1, recall: 1, f1: 1 });
});

test('right pitch on the wrong string counts for pitch but not for TAB', () => {
  const score = scoreNotes([n(1, 1, 0, 64)], [n(1, 2, 5, 64)]);
  expect([score.onset.hits, score.pitch.hits, score.tab.hits]).toEqual([1, 1, 0]);
});

test('an octave error counts for onset only', () => {
  const score = scoreNotes([n(1, 1, 0, 64)], [n(1, 1, 12, 76)]);
  expect([score.onset.hits, score.pitch.hits, score.tab.hits]).toEqual([1, 0, 0]);
});

test('50 ms late is accepted and 51 ms late is not', () => {
  expect(scoreNotes([n(1)], [n(1.05)]).onset.hits).toBe(1);
  expect(scoreNotes([n(1)], [n(1.051)]).onset.hits).toBe(0);
});

test('detecting one note twice costs precision', () => {
  expect(prf(scoreNotes([n(1)], [n(1), n(1.02)]).tab)).toEqual({ precision: 0.5, recall: 1, f1: 2 / 3 });
});

test('matching is optimal: taking the nearest note first would lose one here', () => {
  expect(scoreNotes([n(1), n(1.04)], [n(1.03), n(1.08)]).onset.hits).toBe(2);
});

test('the order of the notes in the input does not matter', () => {
  expect(scoreNotes([n(1.04), n(1)], [n(1.03), n(1.08)]).onset.hits).toBe(2);
  for (const { ref, est, hits } of fixture.cases) expect(scoreNotes(ref.toReversed(), est).tab.hits).toBe(hits.tab);
});

test('no notes gives 0, never NaN', () => {
  expect(prf(scoreNotes([], []).tab)).toEqual({ precision: 0, recall: 0, f1: 0 });
  expect(prf(scoreNotes([n(1)], []).tab)).toEqual({ precision: 0, recall: 0, f1: 0 });
  expect(prf(scoreNotes([], [n(1)]).tab)).toEqual({ precision: 0, recall: 0, f1: 0 });
});

test('totals pool notes, so long takes weigh more than short ones', () => {
  const perfect = scoreNotes([n(0), n(1), n(2)], [n(0), n(1), n(2)]);
  const missed = scoreNotes([n(0)], [n(3)]);
  expect(prf(total([perfect, missed]).tab)).toEqual({ precision: 0.75, recall: 0.75, f1: 0.75 });
});

test('the confidence interval surrounds the score, narrows with more data and is repeatable', () => {
  const blocks = (count: number) => Array.from({ length: count }, (_, i) => ({ hits: i % 10 ? 8 : 0, ref: 8, est: 8 }));
  const small = bootstrapF1(blocks(20), 1);
  const large = bootstrapF1(blocks(500), 1);
  expect(small.low).toBeLessThan(0.9);
  expect(small.high).toBeGreaterThan(0.9);
  expect(large.high - large.low).toBeLessThan(small.high - small.low);
  expect(bootstrapF1(blocks(20), 1)).toEqual(small);
});

test('blocks used for the interval add up to the score', () => {
  for (const { ref, est } of fixture.cases) {
    const { tab, tabBlocks } = scoreNotes(ref, est);
    const sum = (key: 'hits' | 'ref' | 'est') => tabBlocks.reduce((a, b) => a + b[key], 0);
    expect({ hits: sum('hits'), ref: sum('ref'), est: sum('est') }).toEqual(tab);
  }
});
