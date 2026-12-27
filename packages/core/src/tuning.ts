export interface Tuning {
  readonly name: string;
  /** MIDI pitch of each open string, lowest string first. */
  readonly openMidi: readonly number[];
  readonly maxFret: number;
}

/** A place on the neck. String 1 is the highest-pitched string, as in TAB. */
export interface Position {
  readonly string: number;
  readonly fret: number;
}

export const STANDARD_TUNING: Tuning = { name: 'Standard', openMidi: [40, 45, 50, 55, 59, 64], maxFret: 24 };

export function pitchOf(tuning: Tuning, string: number, fret: number): number {
  const open = tuning.openMidi[tuning.openMidi.length - string];
  if (open === undefined) throw new RangeError(`${tuning.name} tuning has no string ${string}`);
  if (!Number.isInteger(fret) || fret < 0 || fret > tuning.maxFret) throw new RangeError(`There is no fret ${fret} (highest is ${tuning.maxFret})`);
  return open + fret;
}

/** Every place that produces this pitch, lowest fret first. */
export function positionsFor(tuning: Tuning, midi: number): Position[] {
  return tuning.openMidi
    .map((open, i) => ({ string: tuning.openMidi.length - i, fret: midi - open }))
    .filter(p => p.fret >= 0 && p.fret <= tuning.maxFret)
    .sort((a, b) => a.fret - b.fret);
}
