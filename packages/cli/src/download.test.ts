import { expect, test } from 'vitest';
import { inBlocks } from './download.ts';

const entry = (name: string, offset: number, packedSize: number) => ({ name, offset, packedSize, deflated: false, crc: 0 });

test('neighbouring small files share a request, distant and large ones do not', () => {
  const blocks = inBlocks([entry('b', 2000, 1000), entry('a', 0, 1000), entry('far', 50_000_000, 10), entry('big', 50_002_000, 30_000_000), entry('last', 80_003_000, 10)]);
  expect(blocks.map(b => b.entries.map(e => e.name))).toEqual([['a', 'b'], ['far'], ['big'], ['last']]);
  for (const { start, end, entries } of blocks) {
    for (const e of entries) {
      expect(start).toBeLessThanOrEqual(e.offset);
      expect(end).toBeGreaterThan(e.offset + e.packedSize);
    }
  }
});
