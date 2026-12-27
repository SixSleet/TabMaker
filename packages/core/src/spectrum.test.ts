import { expect, test } from 'vitest';
import { createSpectrum } from './spectrum.ts';

const RATE = 48000;
const sine = (hz: number, amplitude: number, n = 8192) => Float32Array.from({ length: n }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / RATE));
const peak = (m: Float32Array) => m.reduce((best, v, i) => (v > m[best]! ? i : best), 0);

test('a sine shows up at its own frequency with its own amplitude', () => {
  const magnitudes = createSpectrum(4096)(sine((100 * RATE) / 4096, 0.5), 0);
  expect(magnitudes).toHaveLength(2049);
  expect(peak(magnitudes)).toBe(100);
  expect(magnitudes[100]).toBeCloseTo(0.5, 3);
  expect(magnitudes[300]).toBeLessThan(1e-4);
});

test('a short window with a long transform still peaks at the right place', () => {
  const magnitudes = createSpectrum(8192, 2048)(sine(440, 0.3), 1000);
  expect((peak(magnitudes) * RATE) / 8192).toBeCloseTo(440, -1);
  expect(magnitudes[peak(magnitudes)]).toBeCloseTo(0.3, 2);
});

test('reading past either end of the audio treats it as silence', () => {
  const spectrum = createSpectrum(1024);
  expect(Math.max(...spectrum(sine(1000, 1, 100), 5000))).toBe(0);
  expect(Math.max(...spectrum(sine(1000, 1, 2000), -512))).toBeGreaterThan(0.1);
});

test('size must be a power of two', () => {
  expect(() => createSpectrum(1000)).toThrow(/power of two/);
});
