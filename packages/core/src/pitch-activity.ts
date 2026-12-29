/** basic-pitch's network covers the 88 piano keys, A0 to C8. */
export const PITCHES = 88;
export const LOWEST_PITCH = 21;

/** For every row (about 11.6 ms) and pitch, from 0 to 1: does it sound, and does it start here? Stored row by row. */
export interface PitchActivity {
  rows: number;
  frames: Float32Array;
  onsets: Float32Array;
  /** Start of a row in seconds. Windows don't hold a whole number of rows, so this isn't a plain multiple. */
  timeOf(row: number): number;
}
