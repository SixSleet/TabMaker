import type { Position } from './tuning.ts';

export interface RecordingTake {
  id: string;
  group: string;
  title: string;
  /** What to do, for the player. */
  instructions: string;
  /** What to play. Missing for takes whose TAB is a file: the scripts and the player's own riffs. */
  positions?: Position[];
  /** How many notes to show side by side. */
  perRow: number;
  /** Draw a bar line after this many notes. */
  barEvery?: number;
}

const STRING_NAMES = ['', 'high E', 'B', 'G', 'D', 'A', 'low E'];
const CALIBRATION_FRETS = [0, 3, 5, 7, 9, 12];
/** Same pitch in two places: [lower string, fret, higher string, fret]. */
const PAIRS = [
  [6, 5, 5, 0], [5, 5, 4, 0], [4, 5, 3, 0], [3, 4, 2, 0], [2, 5, 1, 0],
  [6, 10, 5, 5], [5, 10, 4, 5], [4, 10, 3, 5], [3, 9, 2, 5], [2, 10, 1, 5],
] as const;

const calibration = (session: 'a' | 'b', group: string): RecordingTake[] => [6, 5, 4, 3, 2, 1].map(string => ({
  id: `cal-${session}-s${string}`,
  group,
  title: `${STRING_NAMES[string]} string`,
  instructions: 'Four notes at each fret: normal, normal, soft, hard. Let each ring about 1.5 seconds, then stop it.',
  positions: CALIBRATION_FRETS.flatMap(fret => Array.from({ length: 4 }, () => ({ string, fret }))),
  perRow: 8,
  barEvery: 4,
}));

const script = (id: string, group: string, title: string): RecordingTake => ({
  id, group, title, instructions: 'Steady, comfortable tempo. Pick every note.', perRow: 16,
});

const riff = (id: string, group: string): RecordingTake => ({
  id, group, title: 'your own riff', instructions: `At least 60 notes, one at a time, the way you normally play. Write the TAB in a file that ends in ${id}.txt.`, perRow: 16,
});

const DAY_1 = 'Day 1, practice set';
const DAY_2 = 'Day 2, held-out set';

/** Everything to record, in order. docs/recordings.md explains why. */
export const TAKES: readonly RecordingTake[] = [
  {
    id: 't00',
    group: 'Before anything else',
    title: 'test clip',
    instructions: 'Six open strings, low to high. Let each ring 3 seconds.',
    positions: [6, 5, 4, 3, 2, 1].map(string => ({ string, fret: 0 })),
    perRow: 6,
  },
  ...calibration('a', 'Day 1, calibration'),
  {
    id: 'pairs-a',
    group: 'Day 1, calibration',
    title: 'same-pitch pairs',
    instructions: 'One second per note. The six notes between bars are one pitch in two places.',
    positions: PAIRS.flatMap(([a, fretA, b, fretB]) => Array.from({ length: 6 }, (_, i) => (i % 2 ? { string: b, fret: fretB } : { string: a, fret: fretA }))),
    perRow: 12,
    barEvery: 6,
  },
  script('d01', DAY_1, 'open position'),
  script('d02', DAY_1, 'fifth position'),
  script('d03', DAY_1, 'one phrase in several places'),
  script('d04', DAY_1, 'up and down each string'),
  riff('d05', DAY_1),
  riff('d06', DAY_1),
  ...calibration('b', 'Day 2, calibration'),
  script('h01', DAY_2, 'open position'),
  script('h02', DAY_2, 'seventh position'),
  script('h03', DAY_2, 'one phrase in several places'),
  riff('h04', DAY_2),
  riff('h05', DAY_2),
  riff('h06', DAY_2),
];
