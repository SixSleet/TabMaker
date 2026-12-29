import { LOWEST_PITCH, PITCHES, type PitchActivity } from './pitch-activity.ts';
import type { Tuning } from './tuning.ts';

export interface PlayedNote {
  /** Start time in seconds. */
  onset: number;
  pitch: number;
}

/** Chosen on GuitarSet players 00-02; the score changes by less than 0.005 for nearby values. */
const SETTINGS = {
  /** A pitch counts as sounding above this. */
  sounding: 0.4,
  /** A start signal weaker than this costs, a stronger one earns. */
  attack: 0.7,
  attackWeight: 4,
  /** Shortest note, and the least distance between two attack peaks, in rows of 11.6 ms. */
  shortest: 7,
};

interface PathNote {
  pitch: number;
  row: number;
  before: PathNote | null;
}

const logit = (p: number) => Math.log(Math.max(p, 1e-4) / Math.max(1 - p, 1e-4));

/**
 * Finds the best sequence of notes when only one can sound at a time. Dynamic programming: at each row, a pitch
 * either continues or starts anew after the best path that has ended by then. An octave ringing along would have
 * to replace the real note, so it loses.
 */
export function findNotes(activity: PitchActivity, tuning: Tuning, settings = SETTINGS): PlayedNote[] {
  const { rows, frames, onsets } = activity;
  const lowest = Math.max(LOWEST_PITCH, Math.min(...tuning.openMidi));
  const highest = Math.min(LOWEST_PITCH + PITCHES - 1, Math.max(...tuning.openMidi) + tuning.maxFret);
  const { attackWeight, shortest } = settings;
  const soundingCost = logit(settings.sounding);
  const attackCost = logit(settings.attack);

  /** The start signal, where it is the highest within `shortest` rows; otherwise nothing. */
  const attackAt = (cell: number) => {
    const value = onsets[cell]!;
    for (let k = 1; k <= shortest; k++) {
      if ((onsets[cell - k * PITCHES] ?? 0) > value || (onsets[cell + k * PITCHES] ?? 0) >= value) return 0;
    }
    return value;
  };

  const count = highest - lowest + 1;
  const score = new Float64Array(count).fill(-Infinity);
  const note = new Array<PathNote | null>(count).fill(null);
  /** Best path whose notes have all ended before the current row. */
  let ended = 0;
  let lastEnded: PathNote | null = null;
  for (let t = 0; t < rows; t++) {
    let best = -Infinity;
    let bestNote: PathNote | null = null;
    for (let i = 0; i < count; i++) {
      const cell = t * PITCHES + lowest - LOWEST_PITCH + i;
      const started = ended + attackWeight * (logit(attackAt(cell)) - attackCost);
      if (started > score[i]!) {
        score[i] = started;
        note[i] = { pitch: lowest + i, row: t, before: lastEnded };
      }
      score[i]! += logit(frames[cell]!) - soundingCost;
      if (score[i]! > best && t - note[i]!.row + 1 >= shortest) {
        best = score[i]!;
        bestNote = note[i]!;
      }
    }
    if (best > ended) {
      ended = best;
      lastEnded = bestNote;
    }
  }

  const notes: PlayedNote[] = [];
  for (let n = lastEnded; n; n = n.before) notes.push({ onset: activity.timeOf(n.row), pitch: n.pitch });
  return notes.reverse();
}
