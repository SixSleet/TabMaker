import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { formatTab, parseTab } from './tab.ts';
import { STANDARD_TUNING as T } from './tuning.ts';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const at = (string: number, fret: number) => ({ string, fret });

describe('recording scripts', () => {
  const counts = { d01: 61, d02: 60, d03: 64, d04: 86, h01: 63, h02: 60, h03: 64 };
  test.each(Object.entries(counts))('%s has %i notes', (id, n) => {
    expect(parseTab(read(`evaluation/scripts/${id}.txt`), T)).toHaveLength(n);
  });
  test.each(Object.keys(counts))('%s is shown unchanged in recordings.md', id => {
    expect(read('docs/recordings.md')).toContain(read(`evaluation/scripts/${id}.txt`).trimEnd());
  });
  test('formatting what was parsed gives the same text', () => {
    const text = read('evaluation/scripts/d04.txt');
    expect(formatTab(parseTab(text, T), T)).toBe(text);
  });
});

test('reads notes left to right across strings', () => {
  const tab = ['e|--------0-|', 'B|-----1----|', 'G|----------|', 'D|----------|', 'A|-3--------|', 'E|----------|'].join('\n');
  expect(parseTab(tab, T)).toEqual([at(5, 3), at(2, 1), at(1, 0)]);
});

test('accepts titles, blank lines, bar lines, missing labels, uneven line ends and Windows newlines', () => {
  const tab = ['My riff in E - the one with the bend later', '', '|----0-|--3-|', '|------|', '|------|----', '|------|----|', '|-12---|----|   x2', '|------|----|', ''].join('\r\n');
  expect(parseTab(tab, T)).toEqual([at(5, 12), at(1, 0), at(1, 3)]);
});

test('hammer-ons and pull-offs are ordinary notes', () => {
  const tab = ['e|-----------|', 'B|-----------|', 'G|-5h7p5-----|', 'D|-----------|', 'A|-----------|', 'E|-----------|'].join('\n');
  expect(parseTab(tab, T)).toEqual([at(3, 5), at(3, 7), at(3, 5)]);
});

const withG = (g: string) => ['e|--------|', 'B|--------|', `G|${g}|`, 'D|--------|', 'A|--------|', 'E|--------|'].join('\n');

test('frets typed without a dash between them are an error naming the place', () => {
  expect(() => parseTab(withG('--57----'), T)).toThrow(/line 3, column 5.*57/);
});

test.each([['bend', '-7b9----'], ['slide', '-5/7----'], ['slide', '-7\\5----'], ['muted note', '--x-----']])('rejects a %s', (_name, g) => {
  expect(() => parseTab(withG(g), T)).toThrow(/line 3, column \d+.*not supported/);
});

test('two notes at once are rejected for single-note TAB', () => {
  const tab = ['e|-0------|', 'B|-1------|', 'G|--------|', 'D|--------|', 'A|--------|', 'E|--------|'].join('\n');
  expect(() => parseTab(tab, T)).toThrow(/line 1, column 4.*two notes/i);
});

test('a two-digit fret above a one-digit fret still counts as two notes at once', () => {
  const tab = ['e|--------|', 'B|-10-----|', 'G|--9-----|', 'D|--------|', 'A|--------|', 'E|--------|'].join('\n');
  expect(() => parseTab(tab, T)).toThrow(/two notes/i);
});

test('rejects strings written low to high', () => {
  const tab = ['E|-0--|', 'A|----|', 'D|----|', 'G|----|', 'B|----|', 'e|----|'].join('\n');
  expect(() => parseTab(tab, T)).toThrow(/line 1.*high string first/i);
});

test('rejects a block with a missing string line', () => {
  expect(() => parseTab(['e|-0--|', 'B|----|', 'G|----|', 'D|----|', 'A|----|'].join('\n'), T)).toThrow(/line 1.*6 lines.*5/);
});

test('a space inside a TAB line is an error, not a silent cut-off', () => {
  expect(() => parseTab(withG('-5-- 7--'), T)).toThrow(/line 3, column 7.*space/);
});

test('rejects text with no TAB in it', () => {
  expect(() => parseTab('hello', T)).toThrow(/no TAB/);
});

test('Windows line endings are fine', () => {
  const text = formatTab([{ string: 6, fret: 3 }, { string: 1, fret: 12 }], T);
  expect(parseTab(text.replaceAll('\n', '\r\n'), T)).toEqual(parseTab(text, T));
});
