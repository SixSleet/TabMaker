import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { TAKES } from './takes.ts';
import { pitchOf, STANDARD_TUNING } from './tuning.ts';

const ids = TAKES.map(t => t.id);
const notes = (id: string) => TAKES.find(t => t.id === id)!.positions!;

test('lists every take in recording order, once', () => {
  const strings = [6, 5, 4, 3, 2, 1];
  const series = (prefix: string) => [1, 2, 3, 4, 5, 6].map(n => `${prefix}0${n}`);
  expect(ids).toEqual(['t00', ...strings.map(s => `cal-a-s${s}`), 'pairs-a', ...series('d'), ...strings.map(s => `cal-b-s${s}`), ...series('h')]);
});

test('the recording guide mentions every kind of take', () => {
  const guide = readFileSync(new URL('../../../docs/recordings.md', import.meta.url), 'utf8');
  for (const id of ['t00', 'cal-a-s6', 'cal-a-s1', 'pairs-a', 'cal-b-s6', 'cal-b-s1', 'd01', 'd06', 'h01', 'h06']) expect(guide).toContain(id);
});

test('the test clip is the six open strings, low to high', () => {
  expect(notes('t00').map(p => pitchOf(STANDARD_TUNING, p.string, p.fret))).toEqual(STANDARD_TUNING.openMidi);
});

test('a calibration take plays six frets of one string, four times each', () => {
  expect(notes('cal-b-s5')).toHaveLength(24);
  expect(new Set(notes('cal-b-s5').map(p => p.string))).toEqual(new Set([5]));
  expect(notes('cal-b-s5').map(p => p.fret).filter((_, i) => i % 4 === 0)).toEqual([0, 3, 5, 7, 9, 12]);
});

test('each row of the pairs take alternates two places with the same pitch', () => {
  const pairs = notes('pairs-a');
  expect(pairs).toHaveLength(60);
  for (let row = 0; row < 10; row++) {
    const six = pairs.slice(row * 6, row * 6 + 6);
    expect(new Set(six.map(p => pitchOf(STANDARD_TUNING, p.string, p.fret))).size).toBe(1);
    expect(six.map(p => p.string)).toEqual([0, 1, 2, 3, 4, 5].map(i => six[i % 2]!.string));
    expect(six[0]!.string).toBe(six[1]!.string + 1);
  }
});

test('notes that belong together are kept together', () => {
  for (const { positions, perRow, barEvery } of TAKES) {
    if (barEvery) expect([perRow % barEvery, positions!.length % barEvery]).toEqual([0, 0]);
  }
  expect(TAKES.filter(t => t.barEvery).map(t => t.id.slice(0, 5))).toEqual([...Array(6).fill('cal-a'), 'pairs', ...Array(6).fill('cal-b')]);
});

test('own riffs and scripts bring their notes from elsewhere', () => {
  for (const id of ['d01', 'd05', 'h03', 'h06']) expect(TAKES.find(t => t.id === id)!.positions).toBeUndefined();
});
