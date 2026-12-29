import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STANDARD_TUNING } from '@tabmaker/core';
import { describe, expect, test } from 'vitest';
import { GUITARSET_DIR, loadGuitarSet, loadSingleNoteSolos, parseJams, UNUSABLE } from './guitarset.ts';

const string = (source: string, data: { time: number; value: number }[]) => ({
  namespace: 'note_midi', annotation_metadata: { data_source: source }, data: data.map(d => ({ ...d, duration: 0.1 })),
});

test('string 0 in GuitarSet is low E, and notes come out in time order', () => {
  const jams = { annotations: [string('0', [{ time: 1, value: 43.1 }]), string('5', [{ time: 0.5, value: 63.98 }]), { namespace: 'beat_position', data: [] }] };
  expect(parseJams(jams, STANDARD_TUNING)).toEqual([
    { onset: 0.5, pitch: 64, string: 1, fret: 0 },
    { onset: 1, pitch: 43, string: 6, fret: 3 },
  ]);
});

test('a note its string cannot play is an error', () => {
  expect(() => parseJams({ annotations: [string('5', [{ time: 0, value: 50 }])] }, STANDARD_TUNING)).toThrow(/fret -14/);
});

test('the two tracks with known wrong times are listed, and both are chord tracks', () => {
  expect(UNUSABLE).toEqual(['04_BN3-154-E_comp', '04_Jazz1-200-B_comp']);
});

test('a half-finished download is an error, not a smaller benchmark', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tabmaker-gs-'));
  expect(() => loadGuitarSet('solo', dir)).toThrow(/guitarset/);
  mkdirSync(join(dir, 'annotation'));
  writeFileSync(join(dir, 'annotation/00_A_solo.jams'), '{"annotations":[]}');
  expect(() => loadGuitarSet('solo', dir)).toThrow(/1 of 360/);
});

const folder = `${GUITARSET_DIR}/annotation`;
describe.skipIf(!existsSync(folder) || readdirSync(folder).length < 360)('real data', () => {
  test('all annotations load; the unusable ones are left out', () => {
    expect(loadGuitarSet('solo')).toHaveLength(180);
    expect(loadGuitarSet('comp')).toHaveLength(178);
    expect(loadGuitarSet('solo').reduce((sum, item) => sum + item.ref.length, 0)).toBe(16861);
  });
  test('tuning and checking use different players and only (nearly) single-note solos', () => {
    const [tune, check] = [loadSingleNoteSolos('tune'), loadSingleNoteSolos('check')];
    expect([tune.length, check.length]).toEqual([42, 60]);
    expect([tune, check].map(set => [...new Set(set.map(i => i.group))])).toEqual([['00', '01', '02'], ['03', '04', '05']]);
    expect([tune, check].map(set => set.reduce((sum, i) => sum + i.ref.length, 0))).toEqual([4035, 4702]);
  });
});
