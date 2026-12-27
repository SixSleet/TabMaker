import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STANDARD_TUNING } from '@tabmaker/core';
import { expect, test } from 'vitest';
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

test('an unknown name lists the real ones', () => {
  expect(() => systemNamed('perfekt', STANDARD_TUNING)).toThrow(/perfekt.*perfect, lowest-fret, json:/);
});
