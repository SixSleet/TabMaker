import type { Position } from './tuning.ts';

export interface Note extends Position {
  /** Start time in seconds. */
  readonly onset: number;
  /** MIDI pitch; whole semitones. */
  readonly pitch: number;
}

export interface Counts {
  hits: number;
  ref: number;
  est: number;
}

export interface Score {
  /** Start time right. */
  onset: Counts;
  /** Start time and pitch right. */
  pitch: Counts;
  /** Start time, pitch, string and fret right. The target metric. */
  tab: Counts;
  /** `tab` split into 5-second stretches, for the confidence interval. */
  tabBlocks: Counts[];
}

/** mir_eval's standard tolerance. Fixed: changing it would change what every score in RESULTS.md means. */
export const ONSET_TOLERANCE_S = 0.05;
const BLOCK_S = 5;

type Agrees = (ref: Note, est: Note) => boolean;
const samePitch: Agrees = (a, b) => a.pitch === b.pitch;
const samePlace: Agrees = (a, b) => samePitch(a, b) && a.string === b.string && a.fret === b.fret;

/** mir_eval rounds time differences to 0.1 ms, so that 50 ms exactly is accepted despite floating-point noise. */
const onTime: Agrees = (a, b) => Math.round(Math.abs(a.onset - b.onset) * 1e4) <= ONSET_TOLERANCE_S * 1e4;

/**
 * Largest possible one-to-one matching (Kuhn's algorithm): a note may be re-matched to make room for another.
 * Returns, for each estimated note, the index of its reference note or -1.
 */
function match(ref: readonly Note[], est: readonly Note[], agrees: Agrees): number[] {
  const options = ref.map(r => est.flatMap((e, j) => (onTime(r, e) && agrees(r, e) ? [j] : [])));
  const refOf = new Array<number>(est.length).fill(-1);
  const assign = (i: number, visited: Set<number>): boolean => {
    for (const j of options[i]!) {
      if (visited.has(j)) continue;
      visited.add(j);
      if (refOf[j] === -1 || assign(refOf[j]!, visited)) {
        refOf[j] = i;
        return true;
      }
    }
    return false;
  };
  ref.forEach((_, i) => assign(i, new Set()));
  return refOf;
}

function split(ref: readonly Note[], est: readonly Note[], refOf: readonly number[]): Counts[] {
  const blocks = new Map<number, Counts>();
  const at = (onset: number) => {
    const key = Math.floor(onset / BLOCK_S);
    if (!blocks.has(key)) blocks.set(key, { hits: 0, ref: 0, est: 0 });
    return blocks.get(key)!;
  };
  for (const note of ref) at(note.onset).ref++;
  est.forEach((note, j) => {
    const matched = ref[refOf[j]!];
    const block = at((matched ?? note).onset);
    block.est++;
    if (matched) block.hits++;
  });
  return [...blocks.values()];
}

export function scoreNotes(ref: readonly Note[], est: readonly Note[]): Score {
  const count = (refOf: number[]): Counts => ({ hits: refOf.filter(i => i !== -1).length, ref: ref.length, est: est.length });
  const tab = match(ref, est, samePlace);
  return {
    onset: count(match(ref, est, () => true)),
    pitch: count(match(ref, est, samePitch)),
    tab: count(tab),
    tabBlocks: split(ref, est, tab),
  };
}

/** Pools several takes note by note. */
export function total(scores: readonly Score[]): Score {
  const sum = (part: 'onset' | 'pitch' | 'tab') =>
    scores.reduce((acc, s) => ({ hits: acc.hits + s[part].hits, ref: acc.ref + s[part].ref, est: acc.est + s[part].est }), { hits: 0, ref: 0, est: 0 });
  return { onset: sum('onset'), pitch: sum('pitch'), tab: sum('tab'), tabBlocks: scores.flatMap(s => s.tabBlocks) };
}

export function prf({ hits, ref, est }: Counts): { precision: number; recall: number; f1: number } {
  return { precision: est ? hits / est : 0, recall: ref ? hits / ref : 0, f1: ref + est ? (2 * hits) / (ref + est) : 0 };
}

/** Small seeded generator, so that a score always gets the same interval. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** 95% interval for F1: re-draws the blocks with replacement and sees how much the score moves. */
export function bootstrapF1(blocks: readonly Counts[], seed = 1, draws = 1000): { low: number; high: number } {
  if (!blocks.length) return { low: 0, high: 0 };
  const next = random(seed);
  const scores = Array.from({ length: draws }, () => {
    const sum = { hits: 0, ref: 0, est: 0 };
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[Math.floor(next() * blocks.length)]!;
      sum.hits += block.hits;
      sum.ref += block.ref;
      sum.est += block.est;
    }
    return prf(sum).f1;
  }).sort((a, b) => a - b);
  return { low: scores[Math.floor(draws * 0.025)]!, high: scores[Math.ceil(draws * 0.975) - 1]! };
}
