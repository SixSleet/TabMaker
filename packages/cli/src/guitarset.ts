import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Note, pitchOf, STANDARD_TUNING, type Tuning } from '@tabmaker/core';
import { type ByteSource, readZipEntry, readZipIndex } from './zip.ts';

export const GUITARSET_DIR = fileURLToPath(new URL('../../../data/guitarset', import.meta.url));
const ZENODO = 'https://zenodo.org/api/records/3371780/files';

/** Annotated about 0.3-0.4 s late: https://github.com/marl/GuitarSet/issues/5 */
export const UNUSABLE = ['04_BN3-154-E_comp', '04_Jazz1-200-B_comp'];

export type Part = 'solo' | 'comp';

export interface GuitarSetItem {
  id: string;
  /** GuitarSet has six players, 00 to 05. */
  player: string;
  wavPath: string;
  ref: Note[];
}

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

export function loadGuitarSet(part: Part, dir = GUITARSET_DIR): GuitarSetItem[] {
  const files = existsSync(`${dir}/annotation`) ? readdirSync(`${dir}/annotation`).filter(file => file.endsWith('.jams')) : [];
  if (files.length !== 360) throw new Error(`GuitarSet has ${files.length} of 360 annotations; run: npm run tab -- guitarset`);
  return files
    .map(file => file.replace(/\.jams$/, ''))
    .filter(id => id.endsWith(part) && !UNUSABLE.includes(id))
    .sort()
    .map(id => ({
      id,
      player: id.slice(0, 2),
      wavPath: `${dir}/audio/${id}_mic.wav`,
      ref: parseJams(JSON.parse(readFileSync(`${dir}/annotation/${id}.jams`, 'utf8')) as Jams, STANDARD_TUNING),
    }));
}

async function retry<T>(work: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await work();
    } catch (error) {
      if (i === attempts) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** i));
    }
  }
}

// Zenodo refuses Node's default client name, "node", so say which tool this is.
const CLIENT = { 'User-Agent': 'tabmaker-guitarset-downloader' };

async function wholeFile(url: string): Promise<ByteSource> {
  const bytes = await retry(async () => {
    const response = await fetch(url, { headers: CLIENT });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  });
  return { size: bytes.length, read: async (start, length) => bytes.subarray(start, start + length) };
}

/** Reads parts of a remote file, so that 180 tracks don't cost the whole 657 MB archive. */
async function partsOfFile(url: string): Promise<ByteSource> {
  const range = (from: number, to: number) => retry(async () => {
    const response = await fetch(url, { headers: { ...CLIENT, Range: `bytes=${from}-${to}` } });
    if (response.status !== 206) throw new Error(`${url} answered ${response.status}`);
    return { bytes: new Uint8Array(await response.arrayBuffer()), total: Number(response.headers.get('content-range')?.split('/')[1]) };
  });
  const { total } = await range(0, 0);
  return { size: total, read: async (start, length) => (await range(start, start + length - 1)).bytes };
}

async function fetchEntries(archive: string, open: (url: string) => Promise<ByteSource>, folder: string, wanted: RegExp, log: (line: string) => void): Promise<void> {
  mkdirSync(folder, { recursive: true });
  const source = await open(`${ZENODO}/${archive}/content`);
  const nameOf = (path: string) => path.split('/').at(-1)!;
  const all = (await readZipIndex(source)).filter(e => !e.name.startsWith('__MACOSX') && wanted.test(nameOf(e.name)));
  const missing = all.filter(e => !existsSync(`${folder}/${nameOf(e.name)}`));
  log(`${archive}: ${all.length} files, ${missing.length} to download`);
  const queue = [...missing];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const path = `${folder}/${nameOf(entry.name)}`;
      writeFileSync(`${path}.part`, await readZipEntry(source, entry));
      renameSync(`${path}.part`, path); // a half-written file never looks finished
    }
  }));
}

export async function downloadGuitarSet(part: Part, log: (line: string) => void): Promise<void> {
  mkdirSync(GUITARSET_DIR, { recursive: true });
  writeFileSync(`${GUITARSET_DIR}/ATTRIBUTION.txt`, 'GuitarSet 1.1.0, CC BY 4.0, https://zenodo.org/records/3371780\nQ. Xi, R. Bittner, J. Pauwels, X. Ye, J. P. Bello, "GuitarSet: A Dataset for Guitar Transcription", ISMIR 2018.\n');
  await fetchEntries('annotation.zip', wholeFile, `${GUITARSET_DIR}/annotation`, /\.jams$/, log);
  await fetchEntries('audio_mono-mic.zip', partsOfFile, `${GUITARSET_DIR}/audio`, new RegExp(`_${part}_mic\\.wav$`), log);
}
