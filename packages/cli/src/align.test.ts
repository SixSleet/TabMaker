import { pitchOf, type Position, STANDARD_TUNING as T } from '@tabmaker/core';
import { describe, expect, test } from 'vitest';
import { syntheticPlucks } from '../../core/test/synthetic.ts';
import { proposeTimes } from './align.ts';

const melody: Position[] = [[6, 0], [6, 3], [5, 2], [4, 0], [4, 2], [4, 2], [3, 0], [2, 1], [1, 0], [1, 3], [2, 1], [5, 3]].map(([string, fret]) => ({ string: string!, fret: fret! }));
const times = melody.map((_, i) => 0.5 + i * 0.35 + (i % 3) * 0.02);
const play = (positions: readonly Position[], onsets: readonly number[], length = 0.33) =>
  syntheticPlucks(positions.map((p, i) => ({ midi: pitchOf(T, p.string, p.fret), onset: onsets[i]!, length })), onsets.at(-1)! + 1.5);

const worst = (found: readonly (number | null)[], expected: readonly number[]) => Math.max(...expected.map((t, i) => Math.abs((found[i] ?? Infinity) - t)));

test('finds every note of a synthetic melody within 10 ms, repeated notes included', () => {
  const { onsets, problems } = proposeTimes(play(melody, times), 48000, melody, T);
  expect(problems).toEqual([]);
  expect(worst(onsets, times)).toBeLessThan(0.01);
});

test('works at 44.1 kHz', () => {
  const audio = syntheticPlucks(melody.map((p, i) => ({ midi: pitchOf(T, p.string, p.fret), onset: times[i]!, length: 0.33 })), 6, 44100);
  expect(worst(proposeTimes(audio, 44100, melody, T).onsets, times)).toBeLessThan(0.01);
});

test('times do not drift over a long 44.1 kHz take', () => {
  const late = times.map(t => t + 40);
  const audio = syntheticPlucks(melody.map((p, i) => ({ midi: pitchOf(T, p.string, p.fret), onset: late[i]!, length: 0.33 })), 46, 44100);
  expect(worst(proposeTimes(audio, 44100, melody, T).onsets, late)).toBeLessThan(0.01);
});

test('notes that keep ringing into each other are still found', () => {
  const { onsets } = proposeTimes(play(melody, times, 1.5), 48000, melody, T);
  expect(worst(onsets, times)).toBeLessThan(0.02);
});

test('a skipped note is reported, not hidden behind the pick touching the string before the next one', () => {
  const repeated = Array.from({ length: 10 }, () => ({ string: 2, fret: 3 }));
  const played = Array.from({ length: 9 }, (_, i) => 0.5 + i * 0.25);
  const audio = syntheticPlucks(played.flatMap(onset => [
    { midi: 62, onset: onset - 0.045, amplitude: 0.05, length: 0.03 },
    { midi: 62, onset, length: 0.2 },
  ]), 4);
  const { onsets, problems } = proposeTimes(audio, 48000, repeated, T);
  expect(problems).toEqual([expect.stringMatching(/not found/)]);
  expect(worst(onsets.filter(t => t !== null), played)).toBeLessThan(0.01);
});

describe('when the playing does not match the TAB, it says so', () => {
  test('a note in the TAB was not played', () => {
    const skipped = 7;
    const { onsets, problems } = proposeTimes(play(melody.toSpliced(skipped, 1), times.toSpliced(skipped, 1)), 48000, melody, T);
    expect(onsets[skipped]).toBeNull();
    expect(problems).toEqual([expect.stringMatching(/note 8 .*string 2, fret 1.*not found/)]);
    expect(worst(onsets.toSpliced(skipped, 1), times.toSpliced(skipped, 1))).toBeLessThan(0.01);
  });
  test('an extra note was played', () => {
    const { onsets, problems } = proposeTimes(play(melody, times), 48000, melody.toSpliced(7, 1), T);
    expect(problems).toEqual([expect.stringMatching(/extra note.*2\.97 s/)]);
    expect(worst(onsets, times.toSpliced(7, 1))).toBeLessThan(0.01);
  });
  test('silence', () => {
    const { onsets, problems } = proposeTimes(new Float32Array(48000), 48000, melody.slice(0, 2), T);
    expect(onsets).toEqual([null, null]);
    expect(problems).toHaveLength(2);
  });
});
