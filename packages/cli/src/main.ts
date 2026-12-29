import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodeWav, encodeWav, scoreNotes, STANDARD_TUNING, total } from '@tabmaker/core';
import { proposeTimes } from './align.ts';
import { downloadGuitarSet, loadGuitarSet, loadSingleNoteSolos } from './guitarset.ts';
import { downloadIdmt, loadIdmtLicks } from './idmt.ts';
import { runAll } from './pool.ts';
import { checkHoldout, type Guitar, HOLDOUT_LOCK, holdoutLabel, loadTakes, lockHoldout, readTab, RECORDINGS_DIR, type Times } from './recordings.ts';
import { appendResult, describeScore } from './results.ts';
import { type Item, systemNamed } from './systems.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RESULTS = process.env['TABMAKER_RESULTS'] ?? `${REPO}RESULTS.md`;
/** Copies of takes with a click on every proposed time, for reviewing by ear. Git-ignored. */
const CHECKS = process.env['TABMAKER_CHECKS'] ?? `${REPO}data/checks`;

const HELP = `Usage: npm run tab -- <command>

  guitarset                      download the GuitarSet solo tracks (about 350 MB)
  idmt                           download the electric guitar licks (about 390 MB)
  eval --set SET --system NAME --note "what changed"
       tune                      GuitarSet single-note solos, players 00-02: choose settings here
       check, idmt               players 03-05, and electric guitars: never choose settings here
       guitarset                 all GuitarSet solos, double-stops included
       dev, holdout              own takes; needs --guitar acoustic|x6, and for holdout --milestone M3
  align --guitar NAME --take d01
                                 propose when each TAB note was played, and write a copy with clicks
  accept-times --guitar NAME --take d01
                                 confirm the times after checking them
  lock-holdout --guitar NAME     fingerprint the held-out takes`;

const OPTIONS = {
  set: { type: 'string' },
  guitar: { type: 'string' },
  take: { type: 'string' },
  system: { type: 'string' },
  note: { type: 'string' },
  milestone: { type: 'string' },
} as const;

type Values = Partial<Record<keyof typeof OPTIONS, string>>;

function need(values: Values, name: keyof typeof OPTIONS): string {
  const value = values[name];
  if (!value) throw new Error(`Add --${name}`);
  return value;
}

function guitarOf(values: Values): Guitar {
  const guitar = need(values, 'guitar');
  if (guitar !== 'acoustic' && guitar !== 'x6') throw new Error(`--guitar must be acoustic or x6, not "${guitar}"`);
  return guitar;
}

/** The commit being scored; "+" means there were uncommitted changes. */
function commitId(): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
  return git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', '.', ':!RESULTS.md') ? '+' : '');
}

function itemsFor(values: Values): { label: string; items: Item[]; secret: boolean } {
  const set = need(values, 'set');
  if (set === 'guitarset') return { label: 'GuitarSet solo', items: loadGuitarSet('solo'), secret: false };
  if (set === 'tune' || set === 'check') return { label: `GuitarSet ${set}`, items: loadSingleNoteSolos(set), secret: false };
  if (set === 'idmt') return { label: 'IDMT licks', items: loadIdmtLicks(), secret: false };
  if (set === 'dev') return { label: `dev ${guitarOf(values)}`, items: loadTakes(RECORDINGS_DIR, guitarOf(values), 'dev'), secret: false };
  if (set !== 'holdout') throw new Error(`--set must be tune, check, idmt, guitarset, dev or holdout, not "${set}"`);
  const guitar = guitarOf(values);
  const results = existsSync(RESULTS) ? readFileSync(RESULTS, 'utf8') : '';
  checkHoldout({ dir: RECORDINGS_DIR, lock: HOLDOUT_LOCK, guitar, milestone: values.milestone, results });
  return { label: holdoutLabel(guitar, values.milestone!), items: loadTakes(RECORDINGS_DIR, guitar, 'holdout'), secret: true };
}

async function evaluate(values: Values): Promise<void> {
  const name = need(values, 'system');
  const note = need(values, 'note');
  systemNamed(name, STANDARD_TUNING); // a wrong name should fail before the work starts
  const { label, items, secret } = itemsFor(values);
  const estimates = await runAll(name, items);
  const scores = items.map((item, i) => scoreNotes(item.ref, estimates[i]!));
  for (const [i, item] of items.entries()) {
    if (secret) break; // per-take holdout scores would invite tuning on them
    const d = describeScore(scores[i]!);
    console.log(`${item.id.padEnd(26)} ${String(d.notes).padStart(4)} notes   pitch ${d.pitch}   string+fret ${d.tab}`);
  }
  const score = total(scores);
  const d = describeScore(score);
  console.log(`\n${label}, ${name}: ${items.length} takes, ${d.notes} notes (precision / recall / F1)
  onset        ${d.onset}
  pitch        ${d.pitch}
  string+fret  ${d.tab}   F1 95% range ${d.range}
  right string ${d.stringAccuracy} of the notes with correct pitch`);
  appendResult(RESULTS, { date: new Date().toISOString().slice(0, 10), commit: commitId(), set: label, system: name, score, note });
}

const timesPathOf = (guitar: Guitar, take: string) => join(RECORDINGS_DIR, `${guitar}-${take}.times.json`);
const readTimes = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Times;

function align(values: Values): void {
  const guitar = guitarOf(values);
  const take = need(values, 'take');
  const path = timesPathOf(guitar, take);
  if (existsSync(path) && readTimes(path).reviewed) throw new Error(`The times of ${guitar}-${take} are already reviewed; delete ${path} to start over`);
  const { samples, sampleRate } = decodeWav(readFileSync(join(RECORDINGS_DIR, `${guitar}-${take}.wav`)));
  const { onsets, problems } = proposeTimes(samples, sampleRate, readTab(RECORDINGS_DIR, guitar, take), STANDARD_TUNING);
  writeFileSync(path, `${JSON.stringify({ reviewed: false, onsets, problems }, null, 2)}\n`);

  const clicks = samples.map(v => v / 2);
  for (const onset of onsets) {
    if (onset === null) continue;
    const start = Math.round(onset * sampleRate);
    for (let i = 0; i < sampleRate * 0.01 && start + i < clicks.length; i++) clicks[start + i]! += 0.4 * Math.sin((2 * Math.PI * 3000 * i) / sampleRate);
  }
  mkdirSync(CHECKS, { recursive: true });
  writeFileSync(join(CHECKS, `${guitar}-${take}.wav`), encodeWav(clicks, sampleRate));
  console.log([`${onsets.filter(t => t !== null).length} of ${onsets.length} notes found`, ...problems, `Listen to ${join(CHECKS, `${guitar}-${take}.wav`)}, then run accept-times`].join('\n'));
}

function acceptTimes(values: Values): void {
  const guitar = guitarOf(values);
  const take = need(values, 'take');
  const path = timesPathOf(guitar, take);
  if (!existsSync(path)) throw new Error(`${guitar}-${take} has no note times yet; run align first`);
  const times = readTimes(path);
  times.onsets.forEach((time, i) => {
    if (typeof time !== 'number') throw new Error(`In ${path}, note ${i + 1} has no time; fill it in, or correct the TAB and align again`);
    if (i && time <= times.onsets[i - 1]!) throw new Error(`In ${path}, note ${i + 1} comes before note ${i}`);
  });
  writeFileSync(path, `${JSON.stringify({ ...times, reviewed: true }, null, 2)}\n`);
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'help') return console.log(HELP);
  if (!command) throw new Error(HELP);
  const { values } = parseArgs({ args: rest, options: OPTIONS });
  if (command === 'guitarset') return downloadGuitarSet('solo', console.log);
  if (command === 'idmt') return downloadIdmt(console.log);
  if (command === 'eval') return evaluate(values);
  if (command === 'align') return align(values);
  if (command === 'accept-times') return acceptTimes(values);
  if (command === 'lock-holdout') return lockHoldout(RECORDINGS_DIR, HOLDOUT_LOCK, guitarOf(values));
  throw new Error(`There is no command "${command}"\n\n${HELP}`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
