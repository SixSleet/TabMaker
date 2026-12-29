import { readFileSync } from 'node:fs';
import { memory } from '@tensorflow/tfjs-core';
import { beforeAll, describe, expect, test } from 'vitest';
import { noteModelFiles } from '../test/note-model-files.ts';
import { syntheticPlucks } from '../test/synthetic.ts';
import { loadNoteModel, type NoteModel } from './note-model.ts';
import { LOWEST_PITCH, PITCHES, type PitchActivity } from './pitch-activity.ts';

let model: NoteModel;
beforeAll(async () => { model = await loadNoteModel(noteModelFiles()); }, 30_000);

const fixture = JSON.parse(readFileSync(new URL('../../../fixtures/basic-pitch.json', import.meta.url), 'utf8')) as {
  plucks: { midi: number; onset: number }[]; seconds: number; rows: number; frames: [number, number, number][]; onsets: [number, number, number][];
};

/** The row where a pitch's onset signal is strongest, near a time. */
function strongest(activity: PitchActivity, midi: number, near: number): number {
  let best = 0;
  for (let t = 0; t < activity.rows; t++) {
    if (Math.abs(activity.timeOf(t) - near) < 0.1 && activity.onsets[t * PITCHES + midi - LOWEST_PITCH]! > activity.onsets[best * PITCHES + midi - LOWEST_PITCH]!) best = t;
  }
  return activity.timeOf(best);
}

describe('compared with the unmodified basic-pitch package', () => {
  let activity: PitchActivity;
  beforeAll(async () => { activity = await model.listen(syntheticPlucks(fixture.plucks, fixture.seconds, 22050), 22050); }, 30_000);

  test('covers the whole sound', () => {
    expect(activity.timeOf(activity.rows - 1)).toBeGreaterThan(fixture.seconds - 0.05);
    expect(activity.rows).toBeGreaterThanOrEqual(fixture.rows);
  });
  test.each(['frames', 'onsets'] as const)('%s are the same numbers', key => {
    expect(fixture[key].length).toBeGreaterThan(50);
    for (const [t, p, value] of fixture[key]) expect(Math.abs(activity[key][t * PITCHES + p]! - value)).toBeLessThan(0.001);
  });
});

test('times do not drift over a long take', async () => {
  const plucks = [1, 20, 40, 58].map(onset => ({ midi: 57, onset, length: 1 }));
  const activity = await model.listen(syntheticPlucks(plucks, 60, 22050), 22050);
  const errors = plucks.map(p => strongest(activity, p.midi, p.onset) - p.onset);
  for (const e of errors) expect(Math.abs(e)).toBeLessThan(0.02);
  expect(Math.max(...errors) - Math.min(...errors)).toBeLessThan(0.013);
}, 30_000);

test('accepts the rate the phone records at', async () => {
  const activity = await model.listen(syntheticPlucks([{ midi: 64, onset: 1 }], 2.5, 48000), 48000);
  expect(strongest(activity, 64, 1)).toBeCloseTo(1, 1);
});

test('leaves no memory behind', async () => {
  const sound = syntheticPlucks([{ midi: 57, onset: 0.5 }], 5, 22050);
  await model.listen(sound, 22050);
  const before = memory().numTensors;
  await model.listen(sound, 22050);
  expect(memory().numTensors).toBe(before);
});

test('a sound shorter than one window works, and so does an empty one', async () => {
  expect((await model.listen(syntheticPlucks([{ midi: 57, onset: 0.1 }], 0.5, 22050), 22050)).rows).toBeGreaterThan(40);
  expect((await model.listen(new Float32Array(0), 22050)).rows).toBe(0);
});
