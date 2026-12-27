import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Note, parseTab, pitchOf, type Position, STANDARD_TUNING } from '@tabmaker/core';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
/** Recordings stay out of this public repo. */
export const RECORDINGS_DIR = process.env['TABMAKER_RECORDINGS'] ?? join(REPO, '../tabmaker-recordings');
/** Fingerprints only, no audio, so it can live here where changes to it are visible. */
export const HOLDOUT_LOCK = process.env['TABMAKER_HOLDOUT_LOCK'] ?? join(REPO, 'evaluation/holdout.lock.json');

export type Guitar = 'acoustic' | 'x6';
export type TakeSet = 'dev' | 'holdout' | 'cal' | 'test';

export interface Times {
  /** True once a person or Claude has checked every onset against the audio. */
  reviewed: boolean;
  /** Null, in a proposal, for a note that was not found. */
  onsets: (number | null)[];
}

export interface Take {
  id: string;
  wavPath: string;
  ref: Note[];
}

export function setOf(take: string): TakeSet {
  if (/^d\d\d$/.test(take)) return 'dev';
  if (/^h\d\d$/.test(take)) return 'holdout';
  if (/^(cal-[ab]-s\d|pairs-[ab])$/.test(take)) return 'cal';
  if (/^t\d\d$/.test(take)) return 'test';
  throw new Error(`"${take}" is not a take name from docs/recordings.md`);
}

function takesIn(dir: string, guitar: Guitar, set: TakeSet): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(file => file.startsWith(`${guitar}-`) && file.endsWith('.wav'))
    .map(file => file.slice(guitar.length + 1, -4))
    .filter(take => setOf(take) === set)
    .sort();
}

/** The owner's own TAB if there is one, otherwise the script from this repo. */
function tabPath(dir: string, guitar: Guitar, take: string): string {
  const own = join(dir, `${guitar}-${take}.txt`);
  const script = join(REPO, `evaluation/scripts/${take}.txt`);
  if (existsSync(own)) return own;
  if (existsSync(script)) return script;
  throw new Error(`${guitar}-${take} has no TAB; add ${guitar}-${take}.txt`);
}

export function readTab(dir: string, guitar: Guitar, take: string): Position[] {
  const path = tabPath(dir, guitar, take);
  try {
    return parseTab(readFileSync(path, 'utf8'), STANDARD_TUNING);
  } catch (error) {
    throw new Error(`${path}, ${(error as Error).message}`);
  }
}

export function loadTakes(dir: string, guitar: Guitar, set: TakeSet): Take[] {
  const takes = takesIn(dir, guitar, set);
  if (!takes.length) throw new Error(`There are no ${guitar} ${set} recordings in ${dir}`);
  return takes.map(id => {
    const positions = readTab(dir, guitar, id);
    const timesPath = join(dir, `${guitar}-${id}.times.json`);
    if (!existsSync(timesPath)) throw new Error(`${guitar}-${id} has no note times yet; run: npm run tab -- align --guitar ${guitar} --take ${id}`);
    const times = JSON.parse(readFileSync(timesPath, 'utf8')) as Times;
    if (!times.reviewed || times.onsets.includes(null)) throw new Error(`${guitar}-${id}: its note times are not reviewed yet`);
    if (times.onsets.length !== positions.length) throw new Error(`${guitar}-${id}: the TAB has ${positions.length} notes but there are ${times.onsets.length} times`);
    return {
      id,
      wavPath: join(dir, `${guitar}-${id}.wav`),
      ref: positions.map((p, i) => ({ onset: times.onsets[i]!, pitch: pitchOf(STANDARD_TUNING, p.string, p.fret), ...p })),
    };
  });
}

type Fingerprints = Record<string, string>;

function fingerprint(dir: string, guitar: Guitar): Fingerprints {
  const hash = (path: string) => (existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : 'missing');
  return Object.fromEntries(takesIn(dir, guitar, 'holdout').flatMap(take => {
    const name = `${guitar}-${take}`;
    return [[`${name} audio`, hash(join(dir, `${name}.wav`))], [`${name} TAB`, hash(tabPath(dir, guitar, take))], [`${name} times`, hash(join(dir, `${name}.times.json`))]];
  }));
}

const readLock = (lock: string) => (existsSync(lock) ? JSON.parse(readFileSync(lock, 'utf8')) as Partial<Record<Guitar, Fingerprints>> : {});

/** Records what the held-out files are, once. From then on any change to them is detected. */
export function lockHoldout(dir: string, lock: string, guitar: Guitar): void {
  const all = readLock(lock);
  if (all[guitar]) throw new Error(`The ${guitar} holdout is already locked`);
  loadTakes(dir, guitar, 'holdout'); // every take must be complete and reviewed
  writeFileSync(lock, `${JSON.stringify({ ...all, [guitar]: fingerprint(dir, guitar) }, null, 2)}\n`);
}

export const holdoutLabel = (guitar: Guitar, milestone: string) => `HOLDOUT ${guitar} ${milestone}`;

/** Throws unless this holdout run is allowed: named milestone, not run before, files untouched. */
export function checkHoldout({ dir, lock, guitar, milestone, results }: { dir: string; lock: string; guitar: Guitar; milestone: string | undefined; results: string }): void {
  if (!milestone || !/^M\d$/.test(milestone)) throw new Error('The holdout runs once per milestone; say which with --milestone M3');
  if (results.includes(`| ${holdoutLabel(guitar, milestone)} |`)) throw new Error(`The ${guitar} holdout was already scored for ${milestone}`);
  const expected = readLock(lock)[guitar];
  if (!expected) throw new Error(`Lock the ${guitar} holdout first: npm run tab -- lock-holdout --guitar ${guitar}`);
  const actual = fingerprint(dir, guitar);
  const changed = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].filter(key => expected[key] !== actual[key]);
  if (changed.length) throw new Error(`The holdout has changed since it was locked: ${changed.join(', ')} changed`);
}
