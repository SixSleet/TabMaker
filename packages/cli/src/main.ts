import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { scoreNotes, STANDARD_TUNING, total } from '@tabmaker/core';
import { downloadGuitarSet, loadGuitarSet } from './guitarset.ts';
import { checkHoldout, type Guitar, HOLDOUT_LOCK, holdoutLabel, loadTakes, lockHoldout, RECORDINGS_DIR } from './recordings.ts';
import { appendResult, describeScore } from './results.ts';
import { type Item, systemNamed } from './systems.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RESULTS = process.env['TABMAKER_RESULTS'] ?? `${REPO}RESULTS.md`;

const HELP = `Usage: npm run tab -- <command>

  guitarset                      download the GuitarSet solo tracks (about 350 MB)
  eval --set guitarset|dev|holdout --system NAME --note "what changed"
       [--guitar acoustic|x6]    needed for dev and holdout
       [--milestone M3]          needed for holdout
  lock-holdout --guitar NAME     fingerprint the held-out takes`;

const OPTIONS = {
  set: { type: 'string' },
  guitar: { type: 'string' },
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
  if (set === 'dev') return { label: `dev ${guitarOf(values)}`, items: loadTakes(RECORDINGS_DIR, guitarOf(values), 'dev'), secret: false };
  if (set !== 'holdout') throw new Error(`--set must be guitarset, dev or holdout, not "${set}"`);
  const guitar = guitarOf(values);
  const results = existsSync(RESULTS) ? readFileSync(RESULTS, 'utf8') : '';
  checkHoldout({ dir: RECORDINGS_DIR, lock: HOLDOUT_LOCK, guitar, milestone: values.milestone, results });
  return { label: holdoutLabel(guitar, values.milestone!), items: loadTakes(RECORDINGS_DIR, guitar, 'holdout'), secret: true };
}

async function evaluate(values: Values): Promise<void> {
  const name = need(values, 'system');
  const note = need(values, 'note');
  const system = systemNamed(name, STANDARD_TUNING);
  const { label, items, secret } = itemsFor(values);
  const scores = [];
  for (const item of items) {
    const score = scoreNotes(item.ref, await system(item));
    scores.push(score);
    if (secret) continue; // per-take holdout scores would invite tuning on them
    const d = describeScore(score);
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

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === 'help') throw new Error(HELP);
  const { values } = parseArgs({ args: rest, options: OPTIONS });
  if (command === 'guitarset') return downloadGuitarSet('solo', console.log);
  if (command === 'eval') return evaluate(values);
  if (command === 'lock-holdout') return lockHoldout(RECORDINGS_DIR, HOLDOUT_LOCK, guitarOf(values));
  throw new Error(`There is no command "${command}"\n\n${HELP}`);
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
