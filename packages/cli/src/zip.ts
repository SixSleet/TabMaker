import { crc32, inflateRawSync } from 'node:zlib';

/** Random access to a file that may be on disk or behind HTTP. */
export interface ByteSource {
  size: number;
  read(start: number, length: number): Promise<Uint8Array>;
}

export interface ZipEntry {
  name: string;
  deflated: boolean;
  crc: number;
  packedSize: number;
  offset: number;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Lists a zip's files by reading only its directory, which sits at the end. */
export async function readZipIndex(source: ByteSource): Promise<ZipEntry[]> {
  const tailSize = Math.min(source.size, 22 + 0xffff);
  const tail = viewOf(await source.read(source.size - tailSize, tailSize));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a zip file');

  const count = tail.getUint16(end + 10, true);
  const bytes = await source.read(tail.getUint32(end + 16, true), tail.getUint32(end + 12, true));
  const directory = viewOf(bytes);
  const entries: ZipEntry[] = [];
  for (let at = 0, i = 0; i < count; i++) {
    const nameLength = directory.getUint16(at + 28, true);
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      deflated: directory.getUint16(at + 10, true) === 8,
      crc: directory.getUint32(at + 16, true),
      packedSize: directory.getUint32(at + 20, true),
      offset: directory.getUint32(at + 42, true),
    });
    at += 46 + nameLength + directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true);
  }
  return entries;
}

export async function readZipEntry(source: ByteSource, entry: ZipEntry): Promise<Uint8Array> {
  // The local header can carry more extra data than the directory says, so read some spare and look.
  const spare = 1024;
  const wanted = Math.min(source.size - entry.offset, 30 + entry.name.length + spare + entry.packedSize);
  const bytes = await source.read(entry.offset, wanted);
  const header = viewOf(bytes);
  const start = 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const packed = bytes.subarray(start, start + entry.packedSize);
  let data: Uint8Array | undefined;
  try {
    data = entry.deflated ? inflateRawSync(packed) : packed;
  } catch { /* reported below */ }
  if (!data || crc32(data) !== entry.crc) throw new Error(`${entry.name} arrived damaged; run the download again`);
  return data;
}
