import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Note, pitchOf, STANDARD_TUNING, type Tuning } from '@tabmaker/core';
import { downloadFromZip } from './download.ts';
import type { Item } from './systems.ts';

export const GUITARSET_DIR = fileURLToPath(new URL('../../../data/guitarset', import.meta.url));
const ZENODO = 'https://zenodo.org/api/records/3371780/files';

/** Annotated about 0.3-0.4 s late: https://github.com/marl/GuitarSet/issues/5 */
export const UNUSABLE = ['04_BN3-154-E_comp', '04_Jazz1-200-B_comp'];

export type Part = 'solo' | 'comp';

interface Jams {
  annotations: { namespace: string; annotation_metadata?: { data_source: string }; data: unknown }[];
}

export function parseJams(jams: Jams, tuning: Tuning): Note[] {
  return jams.annotations
    .filter(a => a.namespace === 'note_midi')
    .flatMap(a => {
      const string = tuning.openMidi.length - Number(a.annotation_metadata!.data_source);
      return (a.data as { time: number; value: number }[]).map(({ time, value }) => {
        const pitch = Math.round(value);
        const fret = pitch - pitchOf(tuning, string, 0);
        pitchOf(tuning, string, fret); // throws if this string cannot play it
        return { onset: time, pitch, string, fret };
      });
    })
    .sort((a, b) => a.onset - b.onset);
}

export function loadGuitarSet(part: Part, dir = GUITARSET_DIR): Item[] {
  const files = existsSync(`${dir}/annotation`) ? readdirSync(`${dir}/annotation`).filter(file => file.endsWith('.jams')) : [];
  if (files.length !== 360) throw new Error(`GuitarSet has ${files.length} of 360 annotations; run: npm run tab -- guitarset`);
  return files
    .map(file => file.replace(/\.jams$/, ''))
    .filter(id => id.endsWith(part) && !UNUSABLE.includes(id))
    .sort()
    .map(id => ({
      id,
      group: id.slice(0, 2), // the player, 00 to 05
      wavPath: `${dir}/audio/${id}_mic.wav`,
      ref: parseJams(JSON.parse(readFileSync(`${dir}/annotation/${id}.jams`, 'utf8')) as Jams, STANDARD_TUNING),
    }));
}

export type Split = 'tune' | 'check';

/** Solos with at most 5% double-stops. Every setting is chosen on `tune`; `check` has other players. */
export function loadSingleNoteSolos(split: Split): Item[] {
  return loadGuitarSet('solo').filter(({ group, ref }) => {
    const together = ref.filter((note, i) => Math.min(note.onset - (ref[i - 1]?.onset ?? -1), (ref[i + 1]?.onset ?? Infinity) - note.onset) < 0.05);
    return (group! <= '02') === (split === 'tune') && together.length <= 0.05 * ref.length;
  });
}

export async function downloadGuitarSet(part: Part, log: (line: string) => void): Promise<void> {
  mkdirSync(GUITARSET_DIR, { recursive: true });
  writeFileSync(`${GUITARSET_DIR}/ATTRIBUTION.txt`, 'GuitarSet 1.1.0, CC BY 4.0, https://zenodo.org/records/3371780\nQ. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018.\n');
  const into = (folder: string, wanted: RegExp) => (name: string) => (wanted.test(name) ? `${GUITARSET_DIR}/${folder}/${basename(name)}` : undefined);
  await downloadFromZip(`${ZENODO}/annotation.zip/content`, into('annotation', /\.jams$/), log);
  await downloadFromZip(`${ZENODO}/audio_mono-mic.zip/content`, into('audio', new RegExp(`_${part}_mic\\.wav$`)), log);
}
