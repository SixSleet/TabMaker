import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Note, positionsFor, type Tuning } from '@tabmaker/core';

export interface Item {
  id: string;
  wavPath: string;
  ref: Note[];
}

/** Anything that turns a recording into notes. Only the test systems below may look at `ref`. */
export type System = (item: Item) => Promise<Note[]>;

export function systemNamed(name: string, tuning: Tuning): System {
  if (name === 'perfect') return async item => item.ref;
  if (name === 'lowest-fret') return async item => item.ref.map(note => ({ ...note, ...positionsFor(tuning, note.pitch)[0]! }));
  if (name.startsWith('json:')) return async item => JSON.parse(readFileSync(join(name.slice(5), `${item.id}.json`), 'utf8')) as Note[];
  throw new Error(`There is no system "${name}"; choose perfect, lowest-fret, json:<folder>`);
}
