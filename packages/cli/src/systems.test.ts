import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeWav, STANDARD_TUNING } from '@tabmaker/core';
import { expect, test } from 'vitest';
import { syntheticPlucks } from '../../core/test/synthetic.ts';
import { systemNamed } from './systems.ts';

const ref = [{ onset: 0, pitch: 64, string: 3, fret: 9 }, { onset: 1, pitch: 40, string: 6, fret: 0 }];
const item = { id: 'take', wavPath: '/none.wav', ref };

test('"perfect" repeats the reference', async () => {
  expect(await systemNamed('perfect', STANDARD_TUNING)(item)).toEqual(ref);
});

test('"lowest-fret" keeps time and pitch but always plays nearest the nut', async () => {
  expect(await systemNamed('lowest-fret', STANDARD_TUNING)(item)).toEqual([{ onset: 0, pitch: 64, string: 1, fret: 0 }, ref[1]]);
});

test('"json:folder" scores notes another program wrote', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tabmaker-sys-'));
  writeFileSync(join(dir, 'take.json'), JSON.stringify([ref[1]]));
  expect(await systemNamed(`json:${dir}`, STANDARD_TUNING)(item)).toEqual([ref[1]]);
  await expect(systemNamed(`json:${dir}`, STANDARD_TUNING)({ ...item, id: 'other' })).rejects.toThrow(/other.json/);
});

test('"align" gets the notes in order but has to find their times in the audio', async () => {
  const wavPath = join(mkdtempSync(join(tmpdir(), 'tabmaker-sys-')), 'a.wav');
  writeFileSync(wavPath, encodeWav(syntheticPlucks([{ midi: 64, onset: 0.7 }, { midi: 40, onset: 1.4 }], 2.5), 48000));
  const found = await systemNamed('align', STANDARD_TUNING)({ id: 'a', wavPath, ref });
  expect(found.map(n => [n.string, n.fret, n.pitch])).toEqual([[3, 9, 64], [6, 0, 40]]);
  expect(found[0]!.onset).toBeCloseTo(0.7, 1);
  expect(found[1]!.onset).toBeCloseTo(1.4, 1);
});

test('"stock" listens to the recording', async () => {
  const wavPath = join(mkdtempSync(join(tmpdir(), 'tabmaker-sys-')), 'a.wav');
  writeFileSync(wavPath, encodeWav(syntheticPlucks([{ midi: 64, onset: 0.7 }], 2), 48000));
  const found = await systemNamed('stock', STANDARD_TUNING)({ id: 'a', wavPath, ref: [] });
  expect(found.some(n => n.pitch === 64 && Math.abs(n.onset - 0.7) < 0.05)).toBe(true);
}, 30_000);

test('"single" hears one note at a time and puts it at the lowest fret', async () => {
  const wavPath = join(mkdtempSync(join(tmpdir(), 'tabmaker-sys-')), 'a.wav');
  writeFileSync(wavPath, encodeWav(syntheticPlucks([{ midi: 45, onset: 0.7 }, { midi: 65, onset: 1.4 }], 2.5), 48000));
  const found = await systemNamed('single', STANDARD_TUNING)({ id: 'a', wavPath, ref: [] });
  expect(found.map(n => [n.pitch, n.string, n.fret])).toEqual([[45, 5, 0], [65, 1, 1]]);
  expect(found[0]!.onset).toBeCloseTo(0.7, 1);
}, 30_000);

test('an unknown name lists the real ones', () => {
  expect(() => systemNamed('perfekt', STANDARD_TUNING)).toThrow(/perfekt.*perfect, lowest-fret, align, stock, single, json:/);
});
