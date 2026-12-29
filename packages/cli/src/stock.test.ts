import { readFileSync } from 'node:fs';
import { STANDARD_TUNING } from '@tabmaker/core';
import { loadNoteModel } from '@tabmaker/core/note-model';
import { expect, test } from 'vitest';
import { noteModelFiles } from '../../core/test/note-model-files.ts';
import { syntheticPlucks } from '../../core/test/synthetic.ts';
import { stockNotes } from './stock.ts';

const fixture = JSON.parse(readFileSync(new URL('../../../fixtures/basic-pitch.json', import.meta.url), 'utf8')) as {
  plucks: { midi: number; onset: number }[]; seconds: number; notes: [number, number][];
};

test('our engine plus the stock decoder give exactly the notes the original package gives', async () => {
  const model = await loadNoteModel(noteModelFiles());
  const found = stockNotes(await model.listen(syntheticPlucks(fixture.plucks, fixture.seconds, 22050), 22050), STANDARD_TUNING);
  const key = (onset: number, pitch: number) => `${onset.toFixed(3)} ${pitch}`;
  expect(found.map(n => key(n.onset, n.pitch)).sort()).toEqual(fixture.notes.map(([onset, pitch]) => key(onset, pitch)).sort());
  expect(found.find(n => n.pitch === 64)).toMatchObject({ string: 1, fret: 0 });
}, 30_000);
