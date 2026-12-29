import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { type ByteSource, readZipEntry, readZipIndex, type ZipEntry } from './zip.ts';

// Zenodo refuses Node's default client name, "node", so say which tool this is.
const CLIENT = { 'User-Agent': 'tabmaker-dataset-downloader' };
const BLOCK = 24e6;
/** Room for a file's own header, which the zip's index doesn't give the size of. */
const HEADER_ROOM = 2000;

async function retry<T>(work: () => Promise<T>, attempts = 7): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await work();
    } catch (error) {
      if (i === attempts) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** i));
    }
  }
}

/** Reads parts of a remote file, so that a few tracks don't cost a whole archive. */
async function remoteFile(url: string): Promise<ByteSource> {
  const range = (from: number, to: number) => retry(async () => {
    const response = await fetch(url, { headers: { ...CLIENT, Range: `bytes=${from}-${to}` } });
    if (response.status !== 206) throw new Error(`${url} answered ${response.status}`);
    return { bytes: new Uint8Array(await response.arrayBuffer()), total: Number(response.headers.get('content-range')?.split('/')[1]) };
  });
  const { total } = await range(0, 0);
  return { size: total, read: async (start, length) => (await range(start, Math.min(total, start + length) - 1)).bytes };
}

interface Block {
  start: number;
  end: number;
  entries: ZipEntry[];
}

/** Groups files that lie close together, because one request takes far longer than one small file. */
export function inBlocks(entries: readonly ZipEntry[]): Block[] {
  const blocks: Block[] = [];
  for (const entry of entries.toSorted((a, b) => a.offset - b.offset)) {
    const end = entry.offset + entry.packedSize + HEADER_ROOM;
    const last = blocks.at(-1);
    if (last && entry.offset - last.end < 1e6 && end - last.start < BLOCK) {
      last.end = Math.max(last.end, end);
      last.entries.push(entry);
    } else blocks.push({ start: entry.offset, end, entries: [entry] });
  }
  return blocks;
}

/** Downloads files from inside a remote zip. `place` says where each goes, or undefined to skip it. Can be interrupted and rerun. */
export async function downloadFromZip(url: string, place: (name: string) => string | undefined, log: (line: string) => void): Promise<void> {
  const source = await remoteFile(url);
  const wanted = (await readZipIndex(source)).filter(e => !e.name.startsWith('__MACOSX') && place(e.name));
  const missing = wanted.filter(e => !existsSync(place(e.name)!));
  log(`${wanted.length} files, ${missing.length} to download`);
  const queue = inBlocks(missing);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let block = queue.shift(); block; block = queue.shift()) {
      const { start } = block;
      const bytes = await source.read(start, block.end - start);
      const local: ByteSource = { size: start + bytes.length, read: async (from, length) => bytes.subarray(from - start, from - start + length) };
      for (const entry of block.entries) {
        const path = place(entry.name)!;
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(`${path}.part`, await readZipEntry(local, entry));
        renameSync(`${path}.part`, path); // a half-written file never looks finished
      }
    }
  }));
}
