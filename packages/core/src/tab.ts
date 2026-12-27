import type { Position, Tuning } from './tuning.ts';

export class TabError extends Error {
  constructor(line: number, column: number | null, problem: string) {
    super(`line ${line}${column === null ? '' : `, column ${column}`}: ${problem}`);
    this.name = 'TabError';
  }
}

interface TabLine {
  /** 1-based line number in the text. */
  number: number;
  label: string | undefined;
  body: string;
  /** 0-based position of `body` in the original line. */
  offset: number;
}

const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS: Record<string, string> = { DB: 'C#', EB: 'D#', GB: 'F#', AB: 'G#', BB: 'A#' };
/** Characters that carry no note: rests, bar lines, repeats, vibrato, hammer-on and pull-off marks. */
const SILENT = /[-|:*~hp]/;

function readLine(text: string, number: number): TabLine | null {
  const match = /^(\s*([A-Ga-g][#b]?)?\s*)([-|:]\S{2,})(.*)$/.exec(text);
  if (!match) return null;
  const [, prefix = '', label, body = '', rest = ''] = match;
  if (/[-|]/.test(rest)) throw new TabError(number, prefix.length + body.length + 1, 'space inside a TAB line');
  return { number, label, body, offset: prefix.length };
}

function blocksOf(text: string, strings: number): TabLine[][] {
  const runs: TabLine[][] = [[]];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = readLine(raw, i + 1);
    if (line) runs.at(-1)!.push(line);
    else if (runs.at(-1)!.length) runs.push([]);
  });
  return runs.filter(run => run.length).flatMap(run => {
    if (run.length % strings) throw new TabError(run[0]!.number, null, `a TAB block needs ${strings} lines, one per string, but this one has ${run.length}`);
    return Array.from({ length: run.length / strings }, (_, i) => run.slice(i * strings, (i + 1) * strings));
  });
}

function checkLabels(block: TabLine[], tuning: Tuning): void {
  if (block.some(line => line.label === undefined)) return;
  const labels = block.map(({ label }) => FLATS[label!.toUpperCase()] ?? label!.toUpperCase());
  const lowToHigh = tuning.openMidi.map(midi => PITCH_CLASSES[midi % 12]!);
  if (labels.join() === lowToHigh.toReversed().join()) return;
  const first = block[0]!.number;
  if (labels.join() === lowToHigh.join()) throw new TabError(first, null, 'strings are upside down; write the high string first');
  throw new TabError(first, null, `strings ${labels.join(' ')} do not match ${tuning.name} tuning (${lowToHigh.toReversed().join(' ')})`);
}

function notesIn(line: TabLine, string: number, tuning: Tuning) {
  const notes: (Position & { start: number; end: number; line: number })[] = [];
  for (const match of line.body.matchAll(/\d+|\D/g)) {
    const [token] = match;
    const start = line.offset + match.index;
    if (/\d/.test(token)) {
      const fret = Number(token);
      if (token.length > 2 || fret > tuning.maxFret) throw new TabError(line.number, start + 1, `there is no fret ${token}; is a dash missing between two notes?`);
      notes.push({ string, fret, start, end: start + token.length, line: line.number });
    } else if (!SILENT.test(token)) {
      throw new TabError(line.number, start + 1, `"${token}" is not supported (no bends, slides or muted notes yet)`);
    }
  }
  return notes;
}

/** Reads single-note ASCII TAB, high string on top. Throws `TabError` naming the place of any problem. */
export function parseTab(text: string, tuning: Tuning): Position[] {
  const blocks = blocksOf(text, tuning.openMidi.length);
  if (!blocks.length) throw new TabError(1, null, 'there is no TAB in this text');
  return blocks.flatMap(block => {
    checkLabels(block, tuning);
    const notes = block.flatMap((line, i) => notesIn(line, i + 1, tuning)).sort((a, b) => a.start - b.start || a.string - b.string);
    notes.forEach((note, i) => {
      const next = notes[i + 1];
      if (next && next.start < note.end) throw new TabError(note.line, note.start + 1, 'two notes at once; only single-note TAB is supported');
    });
    return notes.map(({ string, fret }) => ({ string, fret }));
  });
}

/** Writes positions as ASCII TAB, high string on top. */
export function formatTab(positions: readonly Position[], tuning: Tuning, perLine = 16): string {
  const names = tuning.openMidi.map(midi => PITCH_CLASSES[midi % 12]!).toReversed();
  names[0] = names[0]!.toLowerCase();
  const blocks: string[] = [];
  for (let i = 0; i < positions.length; i += perLine) {
    const chunk = positions.slice(i, i + perLine);
    blocks.push(names.map((name, s) => `${name}|${chunk.map(p => (p.string === s + 1 ? String(p.fret) : '').padEnd(3, '-')).join('')}|\n`).join(''));
  }
  return blocks.join('\n');
}
