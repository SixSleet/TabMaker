import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scoreNotes } from '@tabmaker/core';
import { beforeEach, expect, test } from 'vitest';
import { appendResult, describeScore, type ResultRow } from './results.ts';

let path: string;
beforeEach(() => { path = join(mkdtempSync(join(tmpdir(), 'tabmaker-')), 'RESULTS.md'); });

const note = (onset: number, string: number, fret: number, pitch: number) => ({ onset, string, fret, pitch });
const ref = [note(0, 1, 0, 64), note(1, 2, 0, 59), note(2, 3, 0, 55), note(3, 3, 2, 57)];
const est = [note(0, 1, 0, 64), note(1, 3, 4, 59), note(2, 3, 0, 43)];
const row: ResultRow = { date: '2026-12-27', commit: 'abc1234', set: 'dev', system: 'test', score: scoreNotes(ref, est), note: 'first | try' };

test('shows precision, recall and F1 for each metric, and how many strings were right', () => {
  expect(describeScore(row.score)).toMatchObject({
    onset: '1.000 / 0.750 / 0.857', pitch: '0.667 / 0.500 / 0.571', tab: '0.333 / 0.250 / 0.286', stringAccuracy: '0.500', notes: 4,
  });
});

test('adds rows to the end and never changes earlier ones', () => {
  appendResult(path, row);
  const before = readFileSync(path, 'utf8');
  appendResult(path, { ...row, note: 'second' });
  const after = readFileSync(path, 'utf8');
  expect(after.startsWith(before)).toBe(true);
  expect(after.match(/^\| 2026/gm)).toHaveLength(2);
});

test('a "|" in the note cannot break the table', () => {
  appendResult(path, row);
  const cells = (line: string) => line.split(/(?<!\\)\|/).length;
  const lines = readFileSync(path, 'utf8').split('\n').filter(line => line.startsWith('|'));
  expect(new Set(lines.map(cells)).size).toBe(1);
});

test('keeps text people wrote in the file', () => {
  writeFileSync(path, '# Results\n\nMy remark.\n');
  appendResult(path, row);
  expect(readFileSync(path, 'utf8')).toContain('My remark.');
});
