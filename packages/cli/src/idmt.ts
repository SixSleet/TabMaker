import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Note, pitchOf, STANDARD_TUNING, type Tuning } from '@tabmaker/core';
import { downloadFromZip } from './download.ts';
import type { Item } from './systems.ts';

/**
 * IDMT-SMT-Guitar, CC BY-NC-ND 4.0. Only for measuring: nothing in the app may be fitted on it.
 * Guitars: AR Aristides 010, FS Fender Stratocaster, LP Gibson Les Paul.
 */
export const IDMT_DIR = fileURLToPath(new URL('../../../data/idmt', import.meta.url));
const ARCHIVE = 'https://zenodo.org/api/records/7544110/files/IDMT-SMT-GUITAR_V2.zip/content';

export interface IdmtNote extends Note {
  /** Picked or fingered normally: no bend, slide, vibrato, harmonic, dead note or palm mute. */
  plain: boolean;
}

export function parseIdmt(xml: string, tuning: Tuning): IdmtNote[] {
  return [...xml.matchAll(/<event>(.*?)<\/event>/gs)].map(([, event]) => {
    const field = (name: string) => event!.match(new RegExp(`<${name}>(.*?)</${name}>`))![1]!;
    const string = tuning.openMidi.length + 1 - Number(field('stringNumber'));
    const fret = Number(field('fretNumber'));
    const pitch = Number(field('pitch'));
    const plain = field('expressionStyle') === 'NO' && field('excitationStyle') !== 'MU';
    const expected = pitchOf(tuning, string, fret);
    if (plain && expected !== pitch) throw new Error(`string ${string}, fret ${fret} is pitch ${expected}, but the label says ${pitch}`);
    return { onset: Number(field('onsetSec')), pitch, string, fret, plain };
  }).sort((a, b) => a.onset - b.onset);
}

/** The licks that are one note at a time and played normally, on three electric guitars. */
export function loadIdmtLicks(): Item[] {
  const folder = `${IDMT_DIR}/dataset2/annotation`;
  const files = existsSync(folder) ? readdirSync(folder).filter(file => file.endsWith('.xml')).sort() : [];
  if (files.length !== 261) throw new Error(`IDMT has ${files.length} of 261 annotations; run: npm run tab -- idmt`);
  return files.filter(file => file.includes('_Lick')).flatMap(file => {
    const id = file.replace('.xml', '');
    const notes = parseIdmt(readFileSync(`${folder}/${file}`, 'utf8'), STANDARD_TUNING);
    const single = notes.every((n, i) => !i || n.onset - notes[i - 1]!.onset > 0.05);
    if (!single || !notes.every(n => n.plain)) return [];
    return [{ id, group: id.slice(0, 2), wavPath: `${IDMT_DIR}/dataset2/audio/${id}.wav`, ref: notes.map(({ plain: _, ...note }) => note) }];
  });
}

export async function downloadIdmt(log: (line: string) => void): Promise<void> {
  mkdirSync(IDMT_DIR, { recursive: true });
  writeFileSync(`${IDMT_DIR}/ATTRIBUTION.txt`, 'IDMT-SMT-Guitar, CC BY-NC-ND 4.0, https://zenodo.org/records/7544110\nC. Kehling, J. Abeßer, C. Dittmar, G. Schuller, "Automatic Tablature Transcription of Electric Guitar Recordings by Estimation of Score- and Instrument-Related Parameters", DAFx 2014.\n');
  await downloadFromZip(ARCHIVE, name => name.match(/dataset2\/.*\.(wav|xml)$/) ? `${IDMT_DIR}/${name.slice(name.indexOf('dataset2'))}` : undefined, log);
}
