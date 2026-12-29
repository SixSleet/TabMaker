import { expect, test } from 'vitest';
import { findNotes } from './find-notes.ts';
import { LOWEST_PITCH, PITCHES, type PitchActivity } from './pitch-activity.ts';
import { STANDARD_TUNING } from './tuning.ts';

interface Sounding { pitch: number; from: number; to: number; level?: number; attack?: number }

/** Made-up network output: each note sounds over a range of rows and peaks in the onset signal on its first row. */
function activity(rows: number, ...notes: Sounding[]): PitchActivity {
  const frames = new Float32Array(rows * PITCHES).fill(0.01);
  const onsets = new Float32Array(rows * PITCHES).fill(0.01);
  for (const { pitch, from, to, level = 0.8, attack = 0.8 } of notes) {
    const column = pitch - LOWEST_PITCH;
    for (let t = from; t < to; t++) frames[t * PITCHES + column] = level;
    onsets[from * PITCHES + column] = Math.max(attack, onsets[from * PITCHES + column]!);
    for (const t of [from - 1, from + 1]) onsets[t * PITCHES + column] = Math.max(attack / 2, onsets[t * PITCHES + column]!);
  }
  return { rows, frames, onsets, timeOf: row => row / 100 };
}
const found = (...args: Parameters<typeof activity>) => findNotes(activity(...args), STANDARD_TUNING).map(n => [n.onset, n.pitch]);

test('notes come out in order, with the time of their attack', () => {
  expect(found(200, { pitch: 64, from: 120, to: 190 }, { pitch: 45, from: 20, to: 110 })).toEqual([[0.2, 45], [1.2, 64]]);
});

test('an octave ringing along is not a second note', () => {
  expect(found(150, { pitch: 45, from: 20, to: 100 }, { pitch: 57, from: 20, to: 90, level: 0.6, attack: 0.6 })).toEqual([[0.2, 45]]);
});

test('a string that keeps ringing does not hide the next note', () => {
  expect(found(200, { pitch: 45, from: 20, to: 180, level: 0.7 }, { pitch: 57, from: 80, to: 180 })).toEqual([[0.2, 45], [0.8, 57]]);
});

test('the same note picked again is two notes', () => {
  expect(found(200, { pitch: 52, from: 20, to: 80 }, { pitch: 52, from: 80, to: 160 })).toEqual([[0.2, 52], [0.8, 52]]);
});

test('two attack peaks closer than a hand can pick are one note', () => {
  expect(found(150, { pitch: 52, from: 20, to: 100 }, { pitch: 52, from: 25, to: 100, attack: 0.75 })).toEqual([[0.2, 52]]);
});

test('a hammer-on is found although its attack is faint', () => {
  expect(found(200, { pitch: 52, from: 20, to: 80 }, { pitch: 54, from: 80, to: 160, attack: 0.15 })).toEqual([[0.2, 52], [0.8, 54]]);
});

test('a hammer-on by one fret is still a new note', () => {
  expect(found(200, { pitch: 52, from: 20, to: 80 }, { pitch: 53, from: 80, to: 160, attack: 0.5 })).toEqual([[0.2, 52], [0.8, 53]]);
});

test('sounds the guitar cannot make are ignored', () => {
  expect(found(200, { pitch: 30, from: 20, to: 90 }, { pitch: 95, from: 100, to: 180 })).toEqual([]);
  const lowered = { ...STANDARD_TUNING, openMidi: [28, 45, 50, 55, 59, 64] };
  expect(findNotes(activity(200, { pitch: 30, from: 20, to: 90 }), lowered)).toHaveLength(1);
});

test('silence and an empty recording have no notes', () => {
  expect(found(200)).toEqual([]);
  expect(found(0)).toEqual([]);
});
