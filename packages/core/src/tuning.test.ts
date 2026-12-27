import { expect, test } from 'vitest';
import { pitchOf, positionsFor, STANDARD_TUNING, type Tuning } from './tuning.ts';

test('string 1 is the highest string and string 6 the lowest', () => {
  expect(pitchOf(STANDARD_TUNING, 1, 0)).toBe(64);
  expect(pitchOf(STANDARD_TUNING, 6, 0)).toBe(40);
  expect(pitchOf(STANDARD_TUNING, 3, 9)).toBe(64);
});

test('lists every place a pitch can be played, lowest fret first', () => {
  expect(positionsFor(STANDARD_TUNING, 64)).toEqual([
    { string: 1, fret: 0 }, { string: 2, fret: 5 }, { string: 3, fret: 9 }, { string: 4, fret: 14 }, { string: 5, fret: 19 }, { string: 6, fret: 24 },
  ]);
  expect(positionsFor(STANDARD_TUNING, 40)).toEqual([{ string: 6, fret: 0 }]);
  expect(positionsFor(STANDARD_TUNING, 39)).toEqual([]);
});

test('works for any tuning and number of strings', () => {
  const dropD7: Tuning = { name: '7-string', openMidi: [35, 40, 45, 50, 55, 59, 64], maxFret: 12 };
  expect(pitchOf(dropD7, 7, 0)).toBe(35);
  expect(positionsFor(dropD7, 36)).toEqual([{ string: 7, fret: 1 }]);
});

test('rejects strings and frets the guitar does not have', () => {
  expect(() => pitchOf(STANDARD_TUNING, 7, 0)).toThrow(/string 7/);
  expect(() => pitchOf(STANDARD_TUNING, 1, 25)).toThrow(/fret 25/);
});
