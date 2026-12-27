import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeWav } from '@tabmaker/core';
import { beforeEach, describe, expect, test } from 'vitest';
import { checkHoldout, loadTakes, lockHoldout, setOf } from './recordings.ts';

let dir: string;
let lock: string;
const positions = [{ string: 3, fret: 5 }, { string: 3, fret: 7 }];
const TAB = 'e|------|\nB|------|\nG|5--7--|\nD|------|\nA|------|\nE|------|\n';

function take(name: string, { reviewed = true, tab = TAB, seconds = 1 } = {}) {
  writeFileSync(join(dir, `${name}.wav`), encodeWav(new Float32Array(480 * seconds), 48000));
  writeFileSync(join(dir, `${name}.txt`), tab);
  writeFileSync(join(dir, `${name}.times.json`), JSON.stringify({ reviewed, onsets: [0.1, 0.6] }));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tabmaker-rec-'));
  lock = join(dir, 'holdout.lock.json');
});

test('the take name says which set it belongs to', () => {
  expect(['d01', 'h06', 'cal-a-s6', 'pairs-a', 't00'].map(setOf)).toEqual(['dev', 'holdout', 'cal', 'cal', 'test']);
  expect(() => setOf('x99')).toThrow(/x99/);
});

test('loads the takes of one guitar and one set, with TAB and times joined', () => {
  take('acoustic-d05');
  take('x6-d05');
  take('acoustic-h04');
  const takes = loadTakes(dir, 'acoustic', 'dev');
  expect(takes.map(t => t.id)).toEqual(['d05']);
  expect(takes[0]!.ref).toEqual([{ onset: 0.1, pitch: 60, ...positions[0] }, { onset: 0.6, pitch: 62, ...positions[1] }]);
});

test('scripted takes need no TAB file', () => {
  writeFileSync(join(dir, 'acoustic-d01.wav'), encodeWav(new Float32Array(480), 48000));
  writeFileSync(join(dir, 'acoustic-d01.times.json'), JSON.stringify({ reviewed: true, onsets: Array.from({ length: 61 }, (_, i) => i) }));
  expect(loadTakes(dir, 'acoustic', 'dev')[0]!.ref).toHaveLength(61);
});

describe('refuses to score takes whose reference cannot be trusted', () => {
  test('times not reviewed', () => {
    take('acoustic-d05', { reviewed: false });
    expect(() => loadTakes(dir, 'acoustic', 'dev')).toThrow(/d05.*not reviewed/);
  });
  test('no times yet', () => {
    writeFileSync(join(dir, 'acoustic-d01.wav'), encodeWav(new Float32Array(480), 48000));
    expect(() => loadTakes(dir, 'acoustic', 'dev')).toThrow(/d01.*align/);
  });
  test('TAB and times disagree on the number of notes', () => {
    take('acoustic-d05', { tab: TAB.replace('5--7--', '5--7-9') });
    expect(() => loadTakes(dir, 'acoustic', 'dev')).toThrow(/d05.*3 notes.*2 times/);
  });
  test('nothing recorded', () => expect(() => loadTakes(dir, 'x6', 'dev')).toThrow(/no x6 dev recordings/));
});

describe('holdout', () => {
  beforeEach(() => { take('acoustic-h04'); take('acoustic-h05'); });
  const check = (milestone: string | undefined, results = '') => () => checkHoldout({ dir, lock, guitar: 'acoustic', milestone, results });

  test('needs a milestone', () => {
    lockHoldout(dir, lock, 'acoustic');
    expect(check(undefined)).toThrow(/--milestone/);
    expect(check('M3')).not.toThrow();
  });
  test('runs once per guitar and milestone', () => {
    lockHoldout(dir, lock, 'acoustic');
    const done = '| 2026-12-27 | abc | HOLDOUT acoustic M3 | x |';
    expect(check('M3', done)).toThrow(/already/);
    expect(check('M4', done)).not.toThrow();
    expect(check('M3', done.replace('acoustic', 'x6'))).not.toThrow();
  });
  test('must be locked first', () => expect(check('M3')).toThrow(/lock/));
  test.each(['wav', 'txt', 'times.json'])('a changed .%s is noticed', extension => {
    lockHoldout(dir, lock, 'acoustic');
    writeFileSync(join(dir, `acoustic-h04.${extension}`), 'changed');
    expect(check('M3')).toThrow(/acoustic-h04.*changed/);
  });
  test('an added take is noticed', () => {
    lockHoldout(dir, lock, 'acoustic');
    copyFileSync(join(dir, 'acoustic-h04.wav'), join(dir, 'acoustic-h06.wav'));
    expect(check('M3')).toThrow(/acoustic-h06/);
  });
  test('cannot be re-locked over changed files', () => {
    lockHoldout(dir, lock, 'acoustic');
    writeFileSync(join(dir, 'acoustic-h04.txt'), 'changed');
    expect(() => lockHoldout(dir, lock, 'acoustic')).toThrow(/already locked/);
  });
  test('each guitar is locked on its own', () => {
    lockHoldout(dir, lock, 'acoustic');
    take('x6-h04');
    lockHoldout(dir, lock, 'x6');
    expect(check('M3')).not.toThrow();
  });
});
