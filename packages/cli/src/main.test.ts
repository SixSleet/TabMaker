import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeWav, encodeWav, parseTab, STANDARD_TUNING } from '@tabmaker/core';
import { beforeEach, describe, expect, test } from 'vitest';
import { syntheticPlucks } from '../../core/test/synthetic.ts';

const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url));
let dir: string;
let results: string;
let lock: string;

const run = (...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [MAIN, ...args], {
    encoding: 'utf8', env: { ...process.env, TABMAKER_RECORDINGS: dir, TABMAKER_RESULTS: results, TABMAKER_HOLDOUT_LOCK: lock, TABMAKER_CHECKS: join(dir, 'checks') },
  });
  return { status, stdout, stderr };
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tabmaker-cli-'));
  results = join(dir, 'RESULTS.md');
  lock = join(dir, 'lock.json');
  for (const id of ['d01', 'h01']) {
    const count = parseTab(readFileSync(new URL(`../../../evaluation/scripts/${id}.txt`, import.meta.url), 'utf8'), STANDARD_TUNING).length;
    writeFileSync(join(dir, `acoustic-${id}.wav`), encodeWav(new Float32Array(100), 48000));
    writeFileSync(join(dir, `acoustic-${id}.times.json`), JSON.stringify({ reviewed: true, onsets: Array.from({ length: count }, (_, i) => i / 2) }));
  }
});

test('eval prints the scores and logs a row', () => {
  const { status, stdout, stderr } = run('eval', '--set', 'dev', '--guitar', 'acoustic', '--system', 'perfect', '--note', 'harness check');
  expect(stderr).toBe('');
  expect(status).toBe(0);
  expect(stdout).toMatch(/d01.*1\.000/);
  expect(readFileSync(results, 'utf8')).toMatch(/\| dev acoustic \| perfect \| 61 \| 1\.000 \/ 1\.000 \/ 1\.000 .*harness check \|/);
});

test('eval gives the same result however many takes it runs at once', () => {
  for (let i = 5; i <= 9; i++) {
    writeFileSync(join(dir, `acoustic-d0${i}.txt`), 'e|---------|\nB|------1--|\nG|---0-----|\nD|2--------|\nA|---------|\nE|---------|\n');
    writeFileSync(join(dir, `acoustic-d0${i}.wav`), encodeWav(new Float32Array(100), 48000));
    writeFileSync(join(dir, `acoustic-d0${i}.times.json`), JSON.stringify({ reviewed: true, onsets: [i, i + 1, i + 2] }));
  }
  const { stdout, stderr } = run('eval', '--set', 'dev', '--guitar', 'acoustic', '--system', 'lowest-fret', '--note', 'x');
  expect(stderr).toBe('');
  expect([...stdout.matchAll(/^(d0\d)/gm)].map(m => m[1])).toEqual(['d01', 'd05', 'd06', 'd07', 'd08', 'd09']);
  expect(stdout).toMatch(/6 takes, 76 notes/);
});

test('a take that cannot be processed stops the run and is named', () => {
  const { status, stderr } = run('eval', '--set', 'dev', '--guitar', 'acoustic', '--system', 'json:/nowhere', '--note', 'x');
  expect(status).toBe(1);
  expect(stderr).toMatch(/d01/);
  expect(existsSync(results)).toBe(false);
});

test('eval needs a note saying what changed', () => {
  const { status, stderr } = run('eval', '--set', 'dev', '--guitar', 'acoustic', '--system', 'perfect');
  expect(status).toBe(1);
  expect(stderr).toMatch(/--note/);
  expect(existsSync(results)).toBe(false);
});

test('the holdout is guarded, scored once and shows totals only', () => {
  const args = ['eval', '--set', 'holdout', '--guitar', 'acoustic', '--system', 'lowest-fret', '--note', 'final'];
  expect(run(...args).stderr).toMatch(/--milestone/);
  expect(run('lock-holdout', '--guitar', 'acoustic').status).toBe(0);
  const first = run(...args, '--milestone', 'M3');
  expect(first.status).toBe(0);
  expect(first.stdout).not.toMatch(/h01/);
  expect(readFileSync(results, 'utf8')).toMatch(/\| HOLDOUT acoustic M3 \| lowest-fret \| 63 \|/);
  expect(run(...args, '--milestone', 'M3').stderr).toMatch(/already/);
});

test('help is not a failure', () => {
  const { status, stdout } = run('help');
  expect(status).toBe(0);
  expect(stdout).toMatch(/guitarset/);
});

test('mistakes give one clear line, not a stack trace', () => {
  for (const args of [[], ['evil'], ['eval', '--sett', 'dev'], ['eval', '--set', 'dev', '--guitar', 'banjo', '--system', 'perfect', '--note', 'x']]) {
    const { status, stderr } = run(...args);
    expect(status).toBe(1);
    expect(stderr).not.toMatch(/\n\s+at /);
    expect(stderr.length).toBeGreaterThan(10);
  }
});

describe('note times of a recording', () => {
  const timesPath = () => join(dir, 'acoustic-d05.times.json');
  const times = () => JSON.parse(readFileSync(timesPath(), 'utf8'));
  const take = ['--guitar', 'acoustic', '--take', 'd05'];
  const record = (onsets: number[]) => {
    writeFileSync(join(dir, 'acoustic-d05.txt'), 'e|---------|\nB|------1--|\nG|---0-----|\nD|2--------|\nA|---------|\nE|---------|\n');
    writeFileSync(join(dir, 'acoustic-d05.wav'), encodeWav(syntheticPlucks(onsets.map((onset, i) => ({ onset, midi: [52, 55, 60][i]!, length: 0.4 })), 3), 48000));
  };

  test('align proposes them, accept-times confirms them, eval then uses them', () => {
    record([0.5, 1, 1.5]);
    const { status, stdout } = run('align', ...take);
    expect(status).toBe(0);
    expect(stdout).toMatch(/3 of 3 notes/);
    expect(times().reviewed).toBe(false);
    times().onsets.forEach((t: number, i: number) => expect(Math.abs(t - (0.5 + i / 2))).toBeLessThan(0.01));
    const clicks = decodeWav(readFileSync(join(dir, 'checks/acoustic-d05.wav')));
    expect(clicks.samples.length).toBe(3 * 48000);

    const evaluate = ['eval', '--set', 'dev', '--guitar', 'acoustic', '--system', 'perfect', '--note', 'x'];
    expect(run(...evaluate).stderr).toMatch(/d05.*not reviewed/);
    expect(run('accept-times', ...take).status).toBe(0);
    expect(run(...evaluate).stdout).toMatch(/d05.*1\.000/);
  });

  test('a missing note is shown and blocks acceptance', () => {
    record([0.5, 1]);
    expect(run('align', ...take).stdout).toMatch(/2 of 3 notes[^]*note 3 \(string 2, fret 1\) was not found/);
    expect(run('accept-times', ...take).stderr).toMatch(/note 3 has no time/);
    expect(times().reviewed).toBe(false);
  });

  test('times out of order are not accepted', () => {
    record([0.5, 1, 1.5]);
    writeFileSync(timesPath(), JSON.stringify({ reviewed: false, onsets: [0.5, 1.5, 1], problems: [] }));
    expect(run('accept-times', ...take).stderr).toMatch(/note 3 .*before/);
  });

  test('align never overwrites reviewed times', () => {
    record([0.5, 1, 1.5]);
    run('align', ...take);
    run('accept-times', ...take);
    expect(run('align', ...take).stderr).toMatch(/already reviewed/);
    expect(times().reviewed).toBe(true);
  });
});
