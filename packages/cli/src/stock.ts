import { createRequire } from 'node:module';
import { type Note, positionsFor, type Tuning } from '@tabmaker/core';
import { PITCHES, type PitchActivity } from '@tabmaker/core/note-model';

type BasicPitch = typeof import('@spotify/basic-pitch');
// Loaded by path, because the package's front door also starts a second copy of the TensorFlow engine.
const { outputToNotesPoly, noteFramesToTime } = createRequire(import.meta.url)('@spotify/basic-pitch/cjs/toMidi.js') as BasicPitch;

const rowsOf = (values: Float32Array) => Array.from({ length: values.length / PITCHES }, (_, t) => [...values.subarray(t * PITCHES, (t + 1) * PITCHES)]);

/** basic-pitch's own note decoder with the settings from its README: the baseline that ours has to beat. */
export function stockNotes(activity: PitchActivity, tuning: Tuning): Note[] {
  return noteFramesToTime(outputToNotesPoly(rowsOf(activity.frames), rowsOf(activity.onsets), 0.5, 0.3, 11)).map(note => ({
    onset: note.startTimeSeconds,
    pitch: note.pitchMidi,
    // It can report notes no guitar has; those have no place on the neck and count as wrong.
    ...(positionsFor(tuning, note.pitchMidi)[0] ?? { string: 0, fret: 0 }),
  }));
}
