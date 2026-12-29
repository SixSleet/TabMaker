import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeWav, type Note, positionsFor, type Tuning } from '@tabmaker/core';
import { proposeTimes } from './align.ts';

export interface Item {
  id: string;
  /** Player or guitar, for sets that have several. */
  group?: string;
  wavPath: string;
  ref: Note[];
}

/** Anything that turns a recording into notes. Only the test systems below may look at `ref`. */
export type System = (item: Item) => Promise<Note[]>;

export function systemNamed(name: string, tuning: Tuning): System {
  if (name === 'perfect') return async item => item.ref;
  if (name === 'lowest-fret') return async item => item.ref.map(note => ({ ...note, ...positionsFor(tuning, note.pitch)[0]! }));
  if (name === 'align') return async item => {
    const { samples, sampleRate } = decodeWav(readFileSync(item.wavPath));
    const { onsets } = proposeTimes(samples, sampleRate, item.ref, tuning);
    return item.ref.flatMap((note, i) => (onsets[i] == null ? [] : [{ ...note, onset: onsets[i] }]));
  };
  if (name.startsWith('json:')) return async item => JSON.parse(readFileSync(join(name.slice(5), `${item.id}.json`), 'utf8')) as Note[];
  throw new Error(`There is no system "${name}"; choose perfect, lowest-fret, align, json:<folder>`);
}
