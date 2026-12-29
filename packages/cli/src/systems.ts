import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeWav, findNotes, type Note, type PitchActivity, positionsFor, type Tuning } from '@tabmaker/core';
import { loadNoteModel, type NoteModel } from '@tabmaker/core/note-model';
import { noteModelFiles } from '../../core/test/note-model-files.ts';
import { proposeTimes } from './align.ts';
import { stockNotes } from './stock.ts';

export interface Item {
  id: string;
  /** Player or guitar, for sets that have several. */
  group?: string;
  wavPath: string;
  ref: Note[];
}

/** Anything that turns a recording into notes. Only the test systems below may look at `ref`. */
export type System = (item: Item) => Promise<Note[]>;

let model: Promise<NoteModel> | undefined;

async function listenTo(item: Item): Promise<PitchActivity> {
  model ??= loadNoteModel(noteModelFiles());
  const { samples, sampleRate } = decodeWav(readFileSync(item.wavPath));
  return (await model).listen(samples, sampleRate);
}

export function systemNamed(name: string, tuning: Tuning): System {
  if (name === 'perfect') return async item => item.ref;
  if (name === 'lowest-fret') return async item => item.ref.map(note => ({ ...note, ...positionsFor(tuning, note.pitch)[0]! }));
  if (name === 'align') return async item => {
    const { samples, sampleRate } = decodeWav(readFileSync(item.wavPath));
    const { onsets } = proposeTimes(samples, sampleRate, item.ref, tuning);
    return item.ref.flatMap((note, i) => (onsets[i] == null ? [] : [{ ...note, onset: onsets[i] }]));
  };
  if (name === 'stock') return async item => stockNotes(await listenTo(item), tuning);
  if (name === 'single') return async item => findNotes(await listenTo(item), tuning).map(note => ({ ...note, ...positionsFor(tuning, note.pitch)[0]! }));
  if (name.startsWith('json:')) return async item => JSON.parse(readFileSync(join(name.slice(5), `${item.id}.json`), 'utf8')) as Note[];
  throw new Error(`There is no system "${name}"; choose perfect, lowest-fret, align, stock, single, json:<folder>`);
}
