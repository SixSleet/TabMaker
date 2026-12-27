import { describe, expect, test } from 'vitest';
import { decodeWav, encodeWav } from './wav.ts';

const sine = (n: number, amplitude = 0.5) => Float32Array.from({ length: n }, (_, i) => amplitude * Math.sin(i / 7));
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

/** Builds a WAV by hand, so the reader is not only tested against our own writer. */
function build(format: number, channels: number, rate: number, bits: number, data: Uint8Array, extensible = false): Uint8Array {
  const fmt = new DataView(new ArrayBuffer(extensible ? 40 : 16));
  fmt.setUint16(0, extensible ? 0xfffe : format, true);
  fmt.setUint16(2, channels, true);
  fmt.setUint32(4, rate, true);
  fmt.setUint32(8, (rate * channels * bits) / 8, true);
  fmt.setUint16(12, (channels * bits) / 8, true);
  fmt.setUint16(14, bits, true);
  if (extensible) fmt.setUint16(24, format, true);
  const u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >> 24) & 255];
  const junk = [...ascii('JUNK'), ...u32(3), 1, 2, 3, 0]; // odd length, so padded
  const body = [...ascii('WAVE'), ...junk, ...ascii('fmt '), ...u32(fmt.byteLength), ...new Uint8Array(fmt.buffer), ...ascii('data'), ...u32(data.length), ...data];
  return Uint8Array.from([...ascii('RIFF'), ...u32(body.length), ...body]);
}

describe('reading', () => {
  test('24-bit', () => {
    const wav = decodeWav(build(1, 1, 44100, 24, Uint8Array.from([0, 0, 0x40, 0, 0, 0xc0])));
    expect(wav.sampleRate).toBe(44100);
    expect([...wav.samples]).toEqual([0.5, -0.5]);
  });
  test('32-bit float', () => {
    expect([...decodeWav(build(3, 1, 48000, 32, new Uint8Array(Float32Array.from([0.25, -1]).buffer))).samples]).toEqual([0.25, -1]);
  });
  test('stereo is averaged to mono', () => {
    expect([...decodeWav(build(1, 2, 48000, 16, new Uint8Array(Int16Array.from([16384, 0, -16384, -16384]).buffer))).samples]).toEqual([0.25, -0.5]);
  });
  test('the "extensible" header some recorders write', () => {
    expect([...decodeWav(build(1, 1, 48000, 16, new Uint8Array(Int16Array.from([8192]).buffer), true)).samples]).toEqual([0.25]);
  });
  test('works on a view into a larger buffer', () => {
    const wav = encodeWav(Float32Array.from([0.5]), 48000);
    const padded = new Uint8Array(wav.length + 5);
    padded.set(wav, 5);
    expect(decodeWav(padded.subarray(5)).samples).toHaveLength(1);
  });
});

test('writing and reading back is accurate to one 16-bit step', () => {
  const samples = sine(1000);
  const wav = decodeWav(encodeWav(samples, 48000));
  expect(wav.sampleRate).toBe(48000);
  expect(wav.samples).toHaveLength(1000);
  expect(Math.max(...wav.samples.map((v, i) => Math.abs(v - samples[i]!)))).toBeLessThanOrEqual(1 / 32768);
});

test('values beyond full scale are clipped, not wrapped to the opposite sign', () => {
  const [high, low] = decodeWav(encodeWav(Float32Array.from([1.5, -1.5]), 48000)).samples;
  expect(high).toBeCloseTo(1, 3);
  expect(low).toBe(-1);
});

test('a comment survives, whatever its length and characters', () => {
  for (const comment of ['a', 'ab', '{"é":1}']) expect(decodeWav(encodeWav(sine(3), 48000, comment))).toMatchObject({ comment, samples: { length: 3 } });
  expect(decodeWav(encodeWav(sine(3), 48000)).comment).toBeUndefined();
});

describe('bad files say what is wrong', () => {
  test('not a WAV', () => expect(() => decodeWav(Uint8Array.from(ascii('ID3 this is an mp3 file, honest')))).toThrow(/not a WAV/));
  test('empty', () => expect(() => decodeWav(new Uint8Array())).toThrow(/not a WAV/));
  test('cut short', () => {
    const wav = encodeWav(sine(100), 48000);
    expect(() => decodeWav(wav.subarray(0, wav.length - 10))).toThrow(/cut short/);
  });
  test('compressed', () => expect(() => decodeWav(build(0x55, 1, 48000, 16, new Uint8Array(4)))).toThrow(/compressed|format 85/));
});
