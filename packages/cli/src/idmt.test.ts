import { existsSync } from 'node:fs';
import { STANDARD_TUNING as T, pitchOf } from '@tabmaker/core';
import { beforeAll, describe, expect, test } from 'vitest';
import { IDMT_DIR, loadIdmtLicks, parseIdmt } from './idmt.ts';
import type { Item } from './systems.ts';

const event = (onset: string, pitch: number, string: number, fret: number, style = 'PK', expression = 'NO') =>
  `<event><onsetSec>${onset}</onsetSec><pitch>${pitch}</pitch><offsetSec>9</offsetSec><excitationStyle>${style}</excitationStyle><expressionStyle>${expression}</expressionStyle><fretNumber>${fret}</fretNumber><stringNumber>${string}</stringNumber></event>`;
const file = (...events: string[]) => `<instrumentRecording><transcription>${events.join('\n')}</transcription></instrumentRecording>`;

test('string 1 in IDMT is low E, and notes come out in time order', () => {
  expect(parseIdmt(file(event('1.5', 64, 6, 0), event('0.25', 47, 2, 2)), T)).toEqual([
    { onset: 0.25, pitch: 47, string: 5, fret: 2, plain: true },
    { onset: 1.5, pitch: 64, string: 1, fret: 0, plain: true },
  ]);
});

test('bends, slides, dead notes and palm mutes are marked, because M1 leaves them out', () => {
  const plain = (...e: string[]) => parseIdmt(file(...e), T).map(n => n.plain);
  expect(plain(event('0', 47, 2, 2, 'FS'), event('1', 47, 2, 2, 'MU'), event('2', 47, 2, 2, 'PK', 'BE'))).toEqual([true, false, false]);
});

test('a label whose pitch contradicts its string and fret is an error', () => {
  expect(() => parseIdmt(file(event('0', 50, 2, 2)), T)).toThrow(/string 5, fret 2.*47.*50/);
});

describe.skipIf(!existsSync(`${IDMT_DIR}/dataset2/annotation/LP_Lick6_KN.xml`))('real data', () => {
  let licks: Item[];
  beforeAll(() => { licks = loadIdmtLicks(); }); // the group's body also runs when it is skipped
  test('three guitars with the same licks', () => {
    const count = (guitar: string) => licks.filter(l => l.group === guitar).length;
    expect([count('AR'), count('FS'), count('LP')]).toEqual([count('AR'), count('AR'), count('AR')]);
    expect(count('AR')).toBeGreaterThan(10);
  });
  test('only single notes, played normally', () => {
    for (const { id, ref } of licks) {
      expect(id).not.toMatch(/_M/);
      ref.slice(1).forEach((n, i) => expect(n.onset - ref[i]!.onset).toBeGreaterThan(0.05));
      for (const n of ref) expect(pitchOf(T, n.string, n.fret)).toBe(n.pitch);
    }
  });
});
