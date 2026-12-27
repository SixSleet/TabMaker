import { crc32, deflateRawSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { type ByteSource, readZipEntry, readZipIndex } from './zip.ts';

/** Builds a zip by hand: each file stored or deflated, as asked. */
function buildZip(files: { name: string; data: Buffer; deflate: boolean }[], comment = ''): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, deflate } of files) {
    const packed = deflate ? deflateRawSync(data) : data;
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(deflate ? 8 : 0, 4);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(name.length, 22);
    const extra = Buffer.from([1, 2, 3, 4]); // only in the local header, as real tools do
    const localHead = Buffer.from(common);
    localHead.writeUInt16LE(extra.length, 24);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), localHead, Buffer.from(name), extra, packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), common, tail, Buffer.from(name)]));
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(offset, 12);
  end.writeUInt16LE(comment.length, 16);
  return Buffer.concat([...locals, directory, Buffer.from('PK\x05\x06'), end, Buffer.from(comment)]);
}

const source = (zip: Buffer): ByteSource => ({ size: zip.length, read: async (start, length) => zip.subarray(start, start + length) });
const files = [
  { name: 'a/stored.txt', data: Buffer.from('plain'), deflate: false },
  { name: 'b/deflated.txt', data: Buffer.from('repeat '.repeat(500)), deflate: true },
];

test.each(['', 'a trailing comment'])('reads stored and deflated files (archive comment: "%s")', async comment => {
  const zip = source(buildZip(files, comment));
  const index = await readZipIndex(zip);
  expect(index.map(e => e.name)).toEqual(['a/stored.txt', 'b/deflated.txt']);
  for (const [i, file] of files.entries()) expect(Buffer.from(await readZipEntry(zip, index[i]!))).toEqual(file.data);
});

test('a damaged download is refused', async () => {
  const bytes = buildZip(files);
  bytes[bytes.indexOf('plain')]! ^= 1;
  const zip = source(bytes);
  const [entry] = await readZipIndex(zip);
  await expect(readZipEntry(zip, entry!)).rejects.toThrow(/a\/stored.txt.*damaged/);
});

test('something that is not a zip is refused', async () => {
  await expect(readZipIndex(source(Buffer.from('<html>Too many requests</html>')))).rejects.toThrow(/not a zip/);
});
